/**
 * cars.ts
 *
 * Cars and sharing on the org host (design 4.6; v2CarsGate says where): the
 * person's own DID is the repository, a car is a did:dimo DID whose custody
 * key sits in the person's Turnkey sub-org, and a share is a delegation
 * record. Built from accounts v2's pieces (accountsV2.ts): its dauth session
 * names the person, and the wallet and the custody keys sign with the same
 * Turnkey session stamper, so nothing shows an extra prompt. Org host sessions
 * and the DPoP key stay in module memory. Loaded with the v2 car screens only.
 */
import {
  type AccessEntry,
  addCar as sdkAddCar,
  carAccess as sdkCarAccess,
  type CarEntry,
  type CarState,
  type CarsContext,
  DirectoryClient,
  finishCar as sdkFinishCar,
  listCars,
  normalizeUrl,
  openRepository,
  OrgHostClient,
  type OrgHostSessions,
  type ReadAbility,
  revokeShare,
  type Scope,
  type Session,
  shareCar,
  signIn,
  TurnkeyCarCustody,
  TurnkeyWalletSigner,
  turnkeyWalletDidKey,
} from '@dimo-network/transactions/accounts';
import { captureException } from '@sentry/react';
import type { ApiKeyStamper } from '@turnkey/api-key-stamper';
import { TurnkeyClient } from '@turnkey/http';

import { v2CarsAllowed } from '../../utils/v2CarsGate';
import { clearWalletSession, getWalletSession, isKeySession } from '../accountStore';
import {
  getSessionStamper,
  getSessionStamperExpiry,
  SEND_MARGIN_MS,
} from '../sessionStamper';
import { getKernelSigner, getSessionKeyStamper } from '../turnkeyService';
import { ensureV2Session, v2Config, type V2Unavailable, type V2User } from './accountsV2';
import type { OtherAccountSession } from './otherAccount';

export type { CarEntry, CarState, ReadAbility };

/** A session is signed in again once it has less than this left. */
const SESSION_MARGIN_MS = 20_000;

/**
 * The accounts v2 sign-in's budget for the car screens, which have no v1 to
 * fall back to (sends keep 20 s): a v1 account's first visit claims its DID
 * (PUT /api/v2/me/did: several Turnkey reads, a root-quorum update and a
 * database transaction, retried while accounts answers 503).
 */
export const CARS_SIGN_IN_BUDGET_MS = 45_000;

/** Each request of that sign-in (sends keep 10 s): the claim's one PUT /me/did can take longer on a cold start. */
export const CARS_REQUEST_TIMEOUT_MS = 30_000;

/**
 * Why the person's cars can't be reached: not allowed here (v2CarsAllowed: a
 * development environment with the org host set), or why v2 can't serve the
 * account.
 */
export class CarsUnavailableError extends Error {
  readonly reason: 'not_allowed' | V2Unavailable['reason'];
  constructor(reason: CarsUnavailableError['reason']) {
    super(`Cars are unavailable (${reason})`);
    this.name = 'CarsUnavailableError';
    this.reason = reason;
  }
}

/**
 * The org host, as REACT_APP_ORG_HOST_URL names it, without surrounding space
 * or trailing slashes: the DID's dimo_org_host and the host's own audience are
 * compared as exact strings, so `https://host/` would read as another host.
 */
export const orgHostUrl = (): string => {
  const url = normalizeUrl(process.env.REACT_APP_ORG_HOST_URL?.trim() ?? '');
  if (!url) throw new CarsUnavailableError('config_missing');
  return url;
};

/**
 * Org host sessions for the person, one per scope, signed in by the wallet
 * with the org host as the audience. A session is used until it has 20 s left
 * by the device clock, which is the clock signIn set expiresAt by; `fresh`
 * (after the host said the token expired) always signs in again. A failed
 * sign-in isn't kept.
 */
const orgHostSessions = (sign: (scope: Scope) => Promise<Session>): OrgHostSessions => {
  const sessions = new Map<Scope, Promise<Session>>();
  return async (scope, opts) => {
    const cached = sessions.get(scope);
    if (cached && !opts?.fresh) {
      const session = await cached.catch(() => undefined);
      if (session && session.expiresAt.getTime() - SESSION_MARGIN_MS > Date.now()) {
        return session;
      }
    }
    const signing = sign(scope);
    sessions.set(scope, signing);
    signing.catch(() => {
      if (sessions.get(scope) === signing) sessions.delete(scope);
    });
    return signing;
  };
};

// The context, for one account, its DID and the Turnkey session that signs.
let cached: { key: string; stamper: ApiKeyStamper; ctx: Promise<CarsContext> } | null =
  null;
// Contexts whose repository is open (design 4.1), so it's opened once each.
const opened = new WeakMap<CarsContext, Promise<unknown>>();
// The latest v2 session's offset from dauth's clock: grants start (and their
// end is checked) by the server's time, not the device's.
let clockOffsetMs: number | undefined;
// Each context's identity sessions for dauth's /exchange (exchangeIdentity),
// cached as org host sessions are.
const exchangeSessions = new WeakMap<CarsContext, OrgHostSessions>();

