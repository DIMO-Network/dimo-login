import { useRef } from 'react';

import { UiStates } from '../enums';
import type { UserObject } from '../models/user';
// Only for their preload(): each is shown only once it has loaded, so a missing
// chunk can't strand a sign-in (see decide).
import { PasskeyOffer, PhoneAdd, PhoneFinish } from '../screens';
import { isPhoneOfferSnoozed } from '../services/accountStore';
import { shouldOfferPasskey } from '../services/passkeyOffer';
import { phoneOffered, phoneStatus } from '../services/v2/phoneStatus';
import { withTimeout } from '../utils/withTimeout';

/** How long a code sign-in waits to decide on an offer, the passkey's or the phone's. */
const OFFER_DECISION_MS = 1_500;
/** Adding a proven number. Its screen has been loading since the email was asked for. */
const FINISH_LOAD_MS = 8_000;

/**
 * What a sign-in shows last, before going where it was going: the passkey offer
 * after an email code, the phone's, or a proven phone number being added.
 * Whether to show it, holding the rest of the sign-in while it shows, and going
 * on from it, once.
 */
export const usePasskeyOfferGate = (setUiState: (state: UiStates) => void) => {
  // Where the sign-in goes once the offer is answered.
  const waiting = useRef<(() => void) | null>(null);

  /**
   * Whether to show the offer. The person is already signed in by then, so
   * the whole decision gets OFFER_DECISION_MS; past that, or on any failure,
   * the sign-in goes on without it. `ignoreSnooze`: see shouldOfferPasskey.
   */
  const decide = async (
    account: UserObject,
    { ignoreSnooze = false }: { ignoreSnooze?: boolean } = {},
  ): Promise<boolean> => {
    const offer = async () => {
      if (!(await shouldOfferPasskey(account, { ignoreSnooze }))) return false;
      await PasskeyOffer.preload();
      return true;
    };
    try {
      return await withTimeout(offer(), OFFER_DECISION_MS, 'passkey offer');
    } catch {
      return false;
    }
  };

  /**
   * Whether to offer a phone number for text-message codes (PHONE_ADD): where
   * accounts says to offer one and the sign-in screen would show the phone link,
   * to an account with a verified email and, as accounts says, no number; not
   * within 30 days of "Not now", nor after two of them. Within
   * OFFER_DECISION_MS; otherwise, or on any failure, not.
   */
  const decidePhone = async (account: UserObject): Promise<boolean> => {
    const { subOrganizationId: sub, hasPhone, emailVerified } = account;
    if (!sub || hasPhone !== false || !emailVerified) return false;
    if (isPhoneOfferSnoozed(sub)) return false;
    const offer = async () => {
      const status = await phoneStatus();
      if (status.offers !== true || !phoneOffered(status)) return false;
      await PhoneAdd.preload();
      return true;
    };
    return withTimeout(offer(), OFFER_DECISION_MS, 'phone offer').catch(() => false);
  };

  /** Whether the screen that adds a proven number is there to show (PHONE_FINISH). */
  const finishLoads = (): Promise<boolean> =>
    withTimeout(PhoneFinish.preload(), FINISH_LOAD_MS, 'adding a phone').then(
      () => true,
      () => false,
    );

  /** Shows a screen (the passkey offer, or `screen`); `proceed` runs when the person moves on. */
  const hold = (proceed: () => void, screen = UiStates.PASSKEY_OFFER) => {
    waiting.current = proceed;
    setUiState(screen);
  };

  /** Goes on to where the sign-in was going. Runs that once; later calls do nothing. */
  const continueAfterSignIn = () => {
    const proceed = waiting.current;
    waiting.current = null;
    proceed?.();
  };

  /** Forgets a sign-in still waiting on a screen (a new sign-in, another account). */
  const drop = () => {
    waiting.current = null;
  };

  return { decide, decidePhone, finishLoads, hold, continueAfterSignIn, drop };
};
