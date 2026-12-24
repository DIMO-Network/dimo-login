import { useEffect, useRef, useState } from 'react';

import { useUIManager } from '../context/UIManagerContext';
import { UiStates } from '../enums';
// Only for PhoneInput.preload(): the form is opened only once it has loaded.
import { PhoneInput } from '../screens';
import { phoneOffered, phoneStatus } from '../services/v2/phoneStatus';

/** How long the sign-in screen waits to know whether it can open on the phone number. */
export const OPEN_ON_PHONE_WAIT_MS = 1_500;

/**
 * The phone number on the sign-in screen: whether the link to it shows
 * (`offered`), and, with `open` true as the screen appears, opening on it.
 * `opening` until that is settled: the number's form is up, or it can't be in
 * time and the email's is shown instead. It never opens after that, under
 * someone who may be typing their email.
 */
export const usePhoneLink = (open: boolean) => {
  const { setUiState } = useUIManager();
  const [offered, setOffered] = useState(false);
  const [opening, setOpening] = useState(open);
  const wanted = useRef(open);

  useEffect(() => {
    let current = true;
    const timer = setTimeout(() => {
      wanted.current = false;
      setOpening(false);
    }, OPEN_ON_PHONE_WAIT_MS);
    void (async () => {
      const on = phoneOffered(await phoneStatus());
      if (!current) return;
      setOffered(on);
      const loaded =
        on &&
        wanted.current &&
        (await PhoneInput.preload().then(
          () => true,
          () => false,
        ));
      if (!current) return;
      if (loaded && wanted.current) setUiState(UiStates.PHONE_INPUT);
      wanted.current = false;
      setOpening(false);
    })();
    return () => {
      current = false;
      clearTimeout(timer);
    };
    // Once, as the screen opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return { offered, opening };
};
