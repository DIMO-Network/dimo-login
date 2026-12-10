/**
 * accountSession.ts
 *
 * The accounts v2 calls that need no DID, through the transactions SDK
 * (@dimo-network/transactions/accounts 0.8.x). Each is authenticated by the
 * Turnkey session JWT a sign-in opened (Authorization: Bearer): the account
 * (GET /v2/me), its deploy, a sign-up from a proven email code, adding a
 * passkey, and the new-sign-in notice. Passkey sign-in is Turnkey's own way:
 * STAMP_LOGIN with the passkey against DIMO's parent organization, which
 * Turnkey answers for the passkey's sub-organization; no accounts call.
 *
 * The DID-era v2 sends (accountsV2.ts) are separate and need dauth; nothing
 * here does. Part of the wallet chunk, reached through signInSteps.
 */
import {
  AccountsError,
  addPasskeys,
  deployWallet,
  getMeWithSession,
  loginWithPasskeySession,
  type MeResponse,
  type MeSignInRequest,
  recordSignInWithSession,
  type SdkConfig,
  type SessionAccountView,
  signUpWithEmail,
  type StampedRequest,
  TurnkeyError,
} from '@dimo-network/transactions/accounts';
import { addBreadcrumb, captureException } from '@sentry/react';
import { generateP256KeyPair } from '@turnkey/crypto';

import type { PasskeyCreationResult } from '../../models/resultTypes';
import { normalizeEmail } from '../../utils/emailUtils';
import { reportOnce } from '../../utils/reportOnce';
import { fetchWithTimeout } from '../../utils/withTimeout';
import { DIMO_ACCOUNTS_BASE_URL } from '../accountsBaseUrl';
import {
  AccountNeedsSupportError,
  forgetProvenCode,
  loginWithProvenCode,
  NoAccountForEmailError,
  provenCode,
  V2CodeError,
} from './codeSignIn';
import { PasskeyPromptStamper, type PasskeyPromptOptions } from './passkeyPrompt';

export { conditionalMediationAvailable } from './passkeyPrompt';

/** The chain accounts deploys on (137 in production, 80002 elsewhere). */
export const ACCOUNT_CHAIN = 'POLYGON';

// How long each request may take before it is aborted.
const READ_TIMEOUT_MS = 15_000;
const WRITE_TIMEOUT_MS = 30_000;
const NOTICE_TIMEOUT_MS = 10_000;
// Sign-up waits for the account's deploy and its receipt (accounts allows 180 s).
const DEPLOY_TIMEOUT_MS = 180_000;
// A deploy already running (a 409 with Retry-After): wait Retry-After (at most
// 10 s), read the account again, and give up after this many waits.
const DEPLOY_WAITS = 3;
const DEPLOY_WAIT_MAX_S = 10;

/** A key pair this page holds (hex, publicKey compressed). */
export type KeyPair = { privateKey: string; publicKey: string };

/** A Turnkey session: its key, which only this page holds, and its JWT. */
export type KeySession = { key: KeyPair; session: string };

/** A new account and its first session (the proof's key). */
export type SignedUp = KeySession & { account: SessionAccountView };

/** The account isn't deployed and couldn't be. `reason` is the failure's name only. */
export class AccountNotDeployedError extends Error {
  constructor(readonly reason: string) {
    super('The account isn’t ready yet');
    this.name = 'AccountNotDeployedError';
  }
}

/** The proven code is no good any more (or was never kept): ask for a new one. */
export class SignUpCodeRejectedError extends Error {
  constructor() {
    super('The code is no longer good for a sign-up');
    this.name = 'SignUpCodeRejectedError';
  }
}

/**
 * The email has an account that neither sign-up nor any of its codes can
 * reach (409 at sign-up, then 404 at /login/email twice, or /login/email's
 * final 409): only support can help, so the sign-up stops here.
 */
export class SignUpNeedsSupportError extends Error {
  constructor() {
    super('No code can reach the account this email has');
    this.name = 'SignUpNeedsSupportError';
  }
}

/** A passkey no DIMO account has: Turnkey or accounts doesn't know it. */
export class UnknownPasskeyError extends Error {
  constructor() {
    super('No account has this passkey');
    this.name = 'UnknownPasskeyError';
  }
}

/**
 * Passkey sign-in without DIMO's Turnkey parent organization ID
 * (REACT_APP_TURNKEY_PARENT_ORG_ID): a build's config error, not a passkey
 * that no account has. Already reported to Sentry when it is thrown.
 */
