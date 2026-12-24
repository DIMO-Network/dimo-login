/* eslint-disable import/first -- vi.mock calls must precede the imports they mock */
vi.mock('../cars', () => ({ identityFor: vi.fn() }));

import { generateDpopKey, type Session } from '@dimo-network/transactions/accounts';

import { identityFor } from '../cars';
import {
  deleteVehicle,
  deleteVehicleAsController,
  fetchConnected,
  fetchNode,
  putVehicle,
  RelayError,
} from '../nodeRelay';

const RELAY = 'https://node-relay.example';
const RELAY_DID = 'did:dimo:rrrrrrrrrrrrrrrrrrrrrrrr';
const CAR = 'did:dimo:cccccccccccccccccccccccc';
const LINK = { node: 'acme', code: 'secret-code-123' };
const NODE = {
  nodeId: 'acme',
  hostname: 'nodes.acme.com',
  relayDid: RELAY_DID,
  address: 'https://nodes.acme.com',
};
const VEHICLE = {
  tokenId: 123,
  vehicleDid: CAR,
  nodeId: 'acme',
  hostname: 'nodes.acme.com',
  relayDid: RELAY_DID,
  state: 'sending',
  connectedAt: '2026-12-23T19:00:00Z',
  lastSentAt: '2026-12-23T19:05:00Z',
};
const USER = { subOrganizationId: 'sub-jun' } as never;

const mockFetch = vi.fn<typeof fetch>();
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });
const failure = (p: Promise<unknown>) => p.then(() => undefined).catch((e: unknown) => e);
const sent = (call = 0) => {
  const [url, init] = mockFetch.mock.calls[call];
  return { url: String(url), init: init!, headers: new Headers(init!.headers) };
};

let session: Session;
beforeEach(async () => {
  process.env.REACT_APP_NODE_RELAY_URL = ` ${RELAY}/ `;
  vi.stubGlobal('fetch', mockFetch);
  session = {
    did: 'did:dimo:pppppppppppppppppppppppp',
    token: 'identity-token',
    expiresAt: new Date(Date.now() + 900_000),
    dpopKey: await generateDpopKey(),
    scopes: ['write'],
  };
  vi.mocked(identityFor).mockResolvedValue(session);
});
afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.REACT_APP_NODE_RELAY_URL;
});

describe('fetchNode', () => {
  it('asks the relay with no credentials, no cookie and no referrer, and the code in no address', async () => {
    mockFetch.mockResolvedValue(json(NODE));
    expect(await fetchNode(LINK)).toEqual(NODE);
    const { url, init, headers } = sent();
    expect(url).toBe(`${RELAY}/v1/nodes/acme`);
    expect(init).toMatchObject({
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      redirect: 'error',
    });
    expect([...headers]).toEqual([['x-dimo-connect-code', LINK.code]]);
    expect(identityFor).not.toHaveBeenCalled();
  });

  it.each([
    ['another node', { nodeId: 'other' }],
    ['a hostname that isn’t the address’s', { hostname: 'nodes.evil.example' }],
    ['an address with a path', { address: 'https://nodes.acme.com/x' }],
    ['a name for a hostname', { hostname: 'Acme Inc.', address: 'https://Acme Inc.' }],
    ['a placeholder relay', { relayDid: 'did:dimo:placeholder' }],
    ['markup', { hostname: '<b>x</b>', address: 'https://<b>x</b>' }],
    ['no hostname', { hostname: undefined, address: 'https://undefined' }],
  ])('shows nothing of an answer with %s', async (_, over) => {
    mockFetch.mockResolvedValue(json({ ...NODE, ...over }));
    expect(await failure(fetchNode(LINK))).toMatchObject({ code: 'bad-answer' });
  });

  it('never repeats the code or the relay’s text in an error', async () => {
    mockFetch.mockRejectedValueOnce(new TypeError(`failed: ${RELAY} ${LINK.code}`));
    mockFetch.mockResolvedValueOnce(
      json({ error: 'unknown-node', message: LINK.code }, 404),
    );
    mockFetch.mockResolvedValueOnce(json({ error: `<${LINK.code}>` }, 500));
    const errors = [
      await failure(fetchNode(LINK)),
      await failure(fetchNode(LINK)),
      await failure(fetchNode(LINK)),
    ] as RelayError[];
    expect(errors.map(({ code, status }) => [code, status])).toEqual([
      ['no-answer', undefined],
      ['unknown-node', 404],
      ['unavailable', 500],
    ]);
    for (const error of errors) {
      expect(`${error.message} ${error.stack} ${String(error.cause)}`).not.toContain(
        LINK.code,
      );
    }
  });
});

