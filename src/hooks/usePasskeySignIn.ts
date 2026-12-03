import { useRef, useState } from 'react';
import { captureException } from '@sentry/react';

import { useAuthContext } from '../context/AuthContext';
import { useUIManager } from '../context/UIManagerContext';
import { UiStates } from '../enums';
import { message, type Message } from '../i18n';
import type { PasskeyAssertion } from '../services/passkeyLookup';
import { normalizeEmail } from '../utils/emailUtils';
import {
  isPasskeySignInUnavailable,
  loadPasskeyLookup,
  usePasskeyChallenge,
  type PasskeyLookup,
} from './usePasskeyChallenge';

const isPromptClosed = (error: unknown) =>
  error instanceof DOMException && ['NotAllowedError', 'AbortError'].includes(error.name);

// passkeyLookup's ChallengeExpiredError, told by name: that module loads lazily.
const isChallengeExpired = (error: unknown) =>
  error instanceof Error && error.name === 'ChallengeExpiredError';

// accounts keeps emails lowercase; a typed one may not be.
const sameEmail = (a: string, b: string) =>
  normalizeEmail(a).toLowerCase() === normalizeEmail(b).toLowerCase();

/**
 * Signing in with a passkey the accounts API knows (POST /account/by-passkey),
 * without the account's email: the passkey names the account, and the usual
 * passkey step (PASSKEY_LOGIN) then signs in, its prompt pinned to that
 * passkey. A challenge is kept ready while `active`, so `signIn` can open the
 * prompt inside the click (Safari opens it only then).
 *
 * With `email` (the code screen's account), only a passkey for that email
 * signs in; another account's says so and nothing changes, and its errors
 * point at the code rather than at entering an email. `onSubmit` hears the
 * account's email when a passkey names it.
 *
 * `continueWith` is the lookup-and-continue step on its own, for an assertion
 * made elsewhere (the email field's passkey autofill): true when it signed in.
 * A challenge accounts calls expired is the challenge's age, not a fault, so
 * it is never reported; with `expiredQuietly` it isn't shown either (the
 * caller asks again with a fresh one). Errors are in `error`; a closed prompt has none. `busy` is true while a
 * `signIn` runs, its prompt and lookup included.
 *
 * `unavailable` is true once accounts says it offers no passkey sign-in (a
 * 404): the screen drops its passkey options and goes on without them. That
 * is never shown as an error or reported.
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
  const { setUser, setPasskeyHint } = useAuthContext();
  const { setLoadingState, setUiState } = useUIManager();
  const [error, setError] = useState<Message | null>(null);
  const [busy, setBusy] = useState(false);
  // One attempt at a time, a double click included.
  const attempt = useRef(false);
  const passkeyChallenge = usePasskeyChallenge(active);
  const unknownPasskey = () =>
    message(email ? 'otp.error.passkey_unknown' : 'signin.error.passkey_unknown');
  const failedPasskey = () =>
    message(email ? 'otp.error.passkey' : 'signin.error.passkey');

  const continueWith = async (
    lookup: PasskeyLookup,
    challenge: string,
    assertion: PasskeyAssertion,
    { expiredQuietly = false }: { expiredQuietly?: boolean } = {},
  ): Promise<boolean> => {
    setError(null);
    setLoadingState(true, message('signin.signing_in'), false);
    try {
      const account = await lookup.findAccountByPasskey(challenge, assertion);
      if (!account) {
        setError(unknownPasskey());
        return false;
      }
      if (email && !sameEmail(account.email, email)) {
        setError(message('signin.error.passkey_other_account', { email }));
        return false;
      }
      setUser(account);
      setPasskeyHint({
        credentialId: assertion.id,
        subOrganizationId: account.subOrganizationId,
      });
      onSubmit?.(account.email);
      setUiState(UiStates.PASSKEY_LOGIN);
      return true;
    } catch (err) {
      if (isPasskeySignInUnavailable(err)) {
        passkeyChallenge.markUnavailable();
        return false;
      }
      const expired = isChallengeExpired(err);
      if (!expired) captureException(err);
      if (!(expired && expiredQuietly)) setError(failedPasskey());
      return false;
    } finally {
      setLoadingState(false);
    }
  };

  // With a challenge ready, the prompt opens before anything is awaited;
  // without one it waits for a fetch, and then a refused prompt may be the
  // browser's doing (Safari wants the click), so it is told. Otherwise a
  // closed prompt says nothing.
  const signIn = async (): Promise<void> => {
    if (attempt.current) return;
    attempt.current = true;
    setBusy(true);
    setError(null);
    const ready = passkeyChallenge.take();
    let found = false;
    // Only the prompt's own refusal can be a person closing it; an aborted
    // request (a time limit) is a failure like any other.
    let prompting = false;
    try {
      const lookup = ready?.lookup ?? (await loadPasskeyLookup());
      const challenge =
        ready?.challenge ?? (await lookup.fetchPasskeyChallenge()).challenge;
      prompting = true;
      const assertion = await lookup.getPasskeyAssertion(challenge);
      prompting = false;
      found = await continueWith(lookup, challenge, assertion);
    } catch (err) {
      const closed = prompting && isPromptClosed(err);
      if (closed && ready) return;
      if (isPasskeySignInUnavailable(err)) return passkeyChallenge.markUnavailable();
      if (!closed) captureException(err);
      setError(failedPasskey());
    } finally {
      attempt.current = false;
      setBusy(false);
      setLoadingState(false);
      // Still on the screen: ready for another try.
      if (!found) passkeyChallenge.prefetch();
    }
  };

  return {
    signIn,
    continueWith,
    error,
    busy,
    unavailable: passkeyChallenge.unavailable,
  };
};
