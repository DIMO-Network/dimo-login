/**
 * smsConsentService.ts
 *
 * Whether the person agreed to texts about their vehicles, for the number they
 * confirmed. dimo-app-backend keeps the choice, reads the number from accounts
 * itself, and takes the login's own token here (getLoginToken), never the app's.
 */
import { i18n } from '../i18n/instance';
import { normalizeLanguage } from '../i18n/language';
import { reportOnce } from '../utils/reportOnce';
import { withTimeout } from '../utils/withTimeout';
import { appBackendUrl } from './appBackendUrl';
import { signInStepsWithSigner } from './walletLoader';

const STATES = ['on', 'off', 'stopped', 'no_number'] as const;

/** `stopped`: the number replied STOP, and only START from it lifts that. `no_number`: none is confirmed. */
export type SmsConsentState = (typeof STATES)[number];
/** `canAsk`: whether the login may ask for consent now. */
export type SmsConsent = { state: SmsConsentState; canAsk: boolean };

/** The words of `sms_consent.text`, which the texting campaign was approved with. New words get a new version. */
const WORDING_VERSION = '2026-09';
// The backend waits on accounts, and on Twilio for a new "yes".
const TIMEOUT_MS = 15_000;

/** Asks, and reads the whole answer within TIMEOUT_MS: its headers may come and its body never end. */
const ask = async <T>(
  body: object | null,
  answer: (response: Response) => Promise<T>,
): Promise<T> => {
  const over = new AbortController();
  const asking = async () => {
    const steps = await signInStepsWithSigner();
    const token = await steps.getLoginToken();
    const response = await fetch(`${appBackendUrl()}/sms-consent`, {
      method: body ? 'PUT' : 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body && { 'Content-Type': 'application/json' }),
      },
      ...(body && { body: JSON.stringify(body) }),
      signal: over.signal,
    });
    return answer(response);
  };
  try {
    return await withTimeout(asking(), TIMEOUT_MS, 'text consent');
  } finally {
    over.abort();
  }
};

const read = async (response: Response): Promise<SmsConsent> => {
  const { state, canAsk } = await response.json();
  if (!STATES.includes(state)) throw new Error('Not an answer about text consent');
  return { state, canAsk: canAsk === true };
};

/** The choice as it stands; null when nobody can tell, and then nothing is asked. Never throws. */
export const smsConsent = (): Promise<SmsConsent | null> =>
  ask(null, async (response) => (response.ok ? read(response) : null)).catch(() => null);

/**
 * Saves the choice, made in the words and the language on screen. The state it
 * answers is what holds now, which may not be the one asked for (`stopped`,
 * `no_number`). Rejects when it couldn't be saved.
 */
export const setSmsConsent = (on: boolean): Promise<SmsConsent> => {
  const language = normalizeLanguage(i18n.resolvedLanguage ?? i18n.language);
  return ask({ on, wordingVersion: WORDING_VERSION, language }, async (response) => {
    if (response.status === 409) return { state: 'stopped', canAsk: true };
    if (!response.ok) {
      reportOnce('Text consent not saved', response.status);
      throw new Error(`Text consent not saved (${response.status})`);
    }
    return read(response);
  });
};
