/**
 * codeSignIn.ts
 *
 * Sign-in with a code, through accounts v2 (Turnkey retires the v1 code flow,
 * /auth/otp, on 2027-01-16). The code can go by email, or by text message to
 * the phone on the account (channel 'sms'). There is no lookup first: a
 * proven code for an email with no account is NoAccountForEmailError, and its
 * proof is kept here (provenCode) for the sign-up that follows. A code is
 * verified once: a login that opened no session (an outage) is tried again
 * with the same proof.
 *
 * Turnkey's current code flow, with this page holding the key: it seals the
 * code to Turnkey's enclave with the sign-in key's public key
 * (/v2/email-codes/verify trades that for a verification token bound to the
 * key), signs the login with that key, and /v2/login/email opens the session
 * (OTP_LOGIN_V2), whose API key is that same key. accounts relays every step
 * but never holds the code or the key. Plain fetch: loaded with the code
 * screen, never on the first screen; the Turnkey crypto comes with the
 * sign-in steps.
 */
import { jwtDecode } from 'jwt-decode';

import { DIMO_ACCOUNTS_BASE_URL } from '../accountsBaseUrl';
import type { UserObject } from '../../models/user';
import { reportOnce } from '../../utils/reportOnce';
import type { SignInSteps } from '../walletLoader';
import { getDeviceKey } from '../signInNotice';
import type { TurnkeySessionData } from '../turnkeyService';
import type { TStamper } from '../../utils/authUtils';

export type CodeChannel = 'email' | 'sms';

/**
 * Why a v2 code request or sign-in failed: `invalid` (a wrong, used or expired
 * code: 401), `locked` (too many codes or tries: 429, with Retry-After), or
 * `unavailable` (anything else). `status` is accounts' HTTP status when it
 * answered.
 */
export class V2CodeError extends Error {
  constructor(
    readonly kind: 'invalid' | 'locked' | 'unavailable',
    message: string,
    readonly retryAfterSeconds?: number,
    readonly status?: number,
  ) {
    super(message);
    this.name = 'V2CodeError';
  }
}

/**
 * accounts proved the code, but has no account for the email (404 not_found);
 * the code isn't spent. The proof this page sent is kept by codeId
 * (provenCode) for the sign-up. The error itself carries nothing of it: no
 * key, token or signature, and no cause, so it is safe to log or report.
 */
export class NoAccountForEmailError extends Error {
  constructor() {
    super('accounts has no account for this email');
    this.name = 'NoAccountForEmailError';
  }
}

/**
 * accounts can't sign the email in, and no code ever will: the email has a
 * Turnkey sub-organization but no accounts record (/login/email's 409 with no
 * Retry-After, which is final). Only DIMO support can help. The code wasn't
 * wrong. Reported to Sentry, with the status only, where it is thrown.
 */
export class AccountNeedsSupportError extends Error {
  constructor() {
    super('This email’s account needs DIMO support to sign in');
    this.name = 'AccountNeedsSupportError';
  }
}

export type V2CodeLogin = {
  subOrganizationId: string;
  walletAddress: `0x${string}`;
  did: string | null;
  /** Turnkey's session token (OTP_LOGIN_V2); the session's key is the sign-in key. */
  session: string;
  emailVerified: boolean;
  /** Whether the account has a passkey; absent from an accounts before these fields. */
  hasPasskey?: boolean;
  /** The account's recorded passkeys (base64url credential IDs); absent likewise. */
  credentialIds?: string[];
};

const withoutPasskeys = ({
  credentialIds,
  ...user
}: Pick<UserObject, 'email' | 'hasPhone' | 'credentialIds'>) => user;

/**
 * The account's passkeys as accounts v2 answered them: both fields, well
 * formed, or none, so the passkey offer stays off (shouldOfferPasskey needs
 * the list) when it can't tell which passkeys the account has.
 */
