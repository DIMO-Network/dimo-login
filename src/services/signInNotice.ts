/**
 * signInNotice.ts
 *
 * Tells accounts v2 that an account signed in on a browser it hasn't been used
 * on here before (POST /v2/me/sign-ins, with the session the sign-in just
 * opened), so it can email the account (it decides, and de-duplicates by this
 * browser's key). A courtesy, not a control: nothing waits on it, nothing
 * about it is shown, and a failure never fails the sign-in. First-screen safe:
 * native APIs only; the request goes through the wallet chunk, already loaded
 * by then.
 */
import { i18n } from '../i18n/instance';
import { normalizeLanguage } from '../i18n/language';
import { bytesToBase64Url } from '../utils/base64url';
import { loadSignInSteps } from './walletLoader';

const DEVICE_KEY = 'dimo_device_key';
// 24 random bytes; the accounts API takes 16 to 48.
const DEVICE_KEY_PATTERN = /^[A-Za-z0-9_-]{32}$/;
// The languages accounts takes for the notice (it is in English for now).
const NOTICE_LANGUAGES = ['en', 'es', 'ja'] as const;
type NoticeLanguage = (typeof NOTICE_LANGUAGES)[number];

/** This browser's random key, made once; null when storage is blocked. */
export const getDeviceKey = (): string | null => {
  try {
    const stored = localStorage.getItem(DEVICE_KEY);
    if (stored && DEVICE_KEY_PATTERN.test(stored)) return stored;
    const key = bytesToBase64Url(crypto.getRandomValues(new Uint8Array(24)));
    localStorage.setItem(DEVICE_KEY, key);
    return key;
  } catch {
    return null;
  }
};

/**
 * Sends the notice with the Turnkey session the sign-in just opened (accounts
 * accepts only a live one). Without a key that lasts, every sign-in would look
 * new, so then nothing is sent. The page's language goes with it when accounts
 * takes it. Never throws.
 */
export const sendSignInNotice = (session: string): void => {
  const deviceKey = getDeviceKey();
  if (!deviceKey) return;
  const language = normalizeLanguage(i18n.resolvedLanguage ?? i18n.language);
  const noticeLanguage = NOTICE_LANGUAGES.find((taken) => taken === language) as
    NoticeLanguage | undefined;
  loadSignInSteps()
    .then((steps) =>
      steps.recordSignIn(session, {
        deviceKey,
        ...(noticeLanguage && { language: noticeLanguage }),
      }),
    )
    .catch(() => {});
};
