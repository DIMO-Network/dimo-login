import { useEffect, useRef, useState } from 'react';
import { captureException } from '@sentry/react';

import { useAuthContext } from '../context/AuthContext';
import { useUIManager } from '../context/UIManagerContext';
import { message, type Message } from '../i18n';
// Types only: the account session module loads with the wallet.
import type { KeySession } from '../services/v2/accountSession';
import { loadSignInSteps, type SignInSteps } from '../services/walletLoader';

const isPromptClosed = (error: unknown) =>
  error instanceof DOMException && ['NotAllowedError', 'AbortError'].includes(error.name);

// The account session module's errors, told by name: it loads lazily.
const named = (error: unknown, name: string) =>
  error instanceof Error && error.name === name;

// Reported to Sentry where they were thrown, without the error's details.
const reportedAlready = (error: unknown) =>
  named(error, 'PasskeyNotConfiguredError') ||
  named(error, 'PasskeySignInRefusedError') ||
  named(error, 'AccountNeedsSupportError');

/**
 * Signing in with a passkey, without the account's email: Turnkey's
 * STAMP_LOGIN with the passkey against DIMO's parent organization finds the
 * passkey's account, accounts v2 reads it (GET /v2/me), and the sign-in
 * completes: one prompt, no lookup. While `active`, the wallet chunk that holds
 * these steps is kept loaded, so `signIn` can open the prompt inside the click
 * (Safari opens it only then).
 *
 * With `email` (the code screen's account), only a passkey for that email
 * signs in; another account's says so and nothing changes, and its errors
 * point at the code rather than at entering an email. `onSubmit` hears the
 * account's email once a passkey has signed it in.
 *
 * `continueWith` finishes a sign-in whose prompt was answered elsewhere (the
 * email field's autofill): true when it signed in. Errors are in `error`; a
 * closed prompt has none. `busy` is true while a `signIn` runs, its prompt
 * included.
 *
 * It ends with the form it was asked on: once that is gone, or no longer
 * `active`, an open prompt closes, and a passkey already approved signs nobody
 * in and says nothing. Otherwise it could sign in beside, or over, whatever the
 * person went on to. The loader that hides the form meanwhile isn't leaving:
 * the screen that uses this hook stays mounted under it.
 */
export const usePasskeySignIn = ({
  active,
  email,
  onSubmit,
}: {
  active: boolean;
  email?: string;
  onSubmit?: (email: string) => void;
}) => {
  const { signInWithPasskeySession } = useAuthContext();
  const { setLoadingState } = useUIManager();
  const [error, setError] = useState<Message | null>(null);
  const [busy, setBusy] = useState(false);
  // One attempt at a time, a double click included.
  const attempt = useRef(false);
  const loaded = useRef<SignInSteps | null>(null);
  // Aborted once the form showing now is left.
  const left = useRef<AbortSignal>(undefined);
  useEffect(() => {
    if (!active) return undefined;
    const leaving = new AbortController();
    left.current = leaving.signal;
    return () => leaving.abort();
  }, [active]);

  useEffect(() => {
    if (!active) return undefined;
    let current = true;
    loadSignInSteps().then(
      (steps) => {
        if (current) loaded.current = steps;
      },
      // The click loads them again.
      () => {},
    );
    return () => {
      current = false;
    };
  }, [active]);

  const unknownPasskey = () =>
    message(email ? 'otp.error.passkey_unknown' : 'signin.error.passkey_unknown');
  const failedPasskey = () =>
    message(email ? 'otp.error.passkey' : 'signin.error.passkey');

  const continueWith = async (
    session: Promise<KeySession>,
    signal = left.current,
  ): Promise<boolean> => {
    // Approved just as the person left.
    if (signal?.aborted) return false;
    setError(null);
    setLoadingState(true, message('signin.signing_in'), false);
    // Leaving takes the loader away at once, not when the request settles: the
    // next screen may show it too.
    const hideLoader = () => setLoadingState(false);
    signal?.addEventListener('abort', hideLoader);
    try {
      const expected = email ? { email } : {};
      const account = await signInWithPasskeySession(session, expected, signal);
      onSubmit?.(account.email);
      return true;
    } catch (err) {
      if (signal?.aborted) return false;
      if (named(err, 'UnknownPasskeyError')) {
        setError(unknownPasskey());
      } else if (named(err, 'PasskeyOtherAccountError') && email) {
        setError(message('signin.error.passkey_other_account', { email }));
      } else if (named(err, 'AccountNeedsSupportError')) {
        // accounts' final 409: only support can sign this account in.
        setError(message('create.error_support'));
      } else {
        if (!reportedAlready(err)) captureException(err);
        setError(
          named(err, 'AccountNotDeployedError')
            ? message('signin.error.not_ready')
            : failedPasskey(),
        );
      }
      return false;
    } finally {
      signal?.removeEventListener('abort', hideLoader);
      if (!signal?.aborted) hideLoader();
    }
  };

  // With the steps loaded, the prompt opens before anything is awaited;
  // without them it waits for the load, and then a refused prompt may be the
  // browser's doing (Safari wants the click), so it is told. Otherwise a
  // closed prompt says nothing.
  const signIn = async (): Promise<void> => {
    if (attempt.current) return;
    attempt.current = true;
    setBusy(true);
    setError(null);
    const ready = loaded.current;
    const signal = left.current;
    // Only the prompt's own refusal can be a person closing it.
    let prompting = false;
    try {
      const steps = ready ?? (await loadSignInSteps());
      if (signal?.aborted) return;
      prompting = true;
      const { picked, session } = steps.startPasskeySession({ signal });
      await picked;
      prompting = false;
      await continueWith(session, signal);
    } catch (err) {
      if (signal?.aborted) return;
      const closed = prompting && isPromptClosed(err);
      if (closed && ready) return;
      if (!closed && !reportedAlready(err)) captureException(err);
      setError(failedPasskey());
    } finally {
      attempt.current = false;
      setBusy(false);
    }
  };

  return { signIn, continueWith, error, busy };
};
