/**
 * nodeCars.ts
 *
 * Sending a car's data to a node and stopping it, for /connect-node. The page
 * lists the wallet's vehicles by their NFTs; a node knows a car only by its
 * did:dimo DID. The relay's link ties the two together, and is made by proving
 * both in one request. So a vehicle connected for the first time gets a DID
 * here (addCar), and this browser remembers which (nodeBook.ts).
 *
 * The order is the SDK's (connectVehicle): the grant, the relay's link, and last
 * the address in the car's DID document, which is public for good. So the
 * address is published only right after the relay said yes to this car, node and
 * person, and is taken away again if the relay no longer has the link once it is
 * out. A tab closed half way is finished by asking for the same again.
 *
 * Connecting and stopping hold the car's lock (nodeLock.ts), and read afresh
 * inside it what they go by: what a page read earlier is only what it showed.
 * Nothing here signs, or writes at a service, before the person confirmed.
 * Loaded with the connect screens only.
 */
import {
  addCar,
  carNodeAddress,
  type CarsContext,
  connectVehicle,
  DELEGATION,
  DirectoryClient,
  disconnectVehicle,
  finishCar,
  listCars,
  type NodeStep,
  relayGrantKey,
  VehicleConnectError,
  VehicleDisconnectError,
} from '@dimo-network/transactions/accounts';

import { NODE_RELAY_CLIENT_ID } from '../../utils/connectNodePage';
import { fetchVehicles } from '../identityService';
import { signInStepsWithSigner } from '../walletLoader';
import { v2Config, type V2User } from './accountsV2';
import { CarsUnavailableError, openContext } from './cars';
import {
  forgetAside,
  markStopped,
  readBook,
  rememberCar,
  setAside,
  stoppedSince,
} from './nodeBook';
import { CarLockError, withCarLock } from './nodeLock';
import {
  type ConnectedVehicle,
  deleteVehicle,
  deleteVehicleAsController,
  fetchConnected,
  fetchConnectedAsController,
  putVehicle,
  RelayError,
  type RelayNode,
} from './nodeRelay';

export type { NodeStep };

/** Why a connection was given up here, before anything was published or after it was taken back. */
export class NodeCarError extends Error {
  /**
   * `changed`: the relay's list isn't what the person decided by. `stopped`: they
   * stopped it meanwhile, in another tab or on another device. `other_account`:
   * the car is connected under a DID this account doesn't control. `unchecked`:
   * published, but the relay couldn't be asked again.
   */
  readonly reason: 'changed' | 'stopped' | 'other_account' | 'unchecked';
  constructor(reason: NodeCarError['reason']) {
    super(`The car wasn't connected (${reason})`);
    this.name = 'NodeCarError';
    this.reason = reason;
  }
}

/** A vehicle the wallet owns, by its NFT. */
export type OwnedVehicle = { tokenId: number; make: string; model: string; year: number };

// 100 to a page: more vehicles than a node takes.
const MAX_PAGES = 10;

/** The wallet's vehicles, from identity-api. */
export const fetchOwned = async (owner: `0x${string}`): Promise<OwnedVehicle[]> => {
  const owned: OwnedVehicle[] = [];
  let cursor = '';
  for (let page = 0; page < MAX_PAGES; page++) {
    const { data } = await fetchVehicles({
      ownerAddress: owner,
      cursor,
      direction: 'next',
    });
    const { nodes, pageInfo } = data.vehicles;
    for (const { tokenId, definition } of nodes) {
      owned.push({
        tokenId,
        make: definition?.make ?? '',
        model: definition?.model ?? '',
        year: definition?.year ?? 0,
      });
    }
    if (!pageInfo.hasNextPage || !pageInfo.endCursor) break;
    cursor = pageInfo.endCursor;
  }
  return owned;
};

/** What the directory's verified log says of a car's DID. */
export type PublicRecord = {
  /** The node its document names now. */
  address: string | null;
  /** Every node it ever named, the last one last: each may have the car's data. */
  nodes: string[];
  deleted: boolean;
};