export class PasskeyNotConfiguredError extends Error {
  constructor() {
    super('Passkey sign-in is not configured: REACT_APP_TURNKEY_PARENT_ORG_ID is not set');
    this.name = 'PasskeyNotConfiguredError';
  }
}

let notConfiguredReported = false;

/**
 * Turnkey refused the passkey sign-in (STAMP_LOGIN) with a 4xx that isn't a
 * passkey it doesn't know (401 or 404): rate-limited (429), or a request it
 * won't take, such as a wrong parent organization ID or a clock far off, which
 * would fail every passkey sign-in alike. `status` is Turnkey's. Already
 * reported to Sentry, with the status only, when it is thrown.
 */
export class PasskeySignInRefusedError extends Error {
  constructor(readonly status: number) {
    super(`Turnkey refused the passkey sign-in (${status})`);
    this.name = 'PasskeySignInRefusedError';
  }
}

/** The passkey signed in another account than the one being signed in. */
export class PasskeyOtherAccountError extends Error {
  constructor() {
    super('The passkey is for another account');
    this.name = 'PasskeyOtherAccountError';
  }
}

/**
 * The SDK's settings for these calls, read on each call: accounts' origin
 * (the v1 setting ends in /api; the SDK adds /api/v2), DIMO's Turnkey parent
 * organization, and each request bounded by `timeoutMs`. dauth, the directory
 * and the chain aren't used here.
 */
const sdkConfig = (timeoutMs: number, extra: RequestInit = {}): SdkConfig => ({
  accountsUrl: new URL(DIMO_ACCOUNTS_BASE_URL).origin,
  dauthUrl: '',
  directoryUrl: '',
  rpcUrls: {},
  turnkeyParentOrgId: process.env.REACT_APP_TURNKEY_PARENT_ORG_ID ?? '',
  fetchImpl: (input, init) => fetchWithTimeout(input, { ...init, ...extra }, timeoutMs),
});

const errorName = (error: unknown) =>
  error instanceof Error ? error.name : typeof error;

const isStatus = (error: unknown, status: number): error is AccountsError =>
  error instanceof AccountsError && error.status === status;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * accounts' 409 with no Retry-After on a /v2/me route, which is final (one with
 * Retry-After is temporary): two accounts record the session's
 * sub-organization, or DIMO's key can no longer deploy the account. No retry
 * changes it; only support can.
 */
const isFinalConflict = (error: unknown): error is AccountsError =>
  isStatus(error, 409) && error.retryAfterSeconds === undefined;

/**
 * A final 409 as AccountNeedsSupportError, reported once per page load with
 * the route and the status only (accounts' message can quote the request);
 * any other error as it is.
 */
const needsSupportFor = (error: unknown, route: string): unknown => {
  if (!isFinalConflict(error)) return error;
  reportOnce(`Account needs support (${route})`, 409);
  return new AccountNeedsSupportError();
};

/**
 * GET /v2/me: the account the session is for. A final 409 is
 * AccountNeedsSupportError; anything else is as the SDK throws it.
 */
export const readAccount = async (session: string): Promise<MeResponse> => {
  try {
    return await getMeWithSession(sdkConfig(READ_TIMEOUT_MS), session);
  } catch (error) {
    throw needsSupportFor(error, 'GET /v2/me');
  }
};

/**
 * Makes sure the account is deployed before anything signs as it: nothing to
 * do when it has a smart account; otherwise POST /v2/me/deploy on Polygon.
 * A deploy already running (a 409 with Retry-After) is waited out and the
 * account read again; a deploy is asked for again while it hasn't finished, up
 * to DEPLOY_WAITS waits. A final 409 (no Retry-After), from the deploy or the
 * read, is AccountNeedsSupportError at once. Any other failure is
 * AccountNotDeployedError, named, with no cause.
 */
export const ensureDeployed = async (
  session: string,
  account: Pick<SessionAccountView, 'smartAccount'>,
): Promise<void> => {
  if (account.smartAccount) return;
  try {
    for (let waits = 0; ; waits += 1) {
      try {
        const deployed = await deployWallet(
          sdkConfig(DEPLOY_TIMEOUT_MS),
          session,
          ACCOUNT_CHAIN,
        );
        if (deployed.smartAccount) return;
        throw new Error('accounts answered without a smart account');
      } catch (error) {
        if (
          !isStatus(error, 409) ||
          error.retryAfterSeconds === undefined ||
          waits >= DEPLOY_WAITS
        ) {
          throw needsSupportFor(error, 'POST /v2/me/deploy');
        }
        await sleep(Math.min(error.retryAfterSeconds, DEPLOY_WAIT_MAX_S) * 1000);
        if ((await readAccount(session)).smartAccount) return;
      }
    }
  } catch (error) {
    if (error instanceof AccountNeedsSupportError) throw error;
    throw new AccountNotDeployedError(errorName(error));
  }
};

