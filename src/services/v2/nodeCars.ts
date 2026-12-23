/**
 * nodeCars.ts
 *
 * Sending a car's data to a node and stopping it, for /connect-node. The page
 * lists the wallet's vehicles by their NFTs; a node knows a car only by its
 * did:dimo DID. The relay's link ties the two together, and is made by proving
 * both in one request. So a vehicle connected for the first time gets a DID
 * here (addCar), and this browser remembers which.
 *
 * The order is the SDK's (connectVehicle): the grant, the relay's link, and last
 * the address in the car's DID document, which is public. Nothing before that
 * is, and the relay sends nothing until then. A tab closed half way is finished
 * by asking for the same again. Nothing here runs, or signs, before the person
 * confirmed. Loaded with the connect screens only.
 */
import {
  addCar,
  carNodeAddress,
  type CarsContext,
  connectVehicle,
  DirectoryClient,
  disconnectVehicle,
  finishCar,
  listCars,
  type NodeStep,
  VehicleConnectError,
  VehicleDisconnectError,
} from '@dimo-network/transactions/accounts';

import { fetchVehicles } from '../identityService';
import { v2Config, type V2User } from './accountsV2';
import { CarsUnavailableError, openContext } from './cars';
import {
  type ConnectedVehicle,
  deleteVehicle,
  deleteVehicleAsController,
  putVehicle,
  RelayError,
  type RelayNode,
} from './nodeRelay';

export type { NodeStep };

/**
 * What this browser remembers of a vehicle: its DID, and, while something is
 * half done, to which node and what. DIDs and hostnames only: no code, no key,
 * nothing that signs.
 */
export type Remembered = {
  did: string;
  open?: { relay: string; address: string | null; step: 'connecting' | 'stopping' };
};
type Book = Record<string, Remembered>;

const PREFIX = 'dimo-login.node-cars:';
const DID = /^did:dimo:[a-z2-7]{24}$/;

const isRemembered = (value: unknown): value is Remembered => {
  const entry = value as Partial<Remembered> | null;
  if (typeof entry !== 'object' || entry === null) return false;
  if (typeof entry.did !== 'string' || !DID.test(entry.did)) return false;
  const { open } = entry;
  return (
    open === undefined ||
    (typeof open === 'object' &&
      open !== null &&
      typeof open.relay === 'string' &&
      DID.test(open.relay) &&
      (open.address === null || typeof open.address === 'string') &&
      (open.step === 'connecting' || open.step === 'stopping'))
  );
};

/** What this browser remembers of the person's vehicles, by token id. */
export const readBook = (user: V2User): Book => {
  try {
    const stored: unknown = JSON.parse(
      localStorage.getItem(PREFIX + user.subOrganizationId) ?? '{}',
    );
    if (!stored || typeof stored !== 'object') return {};
    return Object.fromEntries(
      Object.entries(stored).filter(
        ([tokenId, entry]) => /^\d+$/.test(tokenId) && isRemembered(entry),
      ),
    );
  } catch {
    return {};
  }
};

const remember = (user: V2User, tokenId: number, entry: Remembered | null): void => {
  const book = readBook(user);
  if (entry) book[tokenId] = entry;
  else delete book[tokenId];
  try {
    localStorage.setItem(PREFIX + user.subOrganizationId, JSON.stringify(book));
  } catch {
    // Kept nowhere: a try that stops half way then makes the vehicle another DID.
  }
};

/**
 * The vehicle's DID: the one it's connected under, or the one this browser made
 * for it before, as long as the person controls it; else a new one. A DID that
 * another of the vehicles uses is never taken: a node would mix the two cars.
 */
const carFor = async (
  ctx: CarsContext,
  user: V2User,
  tokenId: number,
  connected: ConnectedVehicle[],
): Promise<string> => {
  const book = readBook(user);
  const others = new Set([
    ...connected.filter((v) => v.tokenId !== tokenId).map((v) => v.vehicleDid),
    ...Object.entries(book)
      .filter(([id]) => id !== String(tokenId))
      .map(([, entry]) => entry.did),
  ]);
  const candidates = [
    connected.find((v) => v.tokenId === tokenId)?.vehicleDid,
    book[tokenId]?.did,
  ].filter((did): did is string => !!did && !others.has(did));

  if (candidates.length) {
    const cars = await listCars(ctx);
    for (const did of candidates) {
      const state = cars.find((car) => car.did === did)?.state;
      if (state === 'unfinished') await finishCar(ctx, did);
      if (state === 'active' || state === 'unfinished') return did;
    }
  }
  const made = await addCar(ctx);
  remember(user, tokenId, { did: made.did });
  if (!made.finished) await finishCar(ctx, made.did);
  return made.did;
};

/** The relay asks the org host as we do, and may not see a grant or a DID made a moment ago. */
const GRANT_TRIES = 5;
const GRANT_WAIT_MS = 2_000;

const waiting = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const link = async (
  user: V2User,
  jwt: string,
  tokenId: number,
  body: Parameters<typeof putVehicle>[3],
): Promise<{ address: string }> => {
  for (let tries = 1; ; tries++) {
    try {
      return await putVehicle(user, jwt, tokenId, body);
    } catch (error) {
      const early = error instanceof RelayError && error.code === 'no-grant';
      if (!early || tries >= GRANT_TRIES) throw error;
      await waiting(GRANT_WAIT_MS);
    }
  }
};