/** Undefined when it can't be read. Public, so it needs no sign-in. */
export const publicRecord = async (did: string): Promise<PublicRecord | undefined> => {
  try {
    const log = await new DirectoryClient(v2Config().directoryUrl).auditLog(did);
    const named = log.map(({ operation }) => carNodeAddress(operation));
    const nodes = named.filter((address) => address !== null).reverse();
    return {
      address: named[named.length - 1],
      nodes: [...new Set(nodes)].reverse(),
      deleted: log[log.length - 1].operation.type === 'plc_tombstone',
    };
  } catch (error) {
    // Never submitted: there's no document to name anything.
    return (error as { code?: unknown } | null)?.code === 'did_not_found'
      ? { address: null, nodes: [], deleted: false }
      : undefined;
  }
};

/** The node a car's DID document names now: null for none, undefined when it can't be read. */
export const publishedAddress = async (did: string): Promise<string | null | undefined> =>
  (await publicRecord(did))?.address;

/**
 * The person's own cars that a node once got data under, whatever browser or tool
 * connected them: this browser remembers only its own. Needs the person's
 * sign-in, as every car call does. Throws when one can't be read.
 */
export const carsSentBefore = async (
  user: V2User,
): Promise<{ did: string; record: PublicRecord }[]> => {
  const own = await listCars(await openContext(user));
  const read = await Promise.all(
    own
      .filter(({ state }) => state === 'active')
      .map(async ({ did }) => ({ did, record: await publicRecord(did) })),
  );
  return read.flatMap(({ did, record }) => {
    if (!record) throw new Error('A car’s public record couldn’t be read');
    return record.nodes.length ? [{ did, record }] : [];
  });
};

/** What the relay and the directory say of a vehicle at this moment. */
export type CarNow = {
  /** The relay's link; null for none, undefined when it couldn't be asked. */
  link: ConnectedVehicle | null | undefined;
  /** The node its public record names; null for none, undefined when it couldn't be read. */
  address: string | null | undefined;
};

/** Asks both again. Signs nothing. */
export const checkCar = async (
  user: V2User,
  jwt: string,
  tokenId: number,
): Promise<CarNow> => {
  const link = await fetchConnected(jwt).then(
    (list) => list.find((v) => v.tokenId === tokenId) ?? null,
    () => undefined,
  );
  const dids = new Set(
    [link?.vehicleDid, readBook(user).cars[tokenId]?.did].filter((d) => d !== undefined),
  );
  // Both, if the relay and this browser differ: either can be public.
  const named = await Promise.all([...dids].map(publishedAddress));
  // Not asked of the relay, there may be a DID that isn't known here.
  if (link === undefined && !dids.size) return { link, address: undefined };
  const found = named.find((address) => typeof address === 'string');
  return { link, address: found ?? (named.includes(undefined) ? undefined : null) };
};

const lockOf = (user: V2User, what: number | string) =>
  `dimo-login.node-cars:${user.subOrganizationId}:${what}`;

/** Whether the relay's grant to send `did`'s data is there. */
const hasGrant = async (
  ctx: CarsContext,
  relay: string,
  did: string,
): Promise<boolean> => {
  try {
    const key = relayGrantKey(relay, did);
    return (await ctx.orgHost.getRecord(ctx.person, DELEGATION, key)) !== null;
  } catch (error) {
    if ((error as { code?: unknown } | null)?.code === 'tombstoned') return false;
    throw error;
  }
};

/**
 * The vehicle's DID: the one the relay has it under, or the one this browser
 * made for it before, as long as the person controls it. One the relay has under
 * somebody else's control is never replaced (`other_account`): the car would
 * have two.
 *
 * With neither, a DID this account began for a connection elsewhere (another
 * browser) and never used is taken up: it holds the relay's grant, no vehicle is
 * linked under it and its document never named a node, so no node ever had data
 * under it. One that did name a node is set aside, to be shown, and never taken:
 * a node could mix two cars. Only then is a new one made, unless `make` is false.
 */
