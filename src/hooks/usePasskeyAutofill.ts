import { useCallback, useEffect, useRef, useState } from 'react';

import type { PasskeyAssertion } from '../services/passkeyLookup';
import { loadPasskeyLookup, type PasskeyLookup } from './usePasskeyChallenge';

/**
 * accounts' challenges last two minutes, counted from when this page asked:
 * a waiting request starts again with a fresh one this long after it asked.
 */
export const AUTOFILL_RESTART_MS = 90_000;

/**
 * Passkeys in the email field's autofill list (WebAuthn conditional
 * mediation): while `active` and the browser can, a passkey request waits for
 * the person to pick one from the field's list. `enabled` says the field may
 * be marked for it (`autocomplete="email webauthn"`). A picked passkey goes to
 * `onAssertion` with its challenge; true there means signed in, and anything
 * else starts the wait again. The lookup module and the availability check
 * load on demand, so the first screen carries only this hook.
 *
 * A browser takes one passkey request at a time: `abort()` ends the wait
 * before any other sign-in starts (its own aborts say nothing), and
 * `restart()` waits again once that sign-in is over and the field still
 * shows. Nothing is left running when inactive or unmounted.
 */
export const usePasskeyAutofill = ({
  active,
  onAssertion,
}: {
  active: boolean;
  onAssertion: (
    lookup: PasskeyLookup,
    challenge: string,
    assertion: PasskeyAssertion,
  ) => Promise<boolean>;
}) => {
  const [enabled, setEnabled] = useState(false);
  // Bumped by restart(): the wait starts over.
  const [round, setRound] = useState(0);
  const latest = useRef(onAssertion);
  useEffect(() => {
    latest.current = onAssertion;
  });
  const stopWaiting = useRef<() => void>(() => {});

  // Asked once the field shows; a browser that can't (or a failed load) leaves a plain field.
  useEffect(() => {
    if (!active || enabled) return undefined;
    let current = true;
    loadPasskeyLookup()
      .then((lookup) => lookup.conditionalMediationAvailable())
      .then(
        (available) => {
          if (current && available) setEnabled(true);
        },
        () => {},
      );
    return () => {
      current = false;
    };
  }, [active, enabled]);

  useEffect(() => {
    if (!active || !enabled) return undefined;
    let stopped = false;
    let controller: AbortController | undefined;
    let restart: ReturnType<typeof setTimeout> | undefined;

    const wait = () => {
      if (stopped) return;
      controller?.abort();
      const own = new AbortController();
      controller = own;
      clearTimeout(restart);
      restart = setTimeout(wait, AUTOFILL_RESTART_MS);
      void (async () => {
        try {
          const lookup = await loadPasskeyLookup();
          const { challenge } = await lookup.fetchPasskeyChallenge();
          if (own.signal.aborted) return;
          const assertion = await lookup.getPasskeyAssertion(challenge, {
            conditional: true,
            signal: own.signal,
          });
          if (own.signal.aborted) return;
          clearTimeout(restart);
          if (!(await latest.current(lookup, challenge, assertion))) wait();
        } catch {
          // Its own abort, no challenge, or the browser ending the wait: the
          // field stays usable, and the next restart asks again.
        }
      })();
    };

    const stop = () => {
      stopped = true;
      clearTimeout(restart);
      controller?.abort();
    };
    stopWaiting.current = stop;
    wait();
    return stop;
  }, [active, enabled, round]);

  const abort = useCallback(() => stopWaiting.current(), []);
  const restart = useCallback(() => setRound((value) => value + 1), []);

  return { enabled, abort, restart };
};
