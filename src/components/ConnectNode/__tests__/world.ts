/**
 * The services /connect-node talks to, in memory, behind one fetch: identity-api,
 * DIMO's relay, the org host and the directory, each with the answers the screens
 * and the SDK's real clients read. `writes` lists every write in order, so a test
 * can say that nothing was written, or what came first. A route can be made to
 * fail (`fail`) or never to answer (`hang`), as when the tab closes half way.
 */
import {
  type CarCustody,
  type CarsContext,
  DirectoryClient,
  generateDpopKey,
  OrgHostClient,
  type Session,
  WebCryptoP256Signer,
} from '@dimo-network/transactions/accounts';
import {
  buildCarServiceUpdate,
  computeCid,
  encodeSigningPayload,
  type Operation,
} from '@dimo-network/transactions/accounts/core';

export const RELAY = 'https://node-relay.example';
export const ORG_HOST = 'https://org-host.example';
export const DIRECTORY = 'https://did.example';
export const IDENTITY = 'https://identity.example/query';
export const PERSON = 'did:dimo:pppppppppppppppppppppppp';
export const RELAY_DID = 'did:dimo:rrrrrrrrrrrrrrrrrrrrrrrr';
export const WALLET = '0x1111111111111111111111111111111111111111';
export const CODE = 'Zk3-xP_0aB9dEfGhIjKlMn';
export const HOST = 'nodes.acme.com';
const DELEGATION = 'network.dimo.delegation';

type Link = {
  tokenId: number;
  vehicleDid: string;
  nodeId: string;
  linked?: boolean;
  over?: Record<string, unknown>;
};
type Stored = { uri: string; rkey: string; record: unknown; gone?: boolean };

const json = (body: unknown, status = 200) =>
  new Response(status === 204 ? null : JSON.stringify(body), { status });