const carFor = async (
  ctx: CarsContext,
  request: Pick<ConnectRequest, 'user' | 'jwt' | 'tokenId' | 'node'>,
  connected: ConnectedVehicle[],
  make: boolean,
): Promise<string> => {
  const { user, jwt, tokenId, node } = request;
  const own = await listCars(ctx);
  const usable = async (did: string): Promise<boolean> => {
    const state = own.find((car) => car.did === did)?.state;
    if (state === 'unfinished') await finishCar(ctx, did);
    return state === 'active' || state === 'unfinished';
  };
  // Sold or deleted, it's over: the car may start again under another.
  const over = (did: string) =>
    ['sold', 'deleted-soft', 'deleted-hard'].includes(
      own.find((car) => car.did === did)?.state ?? '',
    );

  const linked = connected.find((v) => v.tokenId === tokenId)?.vehicleDid;
  if (linked && (await usable(linked))) return linked;
  if (linked && !over(linked)) throw new NodeCarError('other_account');
  if (!make) throw new NodeCarError('changed');

  // One car at a time from here, what is taken included, so two cars don't take
  // up the same one.
  return withCarLock(lockOf(user, 'making'), async () => {
    const book = readBook(user);
    const others = new Set([
      ...connected.filter((v) => v.tokenId !== tokenId).map((v) => v.vehicleDid),
      ...Object.entries(book.cars)
        .filter(([id]) => id !== String(tokenId))
        .map(([, { did }]) => did),
      ...book.aside.map(({ did }) => did),
    ]);
    const mine = book.cars[tokenId];
    if (mine && !others.has(mine.did)) {
      if (await usable(mine.did)) return mine.did;
      // Somebody else's now. What it still says in public goes on being shown.
      if (!over(mine.did)) {
        const now = await publishedAddress(mine.did);
        if (now !== null) setAside(user, mine.did, node.relayDid, now ?? null);
      }
    }

    const everywhere = await fetchConnectedAsController(user, jwt);
    everywhere.forEach((v) => others.add(v.vehicleDid));
    if (mine) others.add(mine.did);
    for (const { did, state } of own) {
      if (state !== 'active' || others.has(did)) continue;
      const log = await ctx.directory.auditLog(did);
      const now = carNodeAddress(log[log.length - 1].operation);
      if (now !== null) {
        setAside(user, did, node.relayDid, now);
      } else if (
        log.every(({ operation }) => carNodeAddress(operation) === null) &&
        (await hasGrant(ctx, node.relayDid, did))
      ) {
        rememberCar(user, tokenId, { did });
        return did;
      }
    }
    const made = await addCar(ctx);
    rememberCar(user, tokenId, { did: made.did });
    if (!made.finished) await finishCar(ctx, made.did);
    return made.did;
  });
};

/** The relay takes one for an hour, by its own clock. */
const NAMING_MS = 45 * 60_000;
// The session that names the person's DID, for the one account the page is in.
// In memory only: with it and the DID's key a car can be connected.
let naming: { key: string; at: number; token: string } | null = null;

/**
 * A session that names `ctx`'s person, which the relay wants to connect a car
 * (nodeRelay.ts). The person signed in before the page knew their DID, so it's
 * a second sign-in, by the wallet session that's open and without a screen.
 */
const sessionFor = async (
  ctx: CarsContext,
  user: V2User,
  { fresh = false } = {},
): Promise<string> => {
  const key = `${user.subOrganizationId} ${ctx.person}`;
  if (!fresh && naming?.key === key && Date.now() - naming.at < NAMING_MS) {
    return naming.token;
  }
  const at = Date.now();
  const { sessionNaming } = await signInStepsWithSigner();
  const token = await sessionNaming({
    clientId: NODE_RELAY_CLIENT_ID,
    redirectUri: window.location.origin,
    smartContractAddress: String(user.smartContractAddress),
    nonce: ctx.person,
  });
  naming = { key, at, token };
  return token;
};

/** Forgets that session, as a new page does. For tests only. */
export const forgetNaming = (): void => {
  naming = null;
};

/** The relay asks the org host as we do, and may not see a grant or a DID made a moment ago. */
const GRANT_TRIES = 5;
const GRANT_WAIT_MS = 2_000;

const waiting = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export type ConnectRequest = {
  user: V2User;
  /** The node-relay session of the wallet that owns the vehicle. */
  jwt: string;
  tokenId: number;
  /** The node the person agreed to, as the relay named it. */
  node: RelayNode;
  /** The connect link's code; none to finish a car that the relay has linked already. */
  code?: string;
  /** The node the page said the vehicle sends to until now; none if it said none. */
  leaving?: string;
};

