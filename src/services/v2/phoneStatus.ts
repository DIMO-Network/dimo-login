/**
 * phoneStatus.ts
 *
 * Whether the login offers sign-in with a phone number to this visitor.
 * First-screen safe: a plain fetch, and only a type from the SDK. Texting a
 * code and signing in with it are in phoneCode.ts, which loads with the phone's
 * own screens.
 */
import type { PhoneCodeStatus } from '@dimo-network/transactions/accounts';

import { DIMO_ACCOUNTS_BASE_URL } from '../accountsBaseUrl';

const OFF: PhoneCodeStatus = { signIn: 'off', offers: false, country: null };
const PREVIEW_KEY = 'dimo_phone_preview';

// DIMO staff open the login once with ?phonePreview=1: from then on this
// browser shows the phone link while accounts says `staff`. It only shows the
// link; accounts still texts nobody but the numbers it lists. Read as the page
// loads, so the address needs no app.
if (new URLSearchParams(window.location.search).get('phonePreview') === '1') {
  try {
    localStorage.setItem(PREVIEW_KEY, '1');
  } catch {
    // Storage blocked: no preview here.
  }
}

const previewing = (): boolean => {
  try {
    return localStorage.getItem(PREVIEW_KEY) === '1';
  } catch {
    return false;
  }
};

let asked: Promise<PhoneCodeStatus> | undefined;

/**
 * What accounts allows for phone numbers now, and the country the request came
 * from: asked once per page load. Any failure reads as off, and isn't kept: the
 * next screen to need it asks again.
 */
export const phoneStatus = (): Promise<PhoneCodeStatus> => {
  asked ??= fetch(`${DIMO_ACCOUNTS_BASE_URL}/v2/phone-codes`)
    .then((res) => {
      if (!res.ok) throw new Error(`accounts answered ${res.status}`);
      return res.json();
    })
    .catch(() => {
      asked = undefined;
      return OFF;
    });
  return asked;
};

/** Whether to show the phone link: in the US and Canada, when it's on (or previewed). */
export const phoneOffered = ({ signIn, country }: PhoneCodeStatus): boolean =>
  (country === 'US' || country === 'CA') &&
  (signIn === 'on' || (signIn === 'staff' && previewing()));
