import { useEffect, useRef, useState } from 'react';

import { useUIManager } from '../context/UIManagerContext';
import { UiStates } from '../enums';
import type { PasskeyCreationResult } from '../models/resultTypes';
import type { UserObject } from '../models/user';
// Types only: the account session module loads with the wallet.
import type { SignedUp } from '../services/v2/accountSession';
import { loadSignInSteps } from '../services/walletLoader';
import { isAppleRelayEmail } from '../utils/emailUtils';

/**
 * A sign-up in progress: the email whose code accounts v2 proved and found no
 * account for, and that code's ID. The proof itself stays in codeSignIn's
 * memory, never here. `passkey` ([attestation, challenge]) is kept so a retry,
 * or a new code for the same email, reuses it.
 */
export type SignUpDraft = {
  email: string;
  codeId: string;
  passkey?: PasskeyCreationResult;
};

export interface SignUp {
  /**
   * A code proven for an email with no account: on to its passkey, by way of
   * the notice for an Apple relay address. Replaces any other sign-up; the
   * passkey made for the same email is kept.
   */
  begin: (email: string, codeId: string) => void;
  /** Goes on with a sign-up from an Apple relay address, past its notice, to the passkey. */
  confirmRelay: () => void;
  /**
   * Makes the passkey (once), creates the account with it (once), then signs
   * in as it. A code accounts no longer takes goes back to the code screen for
   * a new one and resolves; any other failure rejects, and a retry goes on
   * from where it failed.
   */
  finish: () => Promise<void>;
}

/**
 * Owns the sign-up after the code: the passkey, then the account (accounts v2,
 * POST /v2/accounts, with the code's proof), then the new account's first
 * session, which `completeSignUp` signs in with. Called once, by AuthProvider;
 * screens reach it through useSignUp(). The wallet stack is loaded on demand
 * so it stays off the first screen's import path.
 */
export const useSignUpFlow = ({
  setUser,
  completeSignUp,
}: {
  setUser: (user: UserObject) => void;
  completeSignUp: (created: SignedUp) => Promise<void>;
}) => {
  const { setUiState, uiState } = useUIManager();
  const [draft, setDraftState] = useState<SignUpDraft | null>(null);
  // The latest draft, so a call right after another one sees its write, which
  // React state in the same tick would not show. Written only by setDraft.
  const draftRef = useRef<SignUpDraft | null>(null);
  // Bumped by each begin(): work left over from an older sign-up is dropped.
  const attemptRef = useRef(0);
  // The running finish(), so a double tap cannot make two passkeys or submit twice.
  const finishingRef = useRef<{ attempt: number; promise: Promise<void> } | null>(null);
  // The account this attempt created, so a retry signs in rather than signs up again.
  const createdRef = useRef<SignedUp | null>(null);
  // A sign-up from an Apple relay address waits on its notice until confirmRelay.
  const relayPendingRef = useRef(false);

  const setDraft = (next: SignUpDraft | null) => {
    draftRef.current = next;
    setDraftState(next);
  };

  const begin = (email: string, codeId: string): void => {
    attemptRef.current += 1;
    createdRef.current = null;
    const previous = draftRef.current;
    // A second passkey for the same email would be left over on the device.
    const passkey = previous?.email === email ? previous.passkey : undefined;
    setDraft({ email, codeId, ...(passkey && { passkey }) });
    // A new account from a relay address is a second account for someone who
    // has one under their own email: say so first.
    if (isAppleRelayEmail(email)) {
      relayPendingRef.current = true;
      setUiState(UiStates.SIGNUP_RELAY_NOTICE, { setBack: true });
      return;
    }
    relayPendingRef.current = false;
    setUiState(UiStates.PASSKEY_GENERATOR, { setBack: true });
  };

  // The notice leaves the Back history, so Back from the passkey leads out of
  // sign-up.
  const confirmRelay = (): void => {
    if (!draftRef.current) return;
    relayPendingRef.current = false;
    setUiState(UiStates.PASSKEY_GENERATOR, { setBack: true, removeCurrent: true });
  };

  const finish = (): Promise<void> => {
    const attempt = attemptRef.current;
    if (finishingRef.current?.attempt !== attempt) {
      const promise: Promise<void> = runFinish(attempt).finally(() => {
        if (finishingRef.current?.promise === promise) finishingRef.current = null;
      });
      finishingRef.current = { attempt, promise };
    }
    return finishingRef.current.promise;
  };

  // The code is no good any more: a new one, on the code screen, for the same
  // email. The passkey already made stays in the draft for it.
  const askForCodeAgain = (email: string) => {
    setUser({
      email,
      subOrganizationId: '',
      hasPasskey: false,
      walletAddress: null,
      smartContractAddress: null,
      emailVerified: false,
    });
    setUiState(UiStates.OTP_INPUT, { setBack: true, removeCurrent: true });
  };

  const runFinish = async (attempt: number): Promise<void> => {
    const isCurrent = () => attempt === attemptRef.current;
    const started = draftRef.current;
    if (!started) throw new Error('No sign-up in progress');

    const steps = await loadSignInSteps();
    const passkey = started.passkey ?? (await steps.createPasskey(started.email));
    const draft = draftRef.current;
    if (!isCurrent() || !draft) return;
    // Kept in the draft before any network call, so a retry reuses it.
    if (!draft.passkey) setDraft({ ...draft, passkey });

    let created = createdRef.current;
    if (!created) {
      try {
        created = await steps.signUpWithProvenCode({
          email: draft.email,
          codeId: draft.codeId,
          passkey,
        });
      } catch (error) {
        if (!isCurrent()) return;
        if (error instanceof Error && error.name === 'SignUpCodeRejectedError') {
          return askForCodeAgain(draft.email);
        }
        // Reported by the screen that shows it.
        throw error;
      }
      if (!isCurrent()) return;
      createdRef.current = created;
    }
    // Deployed and signed in; a failure here is retried with the same session.
    await completeSignUp(created);
    if (!isCurrent()) return;
    createdRef.current = null;
    setDraft(null);
  };

  // Ends the sign-up in progress: anything still running for it is dropped,
  // and its proof forgotten.
  const clearDraft = () => {
    attemptRef.current += 1;
    relayPendingRef.current = false;
    createdRef.current = null;
    const codeId = draftRef.current?.codeId;
    if (codeId) {
      import('../services/v2/codeSignIn')
        .then(({ forgetProvenCode }) => forgetProvenCode(codeId))
        .catch(() => {});
    }
    setDraft(null);
  };

  // Leaving the notice any other way (Back included) ends that sign-up.
  useEffect(() => {
    if (relayPendingRef.current && uiState !== UiStates.SIGNUP_RELAY_NOTICE) {
      clearDraft();
    }
    // clearDraft only touches refs and state setters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uiState]);

  const signUp: SignUp = { begin, confirmRelay, finish };
  return { draft, clearDraft, signUp };
};