export const makeWorld = async () => {
  const writes: string[] = [];
  const reads: string[] = [];
  const hosts: Record<string, string> = { acme: HOST, other: 'nodes.other.example' };
  const vehicles = [
    { tokenId: 7, definition: { id: 'a', make: 'Ford', model: 'Bronco', year: 2021 } },
    { tokenId: 8, definition: { id: 'b', make: 'Kia', model: 'EV6', year: 2024 } },
  ];
  const links = new Map<number, Link>();
  const logs = new Map<string, Operation[]>();
  const records = new Map<string, Stored>();
  const broken = new Map<string, 'fail' | 'hang'>();
  // Sessions made for connecting: how many, and the one the relay takes.
  const sessions = { made: 0, good: 1, asked: [] as Record<string, string>[] };
  const codes: Record<string, string> = { acme: CODE, other: 'other-code-123' };

  const addressOf = (did: string) =>
    logs.get(did)?.at(-1)?.services.dimo_storage?.endpoint ?? null;
  // The relay reads the directory's feed every few seconds. Until then it goes by
  // the address it knew: `late` holds that, by DID, until a test clears it.
  const late = new Map<string, string | null>();
  const shown = ({ tokenId, vehicleDid, nodeId, over }: Link) => {
    const address = late.has(vehicleDid) ? late.get(vehicleDid) : addressOf(vehicleDid);
    return {
      tokenId,
      vehicleDid,
      nodeId,
      hostname: hosts[nodeId] ?? '',
      relayDid: RELAY_DID,
      state:
        address === null || address === undefined
          ? 'waiting-address'
          : address === `https://${hosts[nodeId]}`
            ? 'sending'
            : 'elsewhere',
      connectedAt: '2026-12-23T19:00:00Z',
      ...over,
    };
  };

  const relay = (method: string, url: URL, init: RequestInit): Response => {
    const headers = new Headers(init.headers);
    const path = url.pathname;
    if (path.startsWith('/v1/nodes/')) {
      const id = path.slice('/v1/nodes/'.length);
      if (!hosts[id] || headers.get('X-Dimo-Connect-Code') !== codes[id] || url.search) {
        return json({ error: 'unknown-node', message: 'x' }, 404);
      }
      const hostname = hosts[id];
      return json({
        nodeId: id,
        hostname,
        relayDid: RELAY_DID,
        address: `https://${hostname}`,
      });
    }
    const signed = headers.has('Authorization');
    if (!signed && headers.get('X-Dimo-Session') !== 'relay-jwt') {
      return json({ error: 'unauthorized', message: 'x' }, 401);
    }
    if (path === '/v1/vehicles') return json([...links.values()].map(shown));
    const tokenId = Number(path.split('/').pop());
    if (method === 'DELETE') {
      if (!links.has(tokenId)) return json({ error: 'not-connected' }, 404);
      links.delete(tokenId);
      return json(null, 204);
    }
    const body = JSON.parse(String(init.body)) as Record<string, string>;
    if (!signed) return json({ error: 'unauthorized' }, 401);
    // Of the last hour, and naming the DID that asks.
    if (headers.get('X-Dimo-Session') !== `naming ${PERSON} ${sessions.good}`) {
      return json({ error: 'sign-in-again', message: 'x' }, 401);
    }
    if (body.code !== codes[body.nodeId]) return json({ error: 'unknown-node' }, 404);
    if (
      [...links.values()].some(
        (l) => l.vehicleDid === body.vehicleDid && l.tokenId !== tokenId,
      )
    ) {
      return json({ error: 'did-taken' }, 409);
    }
    const granted = [...records.values()].some((stored) => {
      const grant = stored.record as {
        assignee?: string;
        permission?: { target: string }[];
      };
      return (
        !stored.gone &&
        grant.assignee === RELAY_DID &&
        grant.permission?.[0].target === body.vehicleDid
      );
    });
    if (!granted) return json({ error: 'no-grant' }, 409);
    const link = { tokenId, vehicleDid: body.vehicleDid, nodeId: body.nodeId };
    links.set(tokenId, link);
    return json({ ...shown(link), address: `https://${hosts[body.nodeId]}` });
  };

  const orgHost = (method: string, url: URL, init: RequestInit): Response => {
    const [, , org, collection, rkey] = url.pathname.split('/');
    const key = `${collection}/${rkey}`;
    const uri = `at://${org}/${key}`;
    if (method === 'PUT') {
      const body = JSON.parse(String(init.body)) as object;
      const record = collection === DELEGATION ? { ...body, uid: uri } : body;
      records.set(key, { uri, rkey, record });
      return json({ uri });
    }
    const stored = records.get(key);
    if (method === 'DELETE') {
      if (!stored || stored.gone) return json({ error: 'not found' }, 404);
      records.set(key, { ...stored, gone: true });
      return json({ uri });
    }
    if (rkey === undefined) {
      const page = [...records.entries()]
        .filter(([k, v]) => k.startsWith(`${collection}/`) && !v.gone)
        .map(([, v]) => v);
      return json({ records: url.searchParams.has('after') ? [] : page });
    }
    if (!stored) return json({ error: 'not found' }, 404);
    return json(stored, stored.gone ? 410 : 200);
  };

  const directory = (method: string, url: URL, init: RequestInit): Response => {
    const [, did, what] = url.pathname.split('/');
    const log = logs.get(did);
    if (method === 'POST') {
      const op = JSON.parse(String(init.body)) as Operation;
      const head = log?.at(-1);
      if (head && op.prev !== computeCid(head)) return json({ error: 'moved' }, 409);
      logs.set(did, [...(log ?? []), op]);
      return json({ did, cid: computeCid(op) });
    }
    if (!log) return json({ error: 'not found' }, 404);
    if (what === 'control') {
      const [genesis] = log;
      const last = log[log.length - 1];
      const deactivated = last.type === 'plc_tombstone';
      const hardDeleted = deactivated && last.services.dimo_delete?.endpoint === 'hard';
      const era = {
        number: 0,
        start: null,
        end: null,
        controlCommitment: genesis.controlCommitment,
      };
      return json({ did, eras: [era], deactivated, hardDeleted });
    }
    return json(
      log.map((operation) => ({
        did,
        cid: computeCid(operation),
        operation,
        createdAt: '2026-12-23T19:00:00Z',
      })),
    );
  };

  const services: Record<
    string,
    [string, (method: string, url: URL, init: RequestInit) => Response]
  > = {
    [RELAY]: ['relay', relay],
    [ORG_HOST]: ['org host', orgHost],
    [DIRECTORY]: ['directory', directory],
    [new URL(IDENTITY).origin]: [
      'identity',
      () =>
        json({
          data: {
            vehicles: {
              nodes: vehicles,
              pageInfo: { hasNextPage: false, endCursor: '' },
            },
          },
        }),
    ],
  };

  let asked = 0;
  const fetchImpl: typeof fetch = async (input, init = {}) => {
    asked++;
    const url = new URL(String(input));
    const method = (init.method ?? 'GET').toUpperCase();
    const service = services[url.origin];
    if (!service) throw new Error(`Nothing answers for ${url.origin}`);
    const [name, handle] = service;
    const collection = name === 'org host' ? ` ${url.pathname.split('/')[3]}` : '';
    const step = `${name} ${method}${collection}`;
    const reading = method === 'GET' || name === 'identity';
    if (broken.get(step) === 'hang') return new Promise<never>(() => {});
    if (broken.get(step) === 'fail') return json({ error: 'unavailable' }, 503);
    (reading ? reads : writes).push(step);
    return handle(method, url, init);
  };

  // The person's own keys and sessions, which nothing before a confirmation may ask for.
  const session: Session = {
    did: PERSON,
    token: 'identity-token',
    expiresAt: new Date(Date.now() + 900_000),
    dpopKey: await generateDpopKey(),
    scopes: ['read', 'write'],
  };
  const keys: WebCryptoP256Signer[] = [];
  const custody: CarCustody = {
    createKey: async () => {
      const key = await WebCryptoP256Signer.generate();
      keys.push(key);
      return key;
    },
    keys: async () => [...keys],
  };
  // Through the page's fetch, so a test's stub of it holds for the SDK too.
  const throughPage: typeof fetch = (input, init) => fetch(input, init);
  const ctx: CarsContext = {
    person: PERSON,
    wallet: await WebCryptoP256Signer.generate(),
    directory: new DirectoryClient(DIRECTORY, throughPage, { sleep: async () => {} }),
    orgHost: new OrgHostClient({
      url: ORG_HOST,
      sessions: async () => session,
      fetchImpl: throughPage,
    }),
    orgHostUrl: ORG_HOST,
    custody,
    sleep: async () => {},
  };

  return {
    writes,
    reads,
    links,
    late,
    logs,
    records,
    codes,
    sessions,
    /** dex's sign-in, as signInSteps does it: the nonce goes into the session. */
    sessionNaming: async (asked: { nonce: string } & Record<string, string>) => {
      sessions.asked.push(asked);
      return `naming ${asked.nonce} ${++sessions.made}`;
    },
    hosts,
    vehicles,
    ctx,
    session,
    fetchImpl,
    addressOf,
    /** Once nothing has been asked for a while: what a click began is over. */
    idle: async () => {
      for (let before = -1; before !== asked;) {
        before = asked;
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
    },
    /** Another tool of the person's names a node for the car. */
    publish: async (did: string, endpoint: string) => {
      const log = logs.get(did)!;
      const { sig: _sig, ...head } = log[log.length - 1];
      const op = buildCarServiceUpdate(head, computeCid(log[log.length - 1]), endpoint);
      const key = keys.find(({ didKey }) => op.rotationKeys.includes(didKey))!;
      logs.set(did, [...log, { ...op, sig: await key.sign(encodeSigningPayload(op)) }]);
    },
    /** Breaks `<service> <METHOD>[ <collection>]` until mend(). */
    fail: (step: string) => broken.set(step, 'fail'),
    hang: (step: string) => broken.set(step, 'hang'),
    mend: () => broken.clear(),
    grants: () =>
      [...records.entries()].filter(([k, v]) => k.startsWith(DELEGATION) && !v.gone)
        .length,
  };
};
export type World = Awaited<ReturnType<typeof makeWorld>>;