/**
 * Sends a vehicle's data to a node from now on. Call it only once the person
 * confirmed: it writes, and its last step is public. Resolves with what the
 * relay says of the link once the address is out. Throws CarLockError,
 * NodeCarError, CarsUnavailableError (accounts v2 can't serve the account),
 * RelayError, VehicleConnectError, or what making the DID threw; connectFailure
 * reads them, and checkCar says where that left the car.
 */
export const connectCar = async (request: ConnectRequest): Promise<ConnectedVehicle> => {
  const begun = Date.now();
  const { user, tokenId } = request;
  return withCarLock(lockOf(user, tokenId), () => connectLocked(request, begun));
};

const connectLocked = async (
  request: ConnectRequest,
  begun: number,
): Promise<ConnectedVehicle> => {
  const { user, jwt, tokenId, node, code, leaving } = request;
  const { relayDid: relay, address, nodeId } = node;
  const goOn = () => {
    if (stoppedSince(user, tokenId, begun)) throw new NodeCarError('stopped');
  };
  /** The relay's link, if it's for this node and, once known, this DID. */
  const linkedHere = (list: ConnectedVehicle[], did?: string) =>
    list.find(
      (v) =>
        v.tokenId === tokenId &&
        v.nodeId === nodeId &&
        v.relayDid === relay &&
        `https://${v.hostname}` === address &&
        v.state !== 'stopped' &&
        (did === undefined || v.vehicleDid === did),
    );

  goOn();
  const connected = await fetchConnected(jwt);
  const before = connected.find((v) => v.tokenId === tokenId);
  // The person was told which node it leaves, or that it leaves none.
  if (
    before?.state === 'sending' &&
    before.nodeId !== nodeId &&
    before.hostname !== leaving
  ) {
    throw new NodeCarError('changed');
  }
  if (code === undefined && !linkedHere(connected)) throw new NodeCarError('changed');

  const ctx = await openContext(user);
  goOn();
  // Before anything is made: without it the relay would refuse at the end.
  if (code !== undefined) await sessionFor(ctx, user);
  const did = await carFor(ctx, request, connected, code !== undefined);
  goOn();
  rememberCar(user, tokenId, { did, relay, open: { address, step: 'connecting' } });

  /** The relay's yes to this car, node and person: right before the address, every time. */
  const agreed = async (): Promise<{ address: string }> => {
    goOn();
    let link: ConnectedVehicle | undefined;
    if (code === undefined) {
      // No code to ask with: the link the person made before must stand, and the
      // vehicle must still be theirs.
      const [list, owned] = await Promise.all([
        fetchConnected(jwt),
        fetchOwned(user.smartContractAddress as `0x${string}`),
      ]);
      if (owned.some((v) => v.tokenId === tokenId)) link = linkedHere(list, did);
    } else {
      link = linkedHere([await put(ctx, request, code, did)], did);
    }
    if (!link) throw new NodeCarError('changed');
    goOn();
    return { address };
  };

  /** The person's last word was stop, in a tab that may not get to all three itself. */
  const takeBack = async (): Promise<never> => {
    rememberCar(user, tokenId, { did, relay, open: { address, step: 'stopping' } });
    await disconnectVehicle(ctx, {
      vehicle: did,
      relay,
      address,
      unlink: () => unlinkCar(user, jwt, tokenId),
    }).then(
      () => rememberCar(user, tokenId, { did, relay }),
      () => undefined, // still remembered as stopping; checkCar says where it is
    );
    throw new NodeCarError('stopped');
  };

  try {
    await connectVehicle(ctx, { vehicle: did, relay, address, link: agreed });
  } catch (error) {
    // However it failed, the relay may have made the link after the stop deleted
    // it. With an address and a grant from before, the car would send again.
    if (stoppedSince(user, tokenId, begun)) return takeBack();
    // The DID belongs to another vehicle at the relay: the next try makes a new
    // one, and this one is shown.
    if (relayErrorIn(error)?.code === 'did-taken') {
      rememberCar(user, tokenId, null);
      setAside(user, did, relay, null);
    }
    throw error;
  }

  // It's out. If the person stopped it meanwhile, here or elsewhere, it goes again.
  const after = await fetchConnected(jwt).catch(() => undefined);
  const stopped = stoppedSince(user, tokenId, begun);
  if (stopped || (after && !after.some((v) => v.tokenId === tokenId))) {
    return takeBack();
  }
  if (!after) throw new NodeCarError('unchecked');
  const link = linkedHere(after, did);
  if (!link) throw new NodeCarError('changed');
  rememberCar(user, tokenId, { did, relay });
  return link;
};