const passkeysOf = ({
  hasPasskey,
  credentialIds,
}: V2CodeLogin): Pick<UserObject, 'hasPasskey' | 'credentialIds'> =>
  typeof hasPasskey === 'boolean' &&
  Array.isArray(credentialIds) &&
  credentialIds.every((id) => typeof id === 'string')
    ? { hasPasskey, credentialIds }
    : { hasPasskey: false };

const post = async (path: string, body: unknown): Promise<Response> =>
  fetch(`${DIMO_ACCOUNTS_BASE_URL}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

const failure = async (
  res: Response,
  { noAccount = false }: { noAccount?: boolean } = {},
): Promise<V2CodeError | NoAccountForEmailError> => {
  const data = await res.json().catch(() => null);
  if (noAccount && res.status === 404 && data?.error?.code === 'not_found') {
    return new NoAccountForEmailError();
  }
  const text: string = data?.error?.message ?? `accounts answered ${res.status}`;
  if (res.status === 401) return new V2CodeError('invalid', text, undefined, 401);
  if (res.status === 429) {
    const retry = Number(res.headers.get('Retry-After'));
    return new V2CodeError('locked', text, retry > 0 ? retry : undefined, 429);
  }
  return new V2CodeError('unavailable', text, undefined, res.status);
};

/**
 * Sends a code to the account by email or text. The same answer whether or not
 * it went out, with the target (Turnkey's, INIT_OTP_V3's) the code is sealed to.
 */
export const requestV2Code = async (
  email: string,
  channel: CodeChannel,
): Promise<{ codeId: string; encryptionTarget: string }> => {
  const res = await post('/v2/email-codes', { email, channel });
  if (!res.ok) throw await failure(res);
  const { codeId, encryptionTarget } = await res.json();
  return { codeId, encryptionTarget };
};

/** Trades the sealed code for Turnkey's verification token, bound to the sealing key. */
export const verifyV2Code = async (args: {
  email: string;
  codeId: string;
  encryptedOtpBundle: string;
}): Promise<{ verificationToken: string }> => {
  const res = await post('/v2/email-codes/verify', args);
  if (!res.ok) throw await failure(res);
  const { verificationToken } = await res.json();
  return { verificationToken };
};

/**
 * The message the login's client signature signs: exactly @turnkey/core's
 * getClientSignatureMessageForLogin({ verificationToken, sessionPublicKey })
 * .message (2.12.0), with the token's payload read as base64url.
 */
export const loginSignatureMessage = (
  verificationToken: string,
  sessionPublicKey: string,
): string => {
  const { id } = jwtDecode<{ id?: unknown }>(verificationToken);
  if (typeof id !== 'string' || !id) throw new Error('The token has no id');
  return JSON.stringify({
    login: { publicKey: sessionPublicKey },
    tokenId: id,
    type: 'USAGE_TYPE_LOGIN',
  });
};

/** The verification token's key, which the client signature names. */
const tokenPublicKey = (verificationToken: string): string => {
  const { public_key: publicKey } = jwtDecode<{ public_key?: unknown }>(
    verificationToken,
  );
  if (typeof publicKey !== 'string' || !publicKey) {
    throw new Error('The token has no public key');
  }
  return publicKey;
};

export type ClientSignature = {
  publicKey: string;
  scheme: 'CLIENT_SIGNATURE_SCHEME_API_P256';
  message: string;
  signature: string;
};

/**
 * Opens the session (OTP_LOGIN_V2) on the token: sessionPublicKey becomes the
 * session's API key, and clientSignature proves this page holds the token's key.
 * NoAccountForEmailError when the email has no account; AccountNeedsSupportError
 * when only support can sign it in. `deviceKey` goes with a texted code's login:
 * accounts emails the account about that one itself, unless it knows this browser.
 */
export const loginWithV2Code = async (args: {
  email: string;
  codeId: string;
  verificationToken: string;
  sessionPublicKey: string;
  clientSignature: ClientSignature;
  deviceKey?: string;
}): Promise<V2CodeLogin> => {
  const res = await post('/v2/login/email', args);
  // accounts' 409s: final with no Retry-After, temporary with one.
  if (res.status === 409 && !res.headers.get('Retry-After')) {
    reportOnce('Code sign-in needs support', 409);
    throw new AccountNeedsSupportError();
  }
  if (!res.ok) throw await failure(res, { noAccount: true });
  return res.json();
};

/**
 * A proven code: what the login sent, which is what sign-up sends (the
 * transactions SDK's EmailCodeProof): the verification token, the key it is
 * bound to (the session's key, or the new account's first) and the login's
 * client signature.
 */
export type ProvenCode = {
  verificationToken: string;
  sessionKey: { privateKey: string; publicKey: string };
  clientSignature: ClientSignature;
};

// The latest proven code only, by codeId, with the email it was proven for, in
// this module's memory: never in storage, a URL, a message to the app or a
// report. Kept while accounts can still take it: for the sign-up of an email
// with no account, or for another try at /login/email after one that opened
// no session.
const provenCodes = new Map<string, { email: string; proof: ProvenCode }>();

const sameEmail = (a: string, b: string) =>
  a.trim().toLowerCase() === b.trim().toLowerCase();

/** The proof kept for `codeId`, or null. */
export const provenCode = (codeId: string): ProvenCode | null =>
  provenCodes.get(codeId)?.proof ?? null;

export const forgetProvenCode = (codeId: string): void => {
  provenCodes.delete(codeId);
};

const keepProvenCode = (codeId: string, email: string, proof: ProvenCode): void => {
  provenCodes.clear();
  provenCodes.set(codeId, { email, proof });
};

/**
 * Whether a failed /login/email leaves the proof good for another try. accounts
 * gives the code back whenever no session opened, so only its refusals end it:
 * a 401 (a wrong, used or expired proof), the final 409 (only support can sign
 * the email in), and any other 4xx but the temporary 409 and the 429. A 404
 * not_found keeps it for the sign-up. An outage (5xx), a 429, a 409 with
 * Retry-After or a request that never got an answer keep it.
 */
const proofStillGood = (error: unknown): boolean => {
  if (error instanceof NoAccountForEmailError) return true;
  if (error instanceof AccountNeedsSupportError) return false;
  if (!(error instanceof V2CodeError)) return true;
  if (error.kind === 'invalid') return false;
  const { status } = error;
  return status === undefined || status >= 500 || status === 409 || status === 429;
};

/**
 * Opens the session on a kept proof: once sign-up says the account exists,
 * the same proof signs in when an earlier try of this sign-up made it. An
 * account made another way since the code was sent (another tab or app) isn't
 * this code's: NoAccountForEmailError, and a new code signs in.
 */
export const loginWithProvenCode = (
  email: string,
  codeId: string,
  { verificationToken, sessionKey, clientSignature }: ProvenCode,
): Promise<V2CodeLogin> =>
  loginWithV2Code({
    email,
    codeId,
    verificationToken,
    sessionPublicKey: sessionKey.publicKey,
    clientSignature,
  });

/** A session a code opened: its account, and the stamper over the session's key. */
export type CodeSession = {
  account: UserObject;
  stamper: TStamper;
  session: Extract<TurnkeySessionData, { sessionType: 'otp_session' }>;
};

/**
 * What a code's login opened, emailed or texted: the account as the login
 * keeps it (`user` with accounts' answer over it), and the session, whose key
 * is the one the code was sealed with.
 */
export const openedSession = (
  user: Pick<UserObject, 'email' | 'hasPhone' | 'credentialIds'>,
  login: V2CodeLogin,
  key: ProvenCode['sessionKey'],
  steps: SignInSteps,
): CodeSession => {
  if (typeof login.session !== 'string' || !login.session) {
    throw new V2CodeError('unavailable', 'accounts answered without a session');
  }
  return {
    account: {
      // Passkeys known before this answer were another lookup's, never this account's.
      ...withoutPasskeys(user),
      subOrganizationId: login.subOrganizationId,
      walletAddress: login.walletAddress,
      emailVerified: login.emailVerified,
      ...passkeysOf(login),
      smartContractAddress: null,
    },
    stamper: steps.getKeyPairStamper(key),
    // Field by field: this is what the browser stores.
    session: {
      sessionType: 'otp_session',
      privateKey: key.privateKey,
      publicKey: key.publicKey,
      session: login.session,
    },
  };
};

/**
 * The code as typed, with the codeId it was sent under and the target to seal
 * it to. `texted`: it went to the account's phone, not its email.
 */
export type V2Code = {
  otpId: string;
  otpCode: string;
  encryptionTarget?: string;
  texted?: boolean;
};

/**
 * Proves the code: a key for this page (`key`, or a new one), the code sealed
 * with it, accounts' verification token for it (bound to the key), and the
 * login signed with it.
 */
const proveCode = async (
  email: string,
  { otpId: codeId, otpCode: code, encryptionTarget }: V2Code,
  steps: SignInSteps,
  key?: ProvenCode['sessionKey'],
): Promise<ProvenCode> => {
  if (!encryptionTarget) {
    throw new V2CodeError('unavailable', 'The code has no target to seal it to');
  }
  const { privateKey, publicKey } = key ?? steps.generateP256KeyPair();
  const sessionKey = { privateKey, publicKey };
  // Fixed text from here on: what Turnkey's crypto throws can quote its input.
  const encryptedOtpBundle = await steps
    .sealOtpCode(code, encryptionTarget, publicKey)
    .catch(() => {
      throw new V2CodeError('unavailable', 'The code could not be sealed');
    });
  const { verificationToken } = await verifyV2Code({ email, codeId, encryptedOtpBundle });
  try {
    const message = loginSignatureMessage(verificationToken, publicKey);
    return {
      verificationToken,
      sessionKey,
      clientSignature: {
        publicKey: tokenPublicKey(verificationToken),
        scheme: 'CLIENT_SIGNATURE_SCHEME_API_P256',
        message,
        signature: await steps.signRaw(sessionKey, message),
      },
    };
  } catch {
    throw new V2CodeError('unavailable', 'The sign-in could not be signed');
  }
};

/**
 * The session from a code: a key for this page, which the code is sealed with
 * and which becomes the session's own key (`key`, the one a phone number was
 * just proven with, or else a new one); accounts v2's answer
 * (sub-org, wallet, session token); the account as the login keeps it; and
 * the stamper over the key. A code is verified once: when /login/email opens
 * no session but accounts can still take the proof (an outage, say), the
 * proof is kept (provenCode), and the next call for the same code and email
 * sends only /login/email again, with it. For an email with no account it
 * throws NoAccountForEmailError and keeps the proof for the sign-up.
 */
export const v2CodeSession = async (
  user: UserObject,
  code: V2Code,
  steps: SignInSteps,
  key?: ProvenCode['sessionKey'],
): Promise<CodeSession> => {
  const { email } = user;
  if (!email) throw new Error('User has not been initialized yet');
  const codeId = code.otpId;
  const kept = provenCodes.get(codeId);
  const proof =
    kept && sameEmail(kept.email, email)
      ? kept.proof
      : await proveCode(email, code, steps, key);
  const { verificationToken, sessionKey, clientSignature } = proof;
  let login: V2CodeLogin;
  try {
    login = await loginWithV2Code({
      email,
      codeId,
      verificationToken,
      sessionPublicKey: sessionKey.publicKey,
      clientSignature,
      ...(code.texted && { deviceKey: getDeviceKey() ?? undefined }),
    });
  } catch (error) {
    if (proofStillGood(error)) keepProvenCode(codeId, email, proof);
    else forgetProvenCode(codeId);
    throw error;
  }
  // The session opened: accounts has used the proof.
  forgetProvenCode(codeId);
  return openedSession(user, login, sessionKey, steps);
};
