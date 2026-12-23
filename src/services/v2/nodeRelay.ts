/**
 * nodeRelay.ts
 *
 * DIMO's relay (node-services, relay/), which sends the data of cars whose
 * controllers chose a node to that node. Its API takes two credentials: a
 * session of the dex client node-relay, which says whose the NFT is, and an
 * identity token from dauth, which says who controls the car's DID. Connecting
 * takes both; reading and disconnecting take either, and here they use the
 * session, so that nothing is signed until the person asked for something.
 *
 * What it answers is shown on a page people decide by, so each field is checked
 * before it's used, and none of its texts is shown. Errors here never carry the
 * connect code, an address or a server's message. Loaded with the connect
 * screens only.
 */
import {
  authedFetch,
  isNodeAddress,
  normalizeUrl,
} from '@dimo-network/transactions/accounts';

import type { ConnectLink } from '../../utils/connectNodePage';
import { fetchWithTimeout } from '../../utils/withTimeout';
import type { V2User } from './accountsV2';
import { identityFor } from './cars';

/** A node, as the relay knows it. `address` is `https://<hostname>`. */
export type RelayNode = {
  nodeId: string;
  hostname: string;
  relayDid: string;
  address: string;
};

export type RelayState = 'sending' | 'waiting-address' | 'elsewhere' | 'stopped';
export type StoppedReason =
  'owner-changed' | 'no-grant' | 'node-gone' | 'vehicle-deleted';

/** A car connected to a node. `hostname` is '' for a node that is gone. */
export type ConnectedVehicle = {
  tokenId: number;
  vehicleDid: string;
  nodeId: string;
  hostname: string;
  relayDid: string;
  state: RelayState;
  reason?: StoppedReason;
  lastSentAt?: string;
};

/** The relay's own codes, and what this client makes of no answer or a wrong one. */
export type RelayErrorCode =
  | 'bad-request'
  | 'unauthorized'
  | 'not-owner'
  | 'unknown-node'
  | 'not-connected'
  | 'no-grant'
  | 'did-taken'
  | 'node-full'
  | 'too-many-requests'
  | 'unavailable'
  | 'no-answer'
  | 'bad-answer';

const CODES: ReadonlySet<string> = new Set<RelayErrorCode>([
  'bad-request',
  'unauthorized',
  'not-owner',
  'unknown-node',
  'not-connected',
  'no-grant',
  'did-taken',
  'node-full',
  'too-many-requests',
  'unavailable',
]);

export class RelayError extends Error {
  readonly code: RelayErrorCode;
  readonly status?: number;
  constructor(code: RelayErrorCode, status?: number) {
    super(`Relay: ${code}${status === undefined ? '' : ` (${status})`}`);
    this.name = 'RelayError';
    this.code = code;
    this.status = status;
  }
}

const READ_TIMEOUT_MS = 20_000;
// The relay gives a write 50 s, with every check it makes.
const WRITE_TIMEOUT_MS = 55_000;

const DID = /^did:dimo:[a-z2-7]{24}$/;
const NODE_ID = /^[a-z0-9][a-z0-9-]{0,62}$/;
const STATES: readonly unknown[] = ['sending', 'waiting-address', 'elsewhere', 'stopped'];
const REASONS: readonly unknown[] = [
  'owner-changed',
  'no-grant',
  'node-gone',
  'vehicle-deleted',
];

/** The relay, as REACT_APP_NODE_RELAY_URL names it: also what identity tokens for it are addressed to. */
const relayUrl = (): string => {
  const url = normalizeUrl(process.env.REACT_APP_NODE_RELAY_URL?.trim() ?? '');
  if (!url) throw new RelayError('unavailable');
  return url;
};

const send =
  (timeoutMs: number): typeof fetch =>
  (input, init) =>
    fetchWithTimeout(
      input,
      {
        ...init,
        credentials: 'omit',
        cache: 'no-store',
        redirect: 'error',
        referrerPolicy: 'no-referrer',
      },
      timeoutMs,
    );

/** The parsed body of a 2xx answer, or RelayError. */
const answer = async (request: Promise<Response>): Promise<unknown> => {
  let response: Response;
  try {
    response = await request;
  } catch {
    // The caught error can name the address, with the code in it.
    throw new RelayError('no-answer');
  }
  const body: unknown = await response.json().catch(() => undefined);
  if (response.ok) return body;
  const code = (body as { error?: unknown } | null | undefined)?.error;
  throw new RelayError(
    typeof code === 'string' && CODES.has(code)
      ? (code as RelayErrorCode)
      : 'unavailable',
    response.status,
  );
};