const buildContext = async (
  user: V2User & { walletAddress: `0x${string}` },
  person: string,
  dpopKey: Session['dpopKey'],
  stamper: ApiKeyStamper,
  // The v2 session's offset from dauth's clock, read when the context is used.
  offsetMs: () => number | undefined = () => clockOffsetMs,
): Promise<CarsContext> => {
  const cfg = v2Config();
  const url = orgHostUrl();
  const { subOrganizationId: organizationId, walletAddress } = user;
  const client = new TurnkeyClient(
    { baseUrl: getKernelSigner().config.turnkeyApiBaseUrl },
    stamper,
  );
  const wallet = new TurnkeyWalletSigner({
    client,
    organizationId,
    walletAddress,
    didKey: await turnkeyWalletDidKey(client, organizationId, walletAddress),
  });
  const sessionsFor = (audience: string) =>
    orgHostSessions((scope) =>
      signIn(cfg, {
        did: person,
        signer: wallet,
        fragment: 'wallet',
        scope: [scope],
        audience: [audience],
        dpopKey,
      }),
    );
  const sessions = sessionsFor(url);
  const ctx: CarsContext = {
    person,
    wallet,
    directory: new DirectoryClient(cfg.directoryUrl),
    orgHost: new OrgHostClient({ url, sessions }),
    orgHostUrl: url,
    custody: new TurnkeyCarCustody({ client, organizationId }),
    now: () => new Date(Date.now() + (offsetMs() ?? 0)),
  };
  exchangeSessions.set(ctx, sessionsFor(`${normalizeUrl(cfg.dauthUrl)}/exchange`));
  return ctx;
};

/**
 * What the SDK's car flows need for the signed-in account: its person DID
 * (from the accounts v2 session, claimed first if need be), the wallet that
 * signs its DID updates, the directory, the org host and the car custody,
 * and its clock is dauth's, by the v2 session's clockOffsetMs. Reused for the
 * same account and Turnkey session. Throws
 * CarsUnavailableError where cars aren't allowed or when v2 can't serve the account.
 */
export const carsContext = async (user: V2User): Promise<CarsContext> => {
  if (!v2CarsAllowed()) throw new CarsUnavailableError('not_allowed');
  const ready = await ensureV2Session(user, {
    signInBudgetMs: CARS_SIGN_IN_BUDGET_MS,
    requestTimeoutMs: CARS_REQUEST_TIMEOUT_MS,
  });
  if (ready.kind !== 'ready') {
    // Signed out, or v2 can't serve the account now: drop what it signed in with.
    cached = null;
    throw new CarsUnavailableError(ready.reason);
  }
  const stamper = getSessionStamper();
  const { walletAddress } = user;
  if (!stamper) throw new CarsUnavailableError('no_session');
  if (!walletAddress) throw new CarsUnavailableError('address_mismatch');

  const { did, dpopKey } = ready.session;
  clockOffsetMs = ready.session.clockOffsetMs;
  const key = `${user.subOrganizationId} ${walletAddress.toLowerCase()} ${did}`;
  if (cached?.key === key && cached.stamper === stamper) return cached.ctx;
  const ctx = buildContext({ ...user, walletAddress }, did, dpopKey, stamper);
  const entry = { key, stamper, ctx };
  cached = entry;
  ctx.catch(() => {
    if (cached === entry) cached = null;
  });
  return ctx;
};

/**
 * The cars context of a second account the person signed in to inside a flow
 * (otherAccount.ts: a move), built as carsContext builds the signed-in one's
 * but from that sign-in's own stamper and v2 session. Nothing is cached or
 * stored: the signed-in account's context, stamper and clock are untouched.
 * Throws CarsUnavailableError where cars aren't allowed.
 */
export const carsContextFor = async (
  other: OtherAccountSession,
): Promise<CarsContext> => {
  if (!v2CarsAllowed()) throw new CarsUnavailableError('not_allowed');
  const { clockOffsetMs: offset } = other.session;
  return buildContext(
    other.user,
    other.person,
    other.session.dpopKey,
    other.stamper,
    () => offset,
  );
};

/**
 * The person's identity session for dauth's /exchange (car details,
 * carDetails.ts): /exchange takes only an identity token addressed to it
 * (`<dauth>/exchange`) with the read scope, so the wallet signs in for that,
 * with the v2 session's DPoP key, and the access tokens the exchange mints are
 * bound to that key. Reused as org host sessions are; `fresh` signs in again.
 * Throws as carsContext does.
 */
export const exchangeIdentity = async (
  user: V2User,
  opts?: { fresh?: boolean },
): Promise<Session> => {
  const ctx = await carsContext(user);
  const sessions = exchangeSessions.get(ctx);
  if (!sessions) throw new CarsUnavailableError('config_missing');
  return sessions('read', opts);
};