describe('fetchConnected', () => {
  it('reads the list with the session alone: nothing is signed', async () => {
    mockFetch.mockResolvedValue(
      json([
        VEHICLE,
        { ...VEHICLE, tokenId: 4, hostname: '', state: 'stopped', reason: 'node-gone' },
      ]),
    );
    const list = await fetchConnected('jwt');
    expect(list[0]).toMatchObject({ tokenId: 123, state: 'sending' });
    expect(list[1]).toMatchObject({ hostname: '', reason: 'node-gone' });
    expect(sent().headers.get('X-Dimo-Session')).toBe('jwt');
    expect(sent().headers.has('Authorization')).toBe(false);
    expect(identityFor).not.toHaveBeenCalled();
  });

  it.each([
    ['no list', {}],
    ['a token id that isn’t a number', [{ ...VEHICLE, tokenId: '../nodes' }]],
    ['a DID that isn’t one', [{ ...VEHICLE, vehicleDid: 'x' }]],
    ['a state it doesn’t know', [{ ...VEHICLE, state: 'fine' }]],
    ['a hostname that isn’t one', [{ ...VEHICLE, hostname: 'Acme Inc.' }]],
  ])('refuses %s', async (_, body) => {
    mockFetch.mockResolvedValue(json(body));
    expect(await failure(fetchConnected('jwt'))).toMatchObject({ code: 'bad-answer' });
  });
});

describe('writes', () => {
  const body = { nodeId: 'acme', code: LINK.code, vehicleDid: CAR };

  it('PUT shows both credentials, with a proof for this address', async () => {
    mockFetch.mockResolvedValue(json({ ...VEHICLE, address: NODE.address }));
    expect(await putVehicle(USER, 'jwt', 123, body)).toMatchObject({
      tokenId: 123,
      vehicleDid: CAR,
    });
    expect(identityFor).toHaveBeenCalledWith(USER, RELAY, 'write', { fresh: false });
    const { url, init, headers } = sent();
    expect([init.method, url]).toEqual(['PUT', `${RELAY}/v1/vehicles/123`]);
    expect(headers.get('Authorization')).toBe('DPoP identity-token');
    expect(headers.get('X-Dimo-Session')).toBe('jwt');
    const proof = JSON.parse(
      atob(headers.get('DPoP')!.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')),
    );
    expect(proof).toMatchObject({ htm: 'PUT', htu: url });
    expect(JSON.parse(String(init.body))).toEqual(body);
  });

  it.each([
    ['no car', { address: NODE.address }],
    ['another address than the hostname’s', { ...VEHICLE, address: 'https://x.example' }],
    ['no address', VEHICLE],
  ])('takes a PUT answered with %s for no yes', async (_, answered) => {
    mockFetch.mockResolvedValue(json(answered));
    expect(await failure(putVehicle(USER, 'jwt', 123, body))).toMatchObject({
      code: 'bad-answer',
    });
  });

  it('signs in again once when the token isn’t taken', async () => {
    mockFetch.mockResolvedValueOnce(json({ error: 'unauthorized' }, 401));
    mockFetch.mockResolvedValueOnce(json({ ...VEHICLE, address: NODE.address }));
    await putVehicle(USER, 'jwt', 123, body);
    expect(vi.mocked(identityFor).mock.calls.map(([, , , opts]) => opts)).toEqual([
      { fresh: false },
      { fresh: true },
    ]);
    mockFetch.mockImplementation(async () => json({ error: 'unauthorized' }, 401));
    expect(await failure(putVehicle(USER, 'jwt', 123, body))).toMatchObject({
      code: 'unauthorized',
    });
    expect(mockFetch).toHaveBeenCalledTimes(4);
  });

  it('DELETE goes with the session alone, or as the controller; one already gone is fine', async () => {
    mockFetch.mockResolvedValueOnce(new Response(null, { status: 204 }));
    await deleteVehicle('jwt', 123);
    expect(sent().init.method).toBe('DELETE');
    expect(sent().headers.has('Authorization')).toBe(false);

    mockFetch.mockResolvedValueOnce(json({ error: 'not-connected' }, 404));
    await deleteVehicle('jwt', 123);
    mockFetch.mockResolvedValueOnce(json({ error: 'not-connected' }, 404));
    await deleteVehicleAsController(USER, 123);
    expect(sent(2).headers.get('Authorization')).toBe('DPoP identity-token');
    expect(sent(2).headers.has('X-Dimo-Session')).toBe(false);
    mockFetch.mockResolvedValueOnce(json({ error: 'unavailable' }, 503));
    expect(await failure(deleteVehicle('jwt', 123))).toMatchObject({
      code: 'unavailable',
    });
  });
});
