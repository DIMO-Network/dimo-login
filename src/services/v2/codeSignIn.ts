/**
 * codeSignIn.ts
 *
 * Sign-in with a code, for every account: one that moved to v2 (it has a DID)
 * and one that hasn't. Turnkey retires the v1 code flow (/auth/otp) on
 * 2027-01-16, so every code goes through accounts v2. The code can go by
 * email, or by text message to the phone on the account (channel 'sms').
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
import type { SignInSteps } from '../walletLoader';
import type { TurnkeySessionData } from '../turnkeyService';
import type { TStamper } from '../../utils/authUtils';

export type CodeChannel = 'email' | 'sms';

/**
 * Why a v2 code request or sign-in failed: `invalid` (a wrong, used or expired
 * code: 401), `locked` (too many codes or tries: 429, with Retry-After), or
 * `unavailable` (anything else).
 */
export class V2CodeError extends Error {
  constructor(
    readonly kind: 'invalid' | 'locked' | 'unavailable',
    message: string,
    readonly retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = 'V2CodeError';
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

const withoutPasskeys = ({ credentialIds, ...user }: UserObject) => user;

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

const failure = async (res: Response): Promise<V2CodeError> => {
  const data = await res.json().catch(() => null);
  const text: string = data?.error?.message ?? `accounts answered ${res.status}`;
  if (res.status === 401) return new V2CodeError('invalid', text);
  if (res.status === 429) {
    const retry = Number(res.headers.get('Retry-After'));
    return new V2CodeError('locked', text, retry > 0 ? retry : undefined);
  }
  return new V2CodeError('unavailable', text);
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
 */
export const loginWithV2Code = async (args: {
  email: string;
  codeId: string;
  verificationToken: string;
  sessionPublicKey: string;
  clientSignature: ClientSignature;
}): Promise<V2CodeLogin> => {
  const res = await post('/v2/login/email', args);
  if (!res.ok) throw await failure(res);
  return res.json();
};

/** The code as typed, with the codeId it was sent under and the target to seal it to. */
export type V2Code = { otpId: string; otpCode: string; encryptionTarget?: string };

/**
 * The session for an account that moved to v2, from the code sent to it: a new
 * key for this page, which the code is sealed with and which becomes the
 * session's own key; accounts v2's answer (sub-org, wallet, session token);
 * the account as the login keeps it; and the stamper over the key. The caller
 * then authenticates and completes the sign-in as for a v1 code.
 */
export const v2CodeSession = async (
  user: UserObject,
  { otpId: codeId, otpCode: code, encryptionTarget }: V2Code,
  steps: SignInSteps,
): Promise<{
  account: UserObject;
  stamper: TStamper;
  session: Extract<TurnkeySessionData, { sessionType: 'otp_session' }>;
}> => {
  if (!user.email) throw new Error('User has not been initialized yet');
  if (!encryptionTarget) {
    throw new V2CodeError('unavailable', 'The code has no target to seal it to');
  }
  const { privateKey, publicKey } = steps.generateP256KeyPair();
  const key = { privateKey, publicKey };
  // Fixed text from here on: what Turnkey's crypto throws can quote its input.
  const encryptedOtpBundle = await steps
    .sealOtpCode(code, encryptionTarget, publicKey)
    .catch(() => {
      throw new V2CodeError('unavailable', 'The code could not be sealed');
    });
  const { verificationToken } = await verifyV2Code({
    email: user.email,
    codeId,
    encryptedOtpBundle,
  });
  let clientSignature: ClientSignature;
  try {
    const message = loginSignatureMessage(verificationToken, publicKey);
    clientSignature = {
      publicKey: tokenPublicKey(verificationToken),
      scheme: 'CLIENT_SIGNATURE_SCHEME_API_P256',
      message,
      signature: await steps.signRaw(key, message),
    };
  } catch {
    throw new V2CodeError('unavailable', 'The sign-in could not be signed');
  }
  const login = await loginWithV2Code({
    email: user.email,
    codeId,
    verificationToken,
    sessionPublicKey: publicKey,
    clientSignature,
  });
  if (typeof login.session !== 'string' || !login.session) {
    throw new V2CodeError('unavailable', 'accounts answered without a session');
  }
  const session = {
    sessionType: 'otp_session' as const,
    privateKey,
    publicKey,
    session: login.session,
  };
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
    session,
  };
};
