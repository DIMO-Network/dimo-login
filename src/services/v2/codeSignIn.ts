/**
 * codeSignIn.ts
 *
 * Sign-in with a code for an account that moved to v2 (it has a DID): v1
 * hides it (its lookup is a 404, and its registration or code answers
 * ACCOUNT_HAS_DID), so its code goes through accounts v2. The code can go by
 * email, or by text message to the phone on the account (channel 'sms'); either
 * way /v2/login/email trades it for the same Turnkey session bundle a v1 code
 * gives. Plain fetch: loaded with the code screen, never on the first screen.
 */
import { DIMO_ACCOUNTS_BASE_URL } from '../accountsBaseUrl';
import type { UserObject } from '../../models/user';
import type { SignInSteps } from '../walletLoader';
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
  credentialBundle: string;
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

/** Sends a code to the account by email or text. The same answer whether or not it went out. */
export const requestV2Code = async (
  email: string,
  channel: CodeChannel,
): Promise<{ codeId: string }> => {
  const res = await post('/v2/email-codes', { email, channel });
  if (!res.ok) throw await failure(res);
  const { codeId } = await res.json();
  return { codeId };
};

/** Trades the code for the account's Turnkey session bundle, encrypted to sessionPublicKey. */
export const loginWithV2Code = async (args: {
  email: string;
  codeId: string;
  code: string;
  sessionPublicKey: string;
}): Promise<V2CodeLogin> => {
  const res = await post('/v2/login/email', args);
  if (!res.ok) throw await failure(res);
  return res.json();
};

/**
 * The session for an account that moved to v2, from the code sent to it: a new
 * key for this page, accounts v2's answer (sub-org, wallet, bundle), the
 * account as the login keeps it, and the stamper for the session. The caller
 * then authenticates and completes the sign-in as for a v1 code.
 */
export const v2CodeSession = async (
  user: UserObject,
  { otpId: codeId, otpCode: code }: { otpId: string; otpCode: string },
  steps: SignInSteps,
): Promise<{
  account: UserObject;
  stamper: TStamper;
  session: { embeddedKey: string; credentialBundle: string; sessionType: 'api_key' };
}> => {
  if (!user.email) throw new Error('User has not been initialized yet');
  const keyPair = steps.generateP256KeyPair();
  const login = await loginWithV2Code({
    email: user.email,
    codeId,
    code,
    sessionPublicKey: keyPair.publicKeyUncompressed,
  });
  const session = {
    embeddedKey: keyPair.privateKey,
    credentialBundle: login.credentialBundle,
    sessionType: 'api_key' as const,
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
    stamper: steps.getApiKeyStamper({
      credentialBundle: login.credentialBundle,
      embeddedKey: keyPair.privateKey,
    }),
    session,
  };
};
