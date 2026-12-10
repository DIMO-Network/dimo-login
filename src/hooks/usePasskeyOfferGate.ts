import { useRef } from 'react';

import { UiStates } from '../enums';
import type { UserObject } from '../models/user';
// Only for PasskeyOffer.preload(): the offer is shown only once its screen has
// loaded, so a missing chunk can't strand a sign-in (see decide).
import { PasskeyOffer, PhoneAdd } from '../screens';
import { isPhoneOfferSnoozed } from '../services/accountStore';
import { shouldOfferPasskey } from '../services/passkeyOffer';
import { withTimeout } from '../utils/withTimeout';

/** How long a code sign-in waits to decide on the passkey offer. */
const OFFER_DECISION_MS = 1_500;
/** The phone offer reads the person's own Turnkey user first: two requests. */
const PHONE_DECISION_MS = 3_000;

/**
 * The passkey offer between an email-code sign-in and where that sign-in was
 * going: whether to show it, holding the rest of the sign-in while it shows,
 * and going on from it, once.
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
   * Whether to offer a phone number for text-message codes (PHONE_ADD): not
   * within 30 days of "Not now", and only when the person's own Turnkey user
   * has no phone (services/v2/phone, loaded only then). Never without the v2
   * config (dauth, the directory, ...: v2Config throws), since adding a phone
   * goes through it and could only fail. Within PHONE_DECISION_MS; otherwise,
   * or on any failure, not.
   */
  const decidePhone = async (account: UserObject): Promise<boolean> => {
    const { subOrganizationId: sub } = account;
    if (!sub || isPhoneOfferSnoozed(sub)) return false;
    const offer = async () => {
      const { v2Config } = await import('../services/v2/accountsV2');
      try {
        v2Config();
      } catch {
        return false;
      }
      const { accountPhone } = await import('../services/v2/phone');
      if ((await accountPhone(account)) !== null) return false;
      await PhoneAdd.preload();
      return true;
    };
    return withTimeout(offer(), PHONE_DECISION_MS, 'phone offer').catch(() => false);
  };

  /** Shows an offer (the passkey's, or `screen`); `proceed` runs when the person moves on. */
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

  /** Forgets a sign-in still waiting on the offer (a new sign-in, another account). */
  const drop = () => {
    waiting.current = null;
  };

  return { decide, decidePhone, hold, continueAfterSignIn, drop };
};
