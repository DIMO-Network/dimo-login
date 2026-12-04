import { useCallback, useEffect, useRef, useState } from 'react';

// Types only: the account session module loads with the wallet.
import type { KeySession } from '../services/v2/accountSession';
import { loadSignInSteps } from '../services/walletLoader';

/**
 * The waiting request signs a STAMP_LOGIN made when it started, and Turnkey
 * takes only a recent one: it starts again with a fresh one this often.
 */
export const AUTOFILL_RESTART_MS = 90_000;
/**
 * After the browser ended the wait, or the steps didn't load: the first pause
 * before waiting again, doubled after each failure in a row up to
 * AUTOFILL_RESTART_MS, so a browser that keeps refusing isn't asked every
 * few seconds.
 */
export const AUTOFILL_RETRY_MS = 3_000;

type Run = { stop: () => void; refresh: () => void };
const idle: Run = { stop: () => {}, refresh: () => {} };

/**
 * Passkeys in the email field's autofill list (WebAuthn conditional
 * mediation): while `active` and the browser can, a passkey sign-in
 * (startPasskeySession) waits for the person to pick one from the field's
 * list. `enabled` says the field may be marked for it (`autocomplete="email
 * webauthn"`), only while `active`. Once a passkey is picked, its sign-in goes
 * to `onSession`; true there means signed in, and anything else starts the
 * wait again. The sign-in steps and the availability check load on demand
 * (the wallet chunk), so the first screen carries only this hook.
 *
 * The wait keeps a fresh request: it starts over every AUTOFILL_RESTART_MS,
 * and, since timers stand still in a sleeping computer and slow down in a
 * hidden tab, also when the page shows again or the field is focused
 * (`refresh`) with no request waiting or an old one. A page restored from the
 * back-forward cache (back from Google or Apple) waits again.
 *
 * A browser takes one passkey request at a time: `abort()` ends the wait
 * before any other sign-in starts (its own aborts say nothing), and
 * `restart()` waits again once that sign-in is over and the field still
 * shows. Nothing is left running when inactive or unmounted.
 */
export const usePasskeyAutofill = ({
  active,
  onSession,
}: {
  active: boolean;
  onSession: (session: Promise<KeySession>) => Promise<boolean>;
}) => {
  const [enabled, setEnabled] = useState(false);
  // Bumped by restart(): the wait starts over.
  const [round, setRound] = useState(0);
  const latest = useRef(onSession);
  useEffect(() => {
    latest.current = onSession;
  });
  const run = useRef<Run>(idle);

  // Asked once the field shows; a browser that can't (or a failed load) leaves a plain field.
  useEffect(() => {
    if (!active || enabled) return undefined;
    let current = true;
    loadSignInSteps()
      .then((steps) => steps.conditionalMediationAvailable())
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
    // When the waiting request started; undefined while none waits (the
    // browser ended it, or a passkey was picked).
    let askedAt: number | undefined;
    // A picked passkey is signing in: nothing starts meanwhile.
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
          const steps = await loadSignInSteps();
          if (own.signal.aborted) return;
          const { picked, session } = steps.startPasskeySession({
            conditional: true,
            signal: own.signal,
          });
          await picked;
          if (own.signal.aborted) return;
          clearTimeout(timer);
          askedAt = undefined;
          retryMs = AUTOFILL_RETRY_MS;
          looking = true;
          const signedIn = await latest.current(session);
          looking = false;
          if (!signedIn) wait();
        } catch (err) {
          // Its own abort (stopped, or a newer wait took over) says nothing.
          if (own.signal.aborted) return;
          // A build without passkey sign-in never recovers: stop asking.
          if (err instanceof Error && err.name === 'PasskeyNotConfiguredError') return;
          // The browser ended the wait, or the steps didn't load: again soon.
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