/**
 * Whether the account's email-code session can serve car calls, which need
 * SEND_MARGIN_MS left on the Turnkey session (ensureV2Session is no_session
 * with less). The car screens ask after validateSession, which renews a
 * passkey session that ends soon but lets an email session through with any
 * time left (a send falls back to v1; cars can't). So, as validateSession
 * treats a passkey: the session is opened again from the stored credential
 * when that outlasts the margin and the open one doesn't; false, for a new
 * code, when the credential doesn't outlast it or can't be used. The stored
 * end counts even when the open session claims more: KernelSigner counts a
 * session opened again after a reload from then, but the credential ends
 * when it did. True for a passkey session.
 */
export const emailSessionForCars = async (
  subOrganizationId: string,
): Promise<boolean> => {
  const stored = getWalletSession(subOrganizationId);
  // A code's session, v1 or v2; anything else is a passkey's (or none).
  if (!isKeySession(stored)) return true;
  const outlasts = (at: number) => at - Date.now() >= SEND_MARGIN_MS;
  if (!outlasts(stored.expiresAt)) return false;
  if (outlasts(getSessionStamperExpiry() ?? 0)) return true;
  try {
    await getKernelSigner().openSessionWithApiStamper(
      subOrganizationId,
      getSessionKeyStamper(stored),
    );
    return true;
  } catch {
    // As validateSession does: fixed text for Sentry (the caught error can
    // quote the key), and a new code is the way back in.
    captureException(new Error('Stored wallet session could not be used'));
    clearWalletSession(subOrganizationId);
    return false;
  }
};

/**
 * The context, with the person's repository open: opened on first use, again
 * after a failure. Exported for the car delete flow (carDelete.ts), which
 * loads with its own screen.
 */
export const openContext = async (user: V2User): Promise<CarsContext> => {
  const ctx = await carsContext(user);
  let opening = opened.get(ctx);
  if (!opening) {
    opening = openRepository(ctx);
    opened.set(ctx, opening);
    opening.catch(() => {
      if (opened.get(ctx) === opening) opened.delete(ctx);
    });
  }
  await opening;
  return ctx;
};

/** The person's cars. The first visit opens their repository on the org host. */
export const loadCars = async (user: V2User): Promise<CarEntry[]> =>
  listCars(await openContext(user));

/**
 * Whether a car can be offered for sharing: only an active one (listCars'
 * state), never one that is deleted (soft or hard), sold or unfinished.
 */
export const canShare = (car: CarEntry): boolean => car.state === 'active';

/** Adds a car. `finished: false` when its DID wasn't submitted: finishCar does that. */
export const addCar = async (user: V2User): Promise<CarEntry> =>
  sdkAddCar(await openContext(user));

/** Submits the DID of a car added without one. */
export const finishCar = async (user: V2User, car: string): Promise<void> =>
  sdkFinishCar(await openContext(user), car);

/** Who can reach a car now; only the person's own grants can be revoked here. */
export type CarAccessEntry = AccessEntry & { revocable: boolean };

export const carAccess = async (user: V2User, car: string): Promise<CarAccessEntry[]> => {
  const ctx = await openContext(user);
  const own = `at://${ctx.person}/network.dimo.delegation/`;
  return (await sdkCarAccess(ctx, car)).map((entry) => ({
    ...entry,
    revocable: entry.uri.startsWith(own),
  }));
};

/** Revokes one of the person's grants by its URI. */
export const revoke = async (user: V2User, uri: string): Promise<void> =>
  revokeShare(await openContext(user), uri);

export type ShareCarsRequest = {
  cars: string[];
  to: string;
  abilities: ReadAbility[];
  validTo?: Date;
  /**
   * The app the grant is limited to (its client allowlist), when `to` is
   * another DID. Never `to` itself: the grantee exchanging the grant is the
   * caller, never a client, so the SDK refuses it (client_is_grantee).
   */
  client?: string;
};

export type SharedCar = { car: string; uri: string; pending: boolean };

/** shareCars stopped at `cause`: `shared` are the cars it granted before. */
export class ShareCarsError extends Error {
  readonly shared: SharedCar[];
  constructor(shared: SharedCar[], cause: unknown) {
    super('Sharing stopped partway', { cause });
    this.name = 'ShareCarsError';
    this.shared = shared;
  }
}

/**
 * Grants `to` the abilities on each car, one delegation per car, in order. It
 * stops at the first failure with ShareCarsError, whose `shared` are the cars
 * granted before it: they stay shared, so they mustn't be shared again.
 */
export const shareCars = async (
  user: V2User,
  { cars, to, abilities, validTo, client }: ShareCarsRequest,
): Promise<SharedCar[]> => {
  const ctx = await openContext(user);
  const shared: SharedCar[] = [];
  for (const car of cars) {
    try {
      const { uri, pending } = await shareCar(ctx, {
        vehicle: car,
        to,
        abilities,
        ...(validTo && { validTo }),
        ...(client && { clients: [client] }),
      });
      shared.push({ car, uri, pending });
    } catch (error) {
      throw new ShareCarsError(shared, error);
    }
  }
  return shared;
};