type Fields = Record<string, unknown>;
const fieldsOf = (value: unknown): Fields =>
  value && typeof value === 'object' ? (value as Fields) : {};
const isDid = (value: unknown): value is string =>
  typeof value === 'string' && DID.test(value);

/** The node a connect link names. `unknown-node`: there's none, or the code was replaced. */
export const fetchNode = async ({ node, code }: ConnectLink): Promise<RelayNode> => {
  const query = new URLSearchParams({ code });
  const url = `${relayUrl()}/v1/nodes/${encodeURIComponent(node)}?${query}`;
  const { nodeId, hostname, relayDid, address } = fieldsOf(
    await answer(send(READ_TIMEOUT_MS)(url)),
  );
  if (
    nodeId !== node ||
    !isNodeAddress(address) ||
    address !== `https://${String(hostname)}` ||
    !isDid(relayDid)
  ) {
    throw new RelayError('bad-answer');
  }
  return { nodeId: node, hostname: hostname as string, relayDid, address };
};

const vehicleOf = (value: unknown): ConnectedVehicle => {
  const v = fieldsOf(value);
  const hostname = v.hostname;
  if (
    !Number.isSafeInteger(v.tokenId) ||
    (v.tokenId as number) < 1 ||
    !isDid(v.vehicleDid) ||
    !isDid(v.relayDid) ||
    typeof v.nodeId !== 'string' ||
    !NODE_ID.test(v.nodeId) ||
    typeof hostname !== 'string' ||
    (hostname !== '' && !isNodeAddress(`https://${hostname}`)) ||
    !STATES.includes(v.state)
  ) {
    throw new RelayError('bad-answer');
  }
  const lastSentAt = v.lastSentAt;
  return {
    tokenId: v.tokenId as number,
    vehicleDid: v.vehicleDid,
    nodeId: v.nodeId,
    hostname,
    relayDid: v.relayDid,
    state: v.state as RelayState,
    ...(REASONS.includes(v.reason) && { reason: v.reason as StoppedReason }),
    ...(typeof lastSentAt === 'string' &&
      Number.isFinite(Date.parse(lastSentAt)) && { lastSentAt }),
  };
};

const session = (jwt: string) => ({ 'X-Dimo-Session': jwt });

/** The cars this wallet connected. */
export const fetchConnected = async (jwt: string): Promise<ConnectedVehicle[]> => {
  const list = await answer(
    send(READ_TIMEOUT_MS)(`${relayUrl()}/v1/vehicles`, { headers: session(jwt) }),
  );
  if (!Array.isArray(list)) throw new RelayError('bad-answer');
  return list.map(vehicleOf);
};

/** A write with the person's identity token; one the relay refuses (401) is signed in for again, once. */
const signedWrite = async (
  user: V2User,
  tokenId: number,
  init: RequestInit,
): Promise<unknown> => {
  const base = relayUrl();
  const write = async (fresh: boolean) => {
    const identity = await identityFor(user, base, 'write', { fresh });
    return answer(
      authedFetch(
        { fetchImpl: send(WRITE_TIMEOUT_MS) },
        identity,
        'relay',
      )(`${base}/v1/vehicles/${tokenId}`, init),
    );
  };
  try {
    return await write(false);
  } catch (error) {
    if (error instanceof RelayError && error.code === 'unauthorized') return write(true);
    throw error;
  }
};

/** Links a car to the link's node. Resolves with the address to publish. Safe to repeat. */
export const putVehicle = async (
  user: V2User,
  jwt: string,
  tokenId: number,
  body: { nodeId: string; code: string; vehicleDid: string },
): Promise<{ address: string }> => {
  const { address } = fieldsOf(
    await signedWrite(user, tokenId, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', ...session(jwt) },
      body: JSON.stringify(body),
    }),
  );
  if (!isNodeAddress(address)) throw new RelayError('bad-answer');
  return { address };
};

const goneIsFine = (error: unknown) => {
  if (error instanceof RelayError && error.code === 'not-connected') return;
  throw error;
};

/** Deletes a car's link with the wallet's session alone, so it needs nothing of accounts v2 or dauth. */
export const deleteVehicle = async (jwt: string, tokenId: number): Promise<void> => {
  await answer(
    send(WRITE_TIMEOUT_MS)(`${relayUrl()}/v1/vehicles/${tokenId}`, {
      method: 'DELETE',
      headers: session(jwt),
    }),
  ).catch(goneIsFine);
};

/** The same with the identity token, for when the session wasn't taken. */
export const deleteVehicleAsController = async (
  user: V2User,
  tokenId: number,
): Promise<void> => {
  await signedWrite(user, tokenId, { method: 'DELETE' }).catch(goneIsFine);
};
