/**
 * phoneCode.ts
 *
 * Codes texted to a US or Canada number, through accounts v2 and the
 * transactions SDK: ask for the code, prove it, and open the session of the
 * account that has the number, or keep the proof for the account of whoever is
 * signed in (accountPhone.ts). The code is sealed on this device, as an
 * emailed one is (codeSignIn.ts), and the session's key is this page's own.
 * Loaded with the phone's screens; the SDK itself loads with the first call, so
 * the screens don't wait for it.
 */
import type { PhoneCodeProof } from '@dimo-network/transactions/accounts';

import { reportOnce } from '../../utils/reportOnce';
import { stopIfLeft } from '../../utils/stopIfLeft';
import { getDeviceKey } from '../signInNotice';
import type { SignInSteps } from '../walletLoader';
import { openedSession, type CodeSession } from './codeSignIn';
import { sdkConfig } from './sdkConfig';

const sdk = () => import('@dimo-network/transactions/accounts');

const REQUEST_TIMEOUT_MS = 30_000;

/**
 * Why a code wasn't sent, or didn't sign in:
 * - `number`: not a whole US or Canada number; nothing was asked of accounts;
 * - `country`: accounts texts only US and Canada numbers;
 * - `refused`: the number can't get texts;
 * - `locked`: too many codes or tries, for `retryAfterSeconds`;
 * - `off`: texting is switched off or down;
 * - `code`: a wrong, used or expired code;
 * - `support`: the account can only be fixed by DIMO support;
 * - `unavailable`: anything else after the code was typed; it can be tried again.
 */
export type PhoneCodeFailure =
  | 'number'
  | 'country'
  | 'refused'
  | 'locked'
  | 'off'
  | 'code'
  | 'support'
  | 'unavailable';

/** Fixed text and no cause: never the number, the code or accounts' own words. */
export class PhoneCodeError extends Error {
  constructor(
    readonly kind: PhoneCodeFailure,
    readonly status?: number,
    readonly retryAfterSeconds?: number,
  ) {
    super(`Phone code: ${kind}`);
    this.name = 'PhoneCodeError';
  }
}

/**
 * The SDK's error as this module's. What may stop every number is reported,
 * with the status only; a lock, a wrong code and texting being off aren't news.
 */
const failed = (error: unknown, doing: 'send' | 'sign-in' | 'check'): PhoneCodeError => {
  if (error instanceof PhoneCodeError) return error;
  const { code, status, retryAfterSeconds } = (error ?? {}) as {
    code?: string;
    status?: number;
    retryAfterSeconds?: number;
  };
  const as = (kind: PhoneCodeFailure) =>
    new PhoneCodeError(kind, status, retryAfterSeconds);
  if (code === 'phone_unsupported') return as('country');
  if (code === 'phone_refused') return as('refused');
  if (code === 'phone_off') return as('off');
  if (status === 429) return as('locked');
  // Sending, a 401 is about the session it was asked with.
  if (doing !== 'send' && (status === 401 || code === 'phone_code_expired')) {
    return as('code');
  }
  // As for an email: final with no Retry-After, temporary with one.
  if (status === 409 && retryAfterSeconds === undefined) {
    reportOnce('Phone sign-in needs support', status);
    return as('support');
  }
  reportOnce(`Phone code ${doing} failed`, status);
  return as(doing === 'send' ? 'off' : 'unavailable');
};

/** +1, then an area code and an exchange that can exist. Which country is accounts' to say. */
const WHOLE_NUMBER = /^\+1[2-9]\d{2}[2-9]\d{6}$/;

/** A code on its way, and what signing in with it needs. */
export type SentPhoneCode = {
  /** E.164. */
  phone: string;
  codeId: string;
  /** Turnkey's target the code is sealed to. */
  encryptionTarget: string;
  sentAt: number;
};

/**
 * Texts a code to a number as typed or pasted. `session`: the Turnkey session of
 * whoever is signed in, whose own limit then counts too. Throws PhoneCodeError.
 */
export const sendPhoneCode = async (
  typed: string,
  session?: string,
): Promise<SentPhoneCode> => {
  try {
    const { requestPhoneCode, toUsPhone } = await sdk();
    // NFKC: a Japanese keyboard's full-width digits, as for the codes.
    const phone = toUsPhone(typed.normalize('NFKC'));
    const abroad = phone.startsWith('+') && !phone.startsWith('+1');
    if (!abroad && !WHOLE_NUMBER.test(phone)) throw new PhoneCodeError('number');
    const { codeId, encryptionTarget } = await requestPhoneCode(
      sdkConfig(REQUEST_TIMEOUT_MS),
      { phone, session },
    );
    return { phone, codeId, encryptionTarget, sentAt: Date.now() };
  } catch (error) {
    throw failed(error, 'send');
  }
};

export type PhoneCodeArgs = {
  phone: string;
  codeId: string;
  /** The code as typed. */
  code: string;
  encryptionTarget: string;
};

/**
 * Proves the number with its code, for the account of whoever is signed in:
 * nobody signs in with it. Its key is a new one, which Turnkey takes beside the
 * session's. Throws PhoneCodeError, or an AbortError once the person has gone on
 * (`left`).
 */
export const provePhone = async (
  args: PhoneCodeArgs,
  left?: AbortSignal,
): Promise<PhoneCodeProof> => {
  try {
    const { provePhoneCode } = await sdk();
    const cfg = sdkConfig(REQUEST_TIMEOUT_MS, { signal: left });
    const proof = await provePhoneCode(cfg, args);
    stopIfLeft(left);
    return proof;
  } catch (error) {
    stopIfLeft(left);
    throw failed(error, 'check');
  }
};

// The proof of a code whose sign-in opened no session but can be tried again.
// In memory only, as codeSignIn's is.
let kept: PhoneCodeProof | null = null;

/**
 * Whether accounts can't take the proof again. It gives the code back whenever
 * no session opened, so an outage, a lock or a temporary 409 leaves it good.
 */
const spent = ({ kind, status }: PhoneCodeError): boolean =>
  kind === 'support' ||
  (status !== undefined && status < 500 && status !== 409 && status !== 429);

/**
 * Signs in with the code: the session of the account that has the number, or
 * the proof alone when no account does, for the email step to go on from.
 * accounts emails the account about a device it doesn't know, by this browser's
 * key, so the sign-in needs no notice of its own. Throws PhoneCodeError; trying
 * the same code again after an outage sends the proof already made. Once the
 * person has left (`left`) it sends nothing more, keeps nothing, and throws an
 * AbortError.
 */
export const phoneCodeSession = async (
  args: PhoneCodeArgs,
  steps: SignInSteps,
  left?: AbortSignal,
): Promise<CodeSession | { proof: PhoneCodeProof }> => {
  let proof = kept?.codeId === args.codeId ? kept : null;
  kept = null;
  try {
    const { loginWithPhone, NoPhoneAccountError, provePhoneCode } = await sdk();
    const cfg = sdkConfig(REQUEST_TIMEOUT_MS, { signal: left });
    proof ??= await provePhoneCode(cfg, args);
    stopIfLeft(left);
    try {
      const login = await loginWithPhone(cfg, {
        proof,
        deviceKey: getDeviceKey() ?? undefined,
      });
      return openedSession(
        { email: login.email, hasPhone: true },
        login,
        proof.sessionKey,
        steps,
      );
    } catch (error) {
      if (error instanceof NoPhoneAccountError) return { proof };
      throw error;
    }
  } catch (error) {
    stopIfLeft(left);
    const failure = failed(error, 'sign-in');
    if (proof && !spent(failure)) kept = proof;
    throw failure;
  }
};
