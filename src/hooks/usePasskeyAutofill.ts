import { useCallback, useEffect, useRef, useState } from 'react';

import type { PasskeyAssertion } from '../services/passkeyLookup';
import { loadPasskeyLookup, type PasskeyLookup } from './usePasskeyChallenge';

/**
 * accounts' challenges last two minutes, counted from when this page asked:
 * a waiting request starts again with a fresh one this long after it asked.
 */
export const AUTOFILL_RESTART_MS = 90_000;
/**
 * After the browser ended the wait, or no challenge came: the first pause
 * before waiting again, doubled after each failure in a row up to
 * AUTOFILL_RESTART_MS, so a browser that keeps refusing isn't asked every
 * few seconds.
 */
export const AUTOFILL_RETRY_MS = 3_000;

type Run = { stop: () => void; refresh: () => void };
const idle: Run = { stop: () => {}, refresh: () => {} };

/**
 * Passkeys in the email field's autofill list (WebAuthn conditional
 * mediation): while `active` and the browser can, a passkey request waits for
 * the person to pick one from the field's list. `enabled` says the field may
 * be marked for it (`autocomplete="email webauthn"`), only while `active`. A picked passkey goes to
 * `onAssertion` with its challenge; true there means signed in, and anything
 * else starts the wait again. The lookup module and the availability check
 * load on demand, so the first screen carries only this hook.
 *
 * The wait keeps a usable challenge: it starts over every AUTOFILL_RESTART_MS,
 * and, since timers stand still in a sleeping computer and slow down in a
 * hidden tab, also when the page shows again or the field is focused
 * (`refresh`) with no request waiting or an old challenge. A page restored
 * from the back-forward cache (back from Google or Apple) waits again.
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
  const run = useRef<Run>(idle);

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
    let timer: ReturnType<typeof setTimeout> | undefined;
    // When the waiting request's challenge was asked for; undefined while
    // none waits (the browser ended it, or a passkey was picked).
    let askedAt: number | undefined;
    // A picked passkey is being looked up: nothing starts meanwhile.
    let looking = false;
    let retryMs = AUTOFILL_RETRY_MS;

    const after = (ms: number) => {
      clearTimeout(timer);
      timer = setTimeout(wait, ms);
    };

    function wait() {
      if (stopped) return;
      controller?.abort();
      const own = new AbortController();
      controller = own;
      askedAt = Date.now();
      after(AUTOFILL_RESTART_MS);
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
          clearTimeout(timer);
          askedAt = undefined;
          retryMs = AUTOFILL_RETRY_MS;
          looking = true;
          const signedIn = await latest.current(lookup, challenge, assertion);
          looking = false;
          if (!signedIn) wait();
        } catch {
          // Its own abort (stopped, or a newer wait took over) says nothing.
          if (own.signal.aborted) return;
          // The browser ended the wait, or no challenge came: again soon.
          askedAt = undefined;
          looking = false;
          after(retryMs);
          retryMs = Math.min(retryMs * 2, AUTOFILL_RESTART_MS);
        }
      })();
    }

    const refresh = () => {
      if (stopped || looking) return;
      if (askedAt === undefined || Date.now() - askedAt >= AUTOFILL_RESTART_MS) wait();
    };
    const stop = () => {
      stopped = true;
      clearTimeout(timer);
      controller?.abort();
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') refresh();
    };

    run.current = { stop, refresh };
    document.addEventListener('visibilitychange', onVisible);
    wait();
    return () => {
      stop();
      document.removeEventListener('visibilitychange', onVisible);
      run.current = idle;
    };
  }, [active, enabled, round]);

  // Back from another page through the back-forward cache: the page's passkey
  // request ended with it (and the Google/Apple click had ended it anyway).
  useEffect(() => {
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) setRound((value) => value + 1);
      else run.current.refresh();
    };
    window.addEventListener('pageshow', onPageShow);
    return () => window.removeEventListener('pageshow', onPageShow);
  }, []);

  const abort = useCallback(() => run.current.stop(), []);
  const restart = useCallback(() => setRound((value) => value + 1), []);
  const refresh = useCallback(() => run.current.refresh(), []);

  return { enabled: active && enabled, abort, restart, refresh };
};
