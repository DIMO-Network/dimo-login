/**
 * passkeyLookup.ts
 *
 * "Sign in with a passkey" without typing an email: the browser signs a
 * challenge from the accounts API with any of this site's passkeys, and the
 * accounts API returns the account only once it has verified that signature
 * against the passkey it has on record. Native fetch and WebAuthn only,
 * nothing from `buffer`, Turnkey or the wallet stack; the email form loads it
 * when it shows (usePasskeyChallenge).
 */
import type { UserObject } from '../models/user';
import { base64UrlToBytes, bytesToBase64Url } from '../utils/base64url';
import { fetchWithTimeout } from '../utils/withTimeout';
import { DIMO_ACCOUNTS_BASE_URL } from './accountsBaseUrl';

// As long as the passkey sign-in screen waits for its prompt.
const PASSKEY_PROMPT_TIMEOUT_MS = 60_000;
// How long each request may take before it is aborted (an AbortError).
const CHALLENGE_TIMEOUT_MS = 10_000;
const LOOKUP_TIMEOUT_MS = 15_000;

/**
 * accounts refused the challenge as expired (a 400 "Challenge expired"): the
 * passkey was fine, the challenge was too old. Told apart by `name`, so code
 * that loads this module lazily can check it without importing it.
 */
export class ChallengeExpiredError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ChallengeExpiredError';
  }
}

/**
 * accounts offers no passkey sign-in: a 404 for the challenge (it has none of
 * the lookup's settings, or predates the lookup), or for a lookup when it says
 * it isn't configured. Not a fault: the email form carries on without passkeys,
 * saying and reporting nothing. Told apart by `name`, as ChallengeExpiredError is.
 */
export class PasskeySignInUnavailableError extends Error {
  constructor() {
    super('Passkey sign-in is not offered');
    this.name = 'PasskeySignInUnavailableError';
  }
}

/** A challenge to sign, good until expiresAt (ISO). */
export type PasskeyChallenge = { challenge: string; expiresAt: string };

/** A passkey's signature over a challenge, base64url throughout. */
export type PasskeyAssertion = {
  id: string;
  response: { clientDataJSON: string; authenticatorData: string; signature: string };
};

export const fetchPasskeyChallenge = async (): Promise<PasskeyChallenge> => {
  const response = await fetchWithTimeout(
    `${DIMO_ACCOUNTS_BASE_URL}/account/passkey-challenge`,
    { method: 'GET', cache: 'no-store' },
    CHALLENGE_TIMEOUT_MS,
  );
  if (response.status === 404) throw new PasskeySignInUnavailableError();
  if (!response.ok) throw new Error(`No passkey challenge (${response.status})`);
  return response.json();
};

/**
 * Asks for any of this site's passkeys (none named, so the browser offers
 * them all) to sign the challenge. Rejects with the prompt's DOMException
 * when it is closed or times out (NotAllowedError, AbortError).
 *
 * `conditional`: the email field's autofill list offers the passkeys instead
 * of a prompt (the field is marked `webauthn`), for as long as the field
 * shows, so there is no time limit; `signal` ends the wait (an AbortError).
 */
export const getPasskeyAssertion = async (
  challenge: string,
  { conditional = false, signal }: { conditional?: boolean; signal?: AbortSignal } = {},
): Promise<PasskeyAssertion> => {
  const credential = (await navigator.credentials.get({
    ...(conditional && { mediation: 'conditional' as const }),
    ...(signal && { signal }),
    publicKey: {
      rpId: process.env.REACT_APP_RPCID_URL,
      challenge: base64UrlToBytes(challenge),
      allowCredentials: [],
      userVerification: 'preferred',
      ...(!conditional && { timeout: PASSKEY_PROMPT_TIMEOUT_MS }),
    },
  })) as PublicKeyCredential | null;
  if (!credential) throw new Error('No passkey was used');
  const response = credential.response as AuthenticatorAssertionResponse;
  return {
    id: credential.id,
    response: {
      clientDataJSON: bytesToBase64Url(response.clientDataJSON),
      authenticatorData: bytesToBase64Url(response.authenticatorData),
      signature: bytesToBase64Url(response.signature),
    },
  };
};

/**
 * Whether this browser can offer passkeys in a field's autofill list
 * (WebAuthn conditional mediation). Never throws.
 */
export const conditionalMediationAvailable = async (): Promise<boolean> => {
  try {
    return (
      (await window.PublicKeyCredential?.isConditionalMediationAvailable?.()) === true
    );
  } catch {
    return false;
  }
};

/**
 * The account the assertion proves, or null when the accounts API doesn't
 * recognise the passkey (it answers every unknown or unverified one alike).
 * Throws PasskeySignInUnavailableError when accounts says it isn't configured.
 */
export const findAccountByPasskey = async (
  challenge: string,
  credential: PasskeyAssertion,
): Promise<UserObject | null> => {
  const response = await fetchWithTimeout(
    `${DIMO_ACCOUNTS_BASE_URL}/account/by-passkey`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ challenge, credential }),
    },
    LOOKUP_TIMEOUT_MS,
  );
  if (response.status === 404) {
    const data = await response.json().catch(() => ({}));
    if (data?.error === 'Passkey sign-in is not configured') {
      throw new PasskeySignInUnavailableError();
    }
    return null;
  }
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    if (response.status === 400 && data?.error === 'Challenge expired') {
      throw new ChallengeExpiredError(data.error);
    }
    throw new Error(
      typeof data?.error === 'string' ? data.error : 'Could not look up the passkey',
    );
  }
  const body = await response.json();
  // Only a verified account with its sub-organization can sign in next.
  const { email, subOrganizationId, hasPasskey, emailVerified } = body ?? {};
  if (
    typeof email !== 'string' ||
    !email ||
    typeof subOrganizationId !== 'string' ||
    !subOrganizationId ||
    emailVerified !== true
  ) {
    throw new Error('The passkey lookup answered without a usable account');
  }
  return {
    email,
    subOrganizationId,
    hasPasskey: hasPasskey === true,
    emailVerified,
    smartContractAddress: null,
    walletAddress: null,
  };
};