const put = async (
  ctx: CarsContext,
  { user, tokenId, node }: ConnectRequest,
  code: string,
  vehicleDid: string,
): Promise<ConnectedVehicle> => {
  let session = await sessionFor(ctx, user);
  let renewed = false;
  for (let tries = 1; ; tries++) {
    try {
      return await putVehicle(user, session, tokenId, {
        nodeId: node.nodeId,
        code,
        vehicleDid,
      });
    } catch (error) {
      const refused = error instanceof RelayError ? error.code : undefined;
      if (refused === 'sign-in-again' && !renewed) {
        renewed = true;
        session = await sessionFor(ctx, user, { fresh: true });
        continue;
      }
      const early = refused === 'no-grant';
      if (!early || tries >= GRANT_TRIES) throw error;
      await waiting(GRANT_WAIT_MS);
    }
  }
};

const unlinkCar = (user: V2User, jwt: string, tokenId: number): Promise<void> =>
  deleteVehicle(jwt, tokenId).catch(() => deleteVehicleAsController(user, tokenId));

const causeOf = (error: unknown): unknown =>
  error instanceof VehicleConnectError ? error.cause : error;

const relayErrorIn = (error: unknown): RelayError | undefined => {
  const cause = causeOf(error);
  return cause instanceof RelayError ? cause : undefined;
};

/**
 * Why a car wasn't connected, for the screen: the reason alone. Where that left
 * the car is checkCar's to say, never guessed from this.
 */
export type ConnectFailure =
  | 'bad_link'
  | 'not_owner'
  | 'node_full'
  | 'too_often'
  | 'no_grant'
  | 'relay_unavailable'
  | 'signed_out'
  | 'sign_in_again'
  | 'no_account'
  | 'changed'
  | 'stopped'
  | 'other_account'
  | 'busy'
  | 'unsupported'
  | 'cancelled'
  | 'failed';

// A passkey prompt the person closed (useCarSession), told by name as elsewhere.
const promptClosed = (error: unknown) =>
  ['NotAllowedError', 'AbortError'].includes(
    String((error as { name?: unknown } | null)?.name),
  );

export const connectFailure = (error: unknown): ConnectFailure => {
  const cause = causeOf(error);
  if (cause instanceof NodeCarError) {
    return cause.reason === 'unchecked' ? 'failed' : cause.reason;
  }
  if (cause instanceof CarLockError) return cause.reason;
  switch (relayErrorIn(error)?.code) {
    case 'unknown-node':
      return 'bad_link';
    case 'not-owner':
      return 'not_owner';
    case 'node-full':
      return 'node_full';
    case 'too-many-requests':
      return 'too_often';
    case 'no-grant':
      return 'no_grant';
    case 'unavailable':
      return 'relay_unavailable';
    case 'sign-in-again':
      return 'sign_in_again';
    case 'unauthorized':
      return 'signed_out';
    default:
  }
  if (cause instanceof CarsUnavailableError) {
    return cause.reason === 'no_session' ? 'signed_out' : 'no_account';
  }
  return promptClosed(cause) ? 'cancelled' : 'failed';
};

/** Whether a failure came at or after the public step, whose answer can be lost. */
export const failedPublishing = (error: unknown): boolean =>
  (error instanceof VehicleConnectError && error.step === 'address') ||
  (error instanceof NodeCarError && error.reason === 'unchecked');

export type StopRequest = {
  user: V2User;
  jwt: string;
  /** null for a DID that is no vehicle's any more (nodeBook's aside). */
  tokenId: number | null;
  did: string;
  relay: string;
  /** The address shown to the person, which goes; null when none is known. */
  address: string | null;
  /** useCarSession: false once the person was sent to sign in. */
  ready: () => Promise<boolean>;
  /** The relay deleted the link, so nothing more is sent; the rest waits for another tab. */
  onHeld?: () => void;
};