/** A passkey this device just made, as sign-up sends it. */
const signupPasskey = ([attestation, challenge]: PasskeyCreationResult) => ({
  challenge,
  attestation: {
    credentialId: attestation.credentialId,
    clientDataJson: attestation.clientDataJson,
    attestationObject: attestation.attestationObject,
    transports: attestation.transports,
  },
});

// Emails (any case) whose sign-up met a 409 that /login/email then answered
// 404 for: no account the code reaches.
const unreachedEmails = new Set<string>();
const emailKey = (email: string) => normalizeEmail(email).toLowerCase();

/**
 * Creates the account (POST /v2/accounts) from the code proven for the email
 * (codeSignIn keeps the proof, by codeId), with the passkey as a root
 * authenticator, deployed on Polygon. The proof's key is the first session's.
 * - 409 (the account exists): the same proof signs in instead
 *   (/v2/login/email). That works when an earlier try of this sign-up made
 *   the account but not its session: accounts then records the account on
 *   the code.
 * - A 409 the proof can't sign in to (/login/email answers 404): accounts ties
 *   a code to the account the email had when it was sent, so an account made
 *   since (another tab or app) isn't this code's. The proof is forgotten and
 *   it is SignUpCodeRejectedError: the next code, sent now that the account
 *   exists, signs in. The same again for the email is an account no code
 *   reaches (a row with no sub-organization, or an orphan one):
 *   SignUpNeedsSupportError, which is final.
 * - A 409 that /login/email answers with its final 409 (a Turnkey
 *   sub-organization accounts has no record of): the proof is forgotten and
 *   it is SignUpNeedsSupportError at once (AccountNeedsSupportError was
 *   reported).
 * - A 409 whose proof /login/email refuses (401): an earlier try made the
 *   account but not its session, and the proof no longer signs in. A retry
 *   would meet the same 409 and 401, so the proof is forgotten and it is
 *   SignUpCodeRejectedError: the next code signs in to the account. It says
 *   nothing about whether a code reaches the account, so it never leads to
 *   SignUpNeedsSupportError.
 * - 401, or no proof kept: SignUpCodeRejectedError, and the proof is gone.
 * - Anything else rejects with the SDK's error, the proof kept for a retry.
 * The proof is forgotten once accounts has the account.
 */
export const signUpWithProvenCode = async ({
  email,
  codeId,
  passkey,
}: {
  email: string;
  codeId: string;
  passkey: PasskeyCreationResult;
}): Promise<SignedUp> => {
  const proof = provenCode(codeId);
  if (!proof) throw new SignUpCodeRejectedError();
  try {
    const { account, session } = await signUpWithEmail(sdkConfig(DEPLOY_TIMEOUT_MS), {
      email,
      codeId,
      proof,
      passkey: signupPasskey(passkey),
      smartAccount: { chain: ACCOUNT_CHAIN },
    });
    if (!session) throw new Error('accounts answered without a session');
    forgetProvenCode(codeId);
    return { account, key: proof.sessionKey, session };
  } catch (error) {
    if (isStatus(error, 409)) {
      let session: string;
      try {
        ({ session } = await loginWithProvenCode(email, codeId, proof));
      } catch (loginError) {
        if (loginError instanceof AccountNeedsSupportError) {
          forgetProvenCode(codeId);
          throw new SignUpNeedsSupportError();
        }
        if (loginError instanceof V2CodeError && loginError.kind === 'invalid') {
          forgetProvenCode(codeId);
          throw new SignUpCodeRejectedError();
        }
        if (!(loginError instanceof NoAccountForEmailError)) throw loginError;
        forgetProvenCode(codeId);
        if (unreachedEmails.has(emailKey(email))) throw new SignUpNeedsSupportError();
        unreachedEmails.add(emailKey(email));
        throw new SignUpCodeRejectedError();
      }
      forgetProvenCode(codeId);
      return { account: await readAccount(session), key: proof.sessionKey, session };
    }
    if (isStatus(error, 401)) {
      forgetProvenCode(codeId);
      throw new SignUpCodeRejectedError();
    }
    throw error;
  }
};

/**
 * POST /v2/me/passkeys: has accounts forward the stamped CREATE_AUTHENTICATORS_V2
 * (a passkey added with the account's own session) and record it. Nothing is
 * removed, so no removal is sent.
 */
export const addPasskey = async (
  session: string,
  signed: StampedRequest,
): Promise<void> => {
  await addPasskeys(sdkConfig(WRITE_TIMEOUT_MS), session, {
    signedCreateAuthenticatorsRequest: signed,
  });
};