export type ConnectRequest = {
  user: V2User;
  /** The node-relay session of the wallet that owns the vehicle. */
  jwt: string;
  tokenId: number;
  /** The node the person agreed to, as the relay named it. */
  node: Pick<RelayNode, 'nodeId' | 'relayDid' | 'address'>;
  /** The connect link's code; none to finish a car that the relay has linked already. */
  code?: string;
  /** What the relay listed before. */
  connected: ConnectedVehicle[];
};

/**
 * Sends a vehicle's data to a node from now on. Call it only once the person
 * confirmed: it writes, and its last step is public. Throws CarsUnavailableError
 * (accounts v2 can't serve the account), VehicleConnectError, or what making the
 * DID threw; connectFailure reads them.
 */
export const connectCar = async (request: ConnectRequest): Promise<void> => {
  const { user, jwt, tokenId, node, code, connected } = request;
  const ctx = await openContext(user);
  const did = await carFor(ctx, user, tokenId, connected);
  const { relayDid: relay, address, nodeId } = node;
  remember(user, tokenId, { did, open: { relay, address, step: 'connecting' } });
  try {
    await connectVehicle(ctx, {
      vehicle: did,
      relay,
      address,
      link: async () =>
        code === undefined
          ? { address }
          : link(user, jwt, tokenId, { nodeId, code, vehicleDid: did }),
    });
  } catch (error) {
    // The DID belongs to another vehicle at the relay: the next try makes a new one.
    if (relayErrorIn(error)?.code === 'did-taken') remember(user, tokenId, null);
    throw error;
  }
  remember(user, tokenId, { did });
};

const relayErrorIn = (error: unknown): RelayError | undefined => {
  const cause = error instanceof VehicleConnectError ? error.cause : error;
  return cause instanceof RelayError ? cause : undefined;
};

/**
 * Why a car wasn't connected, for the screen. Only `unconfirmed` may have made
 * anything public.
 */
export type ConnectFailure =
  | 'bad_link'
  | 'not_owner'
  | 'node_full'
  | 'signed_out'
  | 'no_account'
  | 'cancelled'
  | 'unconfirmed'
  | 'failed';

// A passkey prompt the person closed (useCarSession), told by name as elsewhere.
const promptClosed = (error: unknown) =>
  ['NotAllowedError', 'AbortError'].includes(
    String((error as { name?: unknown } | null)?.name),
  );

export const connectFailure = (error: unknown): ConnectFailure => {
  if (error instanceof VehicleConnectError && error.step === 'address') {
    return 'unconfirmed';
  }
  switch (relayErrorIn(error)?.code) {
    case 'unknown-node':
      return 'bad_link';
    case 'not-owner':
      return 'not_owner';
    case 'node-full':
      return 'node_full';
    case 'unauthorized':
      return 'signed_out';
    default:
  }
  if (error instanceof CarsUnavailableError) {
    return error.reason === 'no_session' ? 'signed_out' : 'no_account';
  }
  return promptClosed(error) ? 'cancelled' : 'failed';
};

export type StopRequest = {
  user: V2User;
  jwt: string;
  tokenId: number;
  did: string;
  relay: string;
  /** The address shown to the person; null when none is known. */
  address: string | null;
  /** useCarSession: false once the person was sent to sign in. */
  ready: () => Promise<boolean>;
};

/**
 * Stops sending a vehicle's data. The relay's link goes first, with the wallet's
 * session alone, so it goes even when nothing else can be reached. Then the
 * address and the grant (disconnectVehicle). Resolves with what is still there,
 * nothing when all three are gone; each one gone is enough to stop new data.
 * Safe to repeat. What is left is remembered for the next visit.
 */
export const stopCar = async (request: StopRequest): Promise<readonly NodeStep[]> => {
  const { user, jwt, tokenId, did, relay, address, ready } = request;
  remember(user, tokenId, { did, open: { relay, address, step: 'stopping' } });
  let linked = true;
  try {
    await deleteVehicle(jwt, tokenId);
    linked = false;
  } catch {
    // Tried again below, as the car's controller.
  }
  let left: readonly NodeStep[];
  try {
    // After the link, so a passkey prompt that's closed doesn't keep it.
    if (!(await ready())) throw new CarsUnavailableError('no_session');
    await disconnectVehicle(await openContext(user), {
      vehicle: did,
      relay,
      address,
      unlink: async () => {
        if (linked) await deleteVehicleAsController(user, tokenId);
      },
    });
    left = [];
  } catch (error) {
    // Without the person's own context the other two weren't tried.
    left =
      error instanceof VehicleDisconnectError
        ? error.left
        : [
            ...(linked ? (['link'] as const) : []),
            ...(address === null ? [] : (['address'] as const)),
            'grant',
          ];
  }
  if (!left.length) remember(user, tokenId, { did });
  return left;
};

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
      const { make = '', model = '', year = 0 } = definition ?? {};
      owned.push({ tokenId, make, model, year });
    }
    if (!pageInfo.hasNextPage || !pageInfo.endCursor) break;
    cursor = pageInfo.endCursor;
  }
  return owned;
};

/**
 * The node a car's DID document names now, from the directory's verified log:
 * null for none, undefined when it can't be read. Public, so it needs no sign-in.
 */
export const publishedAddress = async (
  did: string,
): Promise<string | null | undefined> => {
  try {
    const log = await new DirectoryClient(v2Config().directoryUrl).auditLog(did);
    return carNodeAddress(log[log.length - 1].operation);
  } catch {
    return undefined;
  }
};