/** How a stop left the car, by what the relay and the directory said after it. */
export type StopResult = {
  sending: 'no' | 'yes' | 'unknown';
  /** What is still there. */
  left: readonly NodeStep[];
  /** The node the car's public record names now: null for none, undefined when it couldn't be read. */
  address: string | null | undefined;
};

/**
 * Stops sending a vehicle's data. The relay's link goes at once, with the
 * wallet's session alone and whoever holds the car's lock, so that nothing holds
 * it up. Then, with the lock, the link again (a tab may have made it meanwhile),
 * the address the person was shown, and the grant. A step that fails doesn't stop
 * the next, and each one gone is enough to stop new data. Then both services are
 * asked again. Never throws; safe to repeat. What is left, an address other than
 * the one shown included, is remembered for the next visit.
 */
export const stopCar = async (request: StopRequest): Promise<StopResult> => {
  const { user, jwt, tokenId, did, relay, address, ready, onHeld } = request;
  const keep = (at: string | null) => {
    if (tokenId === null) return setAside(user, did, relay, at);
    const before = readBook(user).cars[tokenId]?.did;
    if (before && before !== did) setAside(user, before, relay, null);
    rememberCar(user, tokenId, { did, relay, open: { address: at, step: 'stopping' } });
  };

  let unlinked = tokenId === null;
  if (tokenId !== null) {
    markStopped(user, tokenId);
    try {
      await deleteVehicle(jwt, tokenId);
      unlinked = true;
    } catch {
      // Tried again below, also as the car's controller.
    }
  }

  /** What they say now, not what the steps should have done. */
  const settle = async (grantLeft: boolean): Promise<StopResult> => {
    const [list, named] = await Promise.all([
      tokenId === null ? [] : fetchConnected(jwt).catch(() => undefined),
      publishedAddress(did),
    ]);
    const link = list?.find((v) => v.tokenId === tokenId);
    // Not asked, the relay's answer to the deletion is its last word.
    const linked = list ? !!link : !unlinked;
    // With all three still there it sends, also when the relay has yet to see the
    // address of a car that was just connected.
    const whole =
      !!link &&
      link.state !== 'stopped' &&
      grantLeft &&
      named === `https://${link.hostname}`;
    let sending: StopResult['sending'] = 'no';
    if (list) sending = link?.state === 'sending' || whole ? 'yes' : 'no';
    else if (!unlinked) sending = 'unknown';
    return {
      sending,
      left: [
        ...(linked ? (['link'] as const) : []),
        ...(named ? (['address'] as const) : []),
        ...(grantLeft ? (['grant'] as const) : []),
      ],
      address: named,
    };
  };

  // After the link, so a passkey prompt that's closed doesn't keep it.
  const allowed = await ready().catch(() => false);
  try {
    return await withCarLock(
      lockOf(user, tokenId ?? did),
      async () => {
        keep(address);
        let grantLeft = false;
        try {
          if (!allowed) throw new CarsUnavailableError('no_session');
          await disconnectVehicle(await openContext(user), {
            vehicle: did,
            relay,
            address,
            unlink: async () => {
              if (tokenId !== null) await unlinkCar(user, jwt, tokenId);
            },
          });
          unlinked = true;
        } catch (error) {
          // Without the person's own context the address and the grant weren't tried.
          const known = error instanceof VehicleDisconnectError;
          grantLeft = !known || error.left.includes('grant');
          if (known && !error.left.includes('link')) unlinked = true;
        }
        const result = await settle(grantLeft);
        if (result.left.length || result.address === undefined) {
          keep(result.address ?? address);
        } else if (tokenId === null) {
          forgetAside(user, did);
        } else {
          rememberCar(user, tokenId, { did, relay });
        }
        return result;
      },
      { withoutLocks: 'page', onHeld: () => unlinked && onHeld?.() },
    );
  } catch {
    // Another tab holds the car. It sees the mark: one that was connecting takes
    // back what it did, and one that was stopping finishes. Its notes stand.
    return settle(true);
  }
};