/**
 * POST /v2/me/sign-ins: tells accounts this browser signed in, so it can email
 * the account about a new one. Sent so that it survives the page closing.
 */
export const recordSignIn = (session: string, request: MeSignInRequest): Promise<void> =>
  recordSignInWithSession(
    sdkConfig(NOTICE_TIMEOUT_MS, { keepalive: true }),
    session,
    request,
  );

/**
 * Passkey sign-in: a new key pair, and STAMP_LOGIN with the passkey against the
 * parent organization, which makes the key an expiring (30-minute) API key of
 * the passkey's user. The prompt opens before this returns; `picked` settles
 * when it does (the prompt's DOMException when it is closed), `session` once
 * Turnkey has answered. A passkey Turnkey doesn't know (a 401 or 404) is
 * UnknownPasskeyError; any other 4xx, a 429 included, is
 * PasskeySignInRefusedError, reported once per page load; anything else is as
 * the SDK throws it. Without the parent organization's ID it throws
 * PasskeyNotConfiguredError, before the prompt.
 */
export const startPasskeySession = (
  options: PasskeyPromptOptions = {},
): { picked: Promise<void>; session: Promise<KeySession> } => {
  // Before the prompt: with no parent organization STAMP_LOGIN would go out
  // with an empty organization ID after the person had picked a passkey, and
  // Turnkey's 4xx would read as an unknown passkey.
  if (!process.env.REACT_APP_TURNKEY_PARENT_ORG_ID) {
    const error = new PasskeyNotConfiguredError();
    // Once per page load, here, so callers needn't (and don't) report it again.
    if (!notConfiguredReported) {
      notConfiguredReported = true;
      captureException(error);
    }
    throw error;
  }
  const { privateKey, publicKey } = generateP256KeyPair();
  const prompt = new PasskeyPromptStamper(options);
  let stamped!: Promise<unknown>;
  const stamper = {
    stamp: (payload: string) => {
      const stamp = prompt.stamp(payload);
      stamped = stamp;
      return stamp;
    },
  };
  const session = loginWithPasskeySession(
    sdkConfig(WRITE_TIMEOUT_MS),
    stamper,
    publicKey,
  ).then(
    ({ session: jwt }) => ({ key: { privateKey, publicKey }, session: jwt }),
    (error: unknown) => {
      if (error instanceof TurnkeyError && error.status && error.status < 500) {
        if (error.status === 401 || error.status === 404) throw new UnknownPasskeyError();
        // Fixed text: Turnkey's message can quote the request.
        reportOnce(
          error.status === 429
            ? 'Turnkey rate-limited a passkey sign-in'
            : 'Turnkey refused a passkey sign-in',
          error.status,
        );
        throw new PasskeySignInRefusedError(error.status);
      }
      throw error;
    },
  );
  const picked = (stamped ?? session).then(() => undefined);
  // Whoever waits on one only still sees the other's failure when it waits.
  picked.catch(() => {});
  session.catch(() => {});
  return { picked, session };
};

/**
 * The account a passkey session signed in (GET /v2/me), read right after its
 * STAMP_LOGIN. One that isn't `expected` (its sub-organization, or its email
 * in any case) is PasskeyOtherAccountError. accounts answers a session it has
 * no account for with 401 (/me never answers 404): for a session Turnkey has
 * just opened, that is a passkey no DIMO account has, so UnknownPasskeyError.
 * It is reported once per page load (fixed text, the status), since accounts
 * refusing every parent-org session would fail every passkey sign-in; each
 * one also leaves a breadcrumb.
 */
export const passkeyAccount = async (
  session: string,
  expected: { subOrganizationId?: string; email?: string } = {},
): Promise<MeResponse> => {
  let account: MeResponse;
  try {
    account = await readAccount(session);
  } catch (error) {
    if (isStatus(error, 401)) {
      addBreadcrumb({
        category: 'auth',
        level: 'warning',
        message: 'accounts refused a new passkey session',
        data: { status: 401 },
      });
      reportOnce('accounts refused a new passkey session', 401);
      throw new UnknownPasskeyError();
    }
    throw error;
  }
  const sameEmail = (a: string, b: string) =>
    normalizeEmail(a).toLowerCase() === normalizeEmail(b).toLowerCase();
  if (
    (expected.subOrganizationId &&
      expected.subOrganizationId !== account.subOrganizationId) ||
    (expected.email && !sameEmail(expected.email, account.email))
  ) {
    throw new PasskeyOtherAccountError();
  }
  return account;
};
