/**
 * phone.ts
 *
 * Adding a phone number for text-message sign-in codes (REACT_APP_SMS_SIGN_IN).
 * accounts v2 texts a code to the number (INIT_OTP_V3); this device seals the
 * code to Turnkey's enclave, and accounts trades the sealed code for Turnkey's
 * verificationToken (VERIFY_OTP_V2; /api/v2/me/phone/code, /verify, with the
 * dauth session), so accounts never holds the code. The person then saves the
 * number on their own Turnkey user with their own session, since DIMO isn't
 * root of a v2 account. Only a number whose code was entered is ever saved. A
 * number or a code never reaches Sentry. Loaded with the phone screen only.
 */
import { authedFetch } from '@dimo-network/transactions/accounts';
import { captureException } from '@sentry/react';
import { generateP256KeyPair } from '@turnkey/crypto';
import { createActivityPoller, TurnkeyClient } from '@turnkey/http';

import { getSessionStamper } from '../sessionStamper';
import { getKernelSigner, sealOtpCode } from '../turnkeyService';
import { ensureV2Session, v2Config, type V2User } from './accountsV2';

/** The sign-in budget the car screens use: a v1 account's first visit claims its DID. */
const SIGN_IN_BUDGET_MS = 45_000;
const REQUEST_TIMEOUT_MS = 30_000;

/**
 * Why adding the number failed: a number accounts won't text (invalid_number),
 * a wrong or expired code (invalid_code), too many tries (rate_limited), no
 * v2 session or an outage (unavailable), or Turnkey refusing to save it (not_saved).
 */
export class PhoneError extends Error {
  constructor(
    readonly kind:
      'invalid_number' | 'invalid_code' | 'rate_limited' | 'unavailable' | 'not_saved',
    message: string,
  ) {
    super(message);
    this.name = 'PhoneError';
  }
}

const post = async <T>(
  user: V2User,
  step: 'code' | 'verify',
  body: unknown,
): Promise<T> => {
  const ready = await ensureV2Session(user, {
    signInBudgetMs: SIGN_IN_BUDGET_MS,
    requestTimeoutMs: REQUEST_TIMEOUT_MS,
  });
  if (ready.kind !== 'ready') throw new PhoneError('unavailable', ready.reason);
  const cfg = v2Config();
  const res = await authedFetch(cfg, ready.session)(
    `${cfg.accountsUrl}/api/v2/me/phone/${step}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    },
  );
  if (res.ok) return res.json();
  const text = `accounts answered ${res.status}`;
  if (res.status === 429) throw new PhoneError('rate_limited', text);
  if (res.status === 401 && step === 'verify') throw new PhoneError('invalid_code', text);
  if (res.status === 400) {
    throw new PhoneError(step === 'code' ? 'invalid_number' : 'invalid_code', text);
  }
  throw new PhoneError('unavailable', text);
};

/** Texts a code to `phone` (E.164); the code is sealed to `encryptionTarget`. */
export const sendPhoneCode = (user: V2User, phone: string) =>
  post<{ otpId: string; encryptionTarget: string }>(user, 'code', { phone });

/**
 * Which key the phone code is sealed with, so which key Turnkey binds the
 * verificationToken to (spec Risk 1, open until the live check on dev):
 * - 'fresh', the spec's: a new key pair for this code alone, its private half
 *   never kept;
 * - 'session': the key savePhone stamps with (the session stamper's), should
 *   UPDATE_USER_PHONE_NUMBER turn out to want the token's key to be the
 *   stamper's. A passkey sign-in's session (ACCOUNTS_V2_SENDS) is an API key
 *   too, so it serves either way.
 * Switching is this one constant.
 */
export type PhoneSealKey = 'fresh' | 'session';
export const PHONE_SEAL_KEY: PhoneSealKey = 'fresh';

/** The public key (compressed hex) to seal the phone code with. */
const sealingKey = (sealWith: PhoneSealKey): string => {
  if (sealWith === 'fresh') return generateP256KeyPair().publicKey;
  const stamper = getSessionStamper();
  if (!stamper) throw new PhoneError('unavailable', 'no Turnkey session');
  return stamper.apiPublicKey;
};

/**
 * The verificationToken for the code texted to the number: the code is sealed
 * here, to the target sendPhoneCode gave, and only the sealed bundle is sent.
 */
export const verifyPhoneCode = async (
  user: V2User,
  otpId: string,
  code: string,
  encryptionTarget: string,
  { sealWith = PHONE_SEAL_KEY }: { sealWith?: PhoneSealKey } = {},
) => {
  const publicKey = sealingKey(sealWith);
  // Fixed text: what Turnkey's crypto throws can quote its input.
  const encryptedOtpBundle = await sealOtpCode(code, encryptionTarget, publicKey).catch(
    () => {
      throw new PhoneError('unavailable', 'the code could not be sealed');
    },
  );
  return post<{ verificationToken: string }>(user, 'verify', {
    otpId,
    encryptedOtpBundle,
  });
};

const turnkey = (): TurnkeyClient => {
  const stamper = getSessionStamper();
  if (!stamper) throw new PhoneError('unavailable', 'no Turnkey session');
  return new TurnkeyClient(
    { baseUrl: getKernelSigner().config.turnkeyApiBaseUrl },
    stamper,
  );
};

const ownUserId = async (client: TurnkeyClient, organizationId: string) =>
  (await client.getWhoami({ organizationId })).userId;

/** Saves the verified number on the person's own Turnkey user, with their session. */
export const savePhone = async (
  user: V2User,
  phone: string,
  verificationToken: string,
): Promise<void> => {
  try {
    const client = turnkey();
    const organizationId = user.subOrganizationId;
    const userId = await ownUserId(client, organizationId);
    const poll = createActivityPoller({
      client,
      requestFn: client.updateUserPhoneNumber,
    });
    const activity = await poll({
      type: 'ACTIVITY_TYPE_UPDATE_USER_PHONE_NUMBER',
      timestampMs: String(Date.now()),
      organizationId,
      parameters: { userId, userPhoneNumber: phone, verificationToken },
    });
    if (activity.status !== 'ACTIVITY_STATUS_COMPLETED') {
      throw new Error(`activity ${activity.status}`);
    }
  } catch (e) {
    // Fixed text: Turnkey's message can quote the number.
    captureException(new Error('Phone number could not be saved'));
    throw new PhoneError('not_saved', e instanceof PhoneError ? e.message : 'not saved');
  }
};

/** The number on the person's own Turnkey user, or null. */
export const accountPhone = async (user: V2User): Promise<string | null> => {
  const client = turnkey();
  const organizationId = user.subOrganizationId;
  const userId = await ownUserId(client, organizationId);
  const { user: own } = await client.getUser({ organizationId, userId });
  return own?.userPhoneNumber || null;
};
