/**
 * AuthContext.tsx
 *
 * This file provides the AuthContext and AuthProvider, which manage global authentication
 * state in the application. It can be used to store and access the user's authentication
 * status, user data, and login/logout functions across the entire application.
 *
 * Context: the signed-in user and JWT, and the sign-in steps the screens call
 * (beginning and completing a passkey or email-code login, creating an
 * account), plus validateSession for screens that sign.
 *
 * Usage:
 * Wrap the application or a part of it with the AuthProvider to make the authentication
 * state available across the app. Use the useAuthContext hook to access the authentication
 * state and functions.

 */

import { captureException } from '@sentry/react';
import React, { createContext, ReactNode, useContext, useRef, useState } from 'react';

import { createSession, handlePostAuthUIState, TStamper } from '../utils/authUtils';
import { useDevCredentials } from './DevCredentialsContext';
import { UserObject } from '../models/user';
import { UiStates } from '../enums';
import { useUIManager } from './UIManagerContext';
import type { TurnkeySessionData } from '../services/turnkeyService';
import {
  clearWalletSession,
  getRememberedAccounts,
  getWalletSession,
  isKeySession,
  setWalletSession,
  walletSessionEnd,
  type RememberedAccount,
} from '../services/accountStore';
import { clearSessionData } from '../services/storageService';
import { verifyOtp } from '../services/accountsService';
import { signInStepsWithSigner, type SignInSteps } from '../services/walletLoader';
import { useSignUpFlow, type SignUp, type SignUpDraft } from '../hooks/useSignUpFlow';
import { usePasskeyOfferGate } from '../hooks/usePasskeyOfferGate';
import type { AccountRequest } from '../utils/loginPrompt';
import { base64UrlToBytes } from '../utils/base64url';
import { signInNoticeEnabled } from '../utils/featureFlags';
import { sendSignInNotice } from '../services/signInNotice';

/** The passkey "Sign in with a passkey" found, for the account it belongs to. */
export type PasskeyHint = { credentialId: string; subOrganizationId: string };

interface AuthContextProps {
  completePasskeyLogin: () => Promise<void>;
  user: UserObject;
  setUser: React.Dispatch<React.SetStateAction<UserObject>>;
  jwt: string;
  setJwt: React.Dispatch<React.SetStateAction<string>>;
  completeOTPLogin: (args: OTPAuthArgs) => Promise<void>;
  validateSession: () => Promise<null | boolean>;
  resetUser: () => void;
  /**
   * Sign in as a remembered account from its live email-code session, without a
   * prompt. False (nothing changed) when there is no such session; call it only
   * from the person's click on that account.
   */
  resumeAccount: (account: RememberedAccount) => Promise<boolean>;
  /** Sign this app out and open sign-in; the account's wallet session stays. */
  switchAccount: () => void;
  /**
   * Drop the user and any sign-up in progress and open the email screen on its
   * email form, not the chooser ("Use my email instead").
   */
  openEmailForm: () => void;
  /** Set by openEmailForm until the email screen has read it (clearEmailFormIntent). */
  emailFormIntent: boolean;
  clearEmailFormIntent: () => void;
  /**
   * Goes on from the passkey offer to where the email-code sign-in was going.
   * Runs that once; later calls do nothing.
   */
  continueAfterSignIn: () => void;
  /**
   * Pins the next passkey sign-in, for that account only, to the passkey that
   * "Sign in with a passkey" found, so its prompt goes straight to that
   * passkey. Used once; dropped by resetUser and switchAccount.
   */
  setPasskeyHint: (hint: PasskeyHint | null) => void;
  /**
   * The passkey failed and the person asked for a code instead
   * (PASSKEY_LOGIN_FAIL): that code sign-in offers a new passkey even within
   * 30 days of "Not now". Used by the next completed sign-in, whatever it is;
   * dropped by resetUser and switchAccount.
   */
  markPasskeyRecovery: () => void;
  /**
   * What the app asked of the sign-in (prompt, loginHint), until someone signs
   * in on this page; empty from then on, switchAccount included. Read it here,
   * not from the app's parameters.
   */
  accountRequest: AccountRequest;
  /** The sign-up in progress, if any. */
  signUpDraft: SignUpDraft | null;
  /** The sign-up sequence; screens reach it through useSignUp(). */
  signUp: SignUp;
}

/** What Sentry gets when a stored wallet session fails: fixed text, nothing from the caught error. */
const storedSessionError = () => new Error('Stored wallet session could not be used');

const AuthContext = createContext<AuthContextProps | undefined>(undefined);

//This will be set on account creation partially, and completed on wallet connection
const defaultUser: UserObject = {
  email: '',
  smartContractAddress: '0x',
  subOrganizationId: '',
  hasPasskey: false,
  walletAddress: '0x',
  emailVerified: false,
};

type FinalizeAuthenticationArgs = {
  /** The sign-in steps the caller already waited for, signer included. */
  steps: SignInSteps;
  stamper: TStamper;
  turnkeySessionData: TurnkeySessionData;
};

interface OTPAuthArgs {
  otpId: string;
  otpCode: string;
  /** An account that moved to v2 (it has a DID): otpId is its accounts v2 codeId. */
  v2?: boolean;
  /** v2 only: Turnkey's target for the code, which is sealed to it on this device. */
  encryptionTarget?: string;
}

// AuthProvider component to provide the context
export const AuthProvider = ({
  children,
}: {
  children: ReactNode;
}): React.JSX.Element => {
  const [user, setUser] = useState<UserObject>(defaultUser);
  const [jwt, setJwt] = useState<string>('');
  const { clientId, redirectUri, utm, prompt, loginHint } = useDevCredentials();
  const { setUiState, setError, entryState } = useUIManager();
  const { draft: signUpDraft, clearDraft, signUp } = useSignUpFlow({ setUser });

  // The app's prompt and loginHint are about the sign-in that opens this page.
  // Once someone has signed in here (a cached session used at the start
  // counts), they are spent for the rest of the page: "Use another account"
  // then offers every account and may resume one silently.
  const [signedInHere, setSignedInHere] = useState(false);
  if (jwt && !signedInHere) setSignedInHere(true);
  const accountRequest: AccountRequest = signedInHere ? {} : { prompt, loginHint };

  const passkeyOffer = usePasskeyOfferGate(setUiState);
  const passkeyHintRef = useRef<PasskeyHint | null>(null);
  const setPasskeyHint = (hint: PasskeyHint | null) => {
    passkeyHintRef.current = hint;
  };
  const passkeyRecovery = useRef(false);
  const markPasskeyRecovery = () => {
    passkeyRecovery.current = true;
  };

  const resetUser = () => {
    setUser(defaultUser);
    clearDraft();
    passkeyOffer.drop();
    passkeyHintRef.current = null;
    passkeyRecovery.current = false;
  };

  const [emailFormIntent, setEmailFormIntent] = useState(false);
  const openEmailForm = () => {
    resetUser();
    setError(null);
    setEmailFormIntent(true);
    setUiState(UiStates.EMAIL_INPUT);
  };
  const clearEmailFormIntent = () => setEmailFormIntent(false);

  /** Proves the stamper's key works and mints this app's token. */
  const authenticate = async (
    account: UserObject,
    steps: SignInSteps,
    stamper: TStamper,
  ) => {
    // The page has one signer, and it keeps the last account's sessions: a live
    // passkey session even skips the next prompt and signs as that account. So
    // every sign-in starts from a clean one, which the steps below set up again.
    steps.getKernelSigner().resetClient();
    if (!account.subOrganizationId) {
      throw new Error('User has not been initialized yet');
    }
    return steps.authenticateUser(
      clientId,
      redirectUri,
      account.subOrganizationId,
      stamper,
    );
  };

  /**
   * Signs this app in as the account once authenticate has succeeded, then
   * goes where the sign-in was going, or, with `offerPasskey`, shows the
   * passkey offer first, which goes there once it's answered.
   */
  const completeLogin = (
    account: UserObject,
    {
      accessToken,
      walletAddress,
      smartContractAddress,
      turnkeySessionExpiration,
    }: Awaited<ReturnType<typeof authenticate>>,
    turnkeySessionData: TurnkeySessionData,
    {
      offerPasskey = false,
      offerPhone = false,
    }: { offerPasskey?: boolean; offerPhone?: boolean } = {},
  ) => {
    const updatedUserObject: UserObject = {
      ...account,
      walletAddress,
      smartContractAddress,
    };
    // The account's credential IDs stay in memory.
    const { credentialIds, ...storedUser } = updatedUserObject;

    // Read before createSession remembers the account: a first sign-in on this
    // browser tells the accounts API, which decides whether to email the
    // account. A silent resume never does: it is of a remembered account (the
    // chooser lists only those, and keeps a wallet session only for them).
    const firstHere =
      signInNoticeEnabled() &&
      !getRememberedAccounts(null).some(
        (remembered) => remembered.email === account.email.trim().toLowerCase(),
      );

    passkeyOffer.drop();
    passkeyRecovery.current = false;
    setJwt(accessToken);
    setUser(updatedUserObject);

    createSession({
      clientId,
      jwt: accessToken,
      user: storedUser,
      turnkeySessionData: {
        ...turnkeySessionData,
        expiresAt: walletSessionEnd(turnkeySessionData, turnkeySessionExpiration),
      },
    });
    // A v2 share request from an app DID signs in with no token (signInSteps).
    if (firstHere && accessToken) sendSignInNotice(accessToken);

    const proceed = () =>
      handlePostAuthUIState({
        entryState,
        clientId,
        redirectUri,
        utm,
        setUiState,
        user: updatedUserObject,
        jwt: accessToken,
      });
    if (offerPasskey) passkeyOffer.hold(proceed);
    else if (offerPhone) passkeyOffer.hold(proceed, UiStates.PHONE_ADD);
    else proceed();
  };

  const loginToDIMO = async ({
    steps,
    stamper,
    turnkeySessionData,
  }: FinalizeAuthenticationArgs) => {
    const result = await authenticate(user, steps, stamper);
    completeLogin(user, result, turnkeySessionData);
  };

  const completePasskeyLogin = async () => {
    const steps = await signInStepsWithSigner();
    // The page's one passkey stamper is pinned only for this sign-in, and only
    // to this account's hinted passkey: a pin never outlives the call, so it
    // can't steer another account's prompt. The hint is used up either way.
    const hint = passkeyHintRef.current;
    passkeyHintRef.current = null;
    const { passkeyStamper } = steps;
    passkeyStamper.allowCredentials =
      hint && hint.subOrganizationId === user.subOrganizationId
        ? [{ id: base64UrlToBytes(hint.credentialId), type: 'public-key' }]
        : [];
    try {
      await loginToDIMO({
        steps,
        stamper: passkeyStamper,
        turnkeySessionData: { sessionType: 'passkey' },
      });
    } finally {
      passkeyStamper.allowCredentials = [];
    }
  };

  const completeOTPLogin = async (args: OTPAuthArgs) => {
    const steps = await signInStepsWithSigner();
    if (args.v2) {
      // codeSignIn loads only here. The session it opens is this page's own key
      // (an 'otp_session'), not a v1 bundle.
      const { v2CodeSession } = await import('../services/v2/codeSignIn');
      const { account, stamper, session } = await v2CodeSession(user, args, steps);
      setUser(account);
      const result = await authenticate(account, steps, stamper);
      // As for v1: the passkey offer first, the phone's when it isn't shown.
      const offerPasskey = await passkeyOffer.decide(account, {
        ignoreSnooze: passkeyRecovery.current,
      });
      const offerPhone = !offerPasskey && (await passkeyOffer.decidePhone(account));
      return completeLogin(account, result, session, { offerPasskey, offerPhone });
    }
    if (!user.email || !user.subOrganizationId) {
      throw new Error('User has not been initialized yet');
    }
    const keyPair = steps.generateP256KeyPair();
    const { credentialBundle } = await verifyOtp({
      email: user.email,
      otpCode: args.otpCode,
      otpId: args.otpId,
      key: keyPair.publicKeyUncompressed,
    });
    const apiKeyStamper = steps.getApiKeyStamper({
      credentialBundle,
      embeddedKey: keyPair.privateKey,
    });
    const result = await authenticate(user, steps, apiKeyStamper);
    // Only here: never after a passkey sign-in or a silent resume.
    const offerPasskey = await passkeyOffer.decide(user, {
      ignoreSnooze: passkeyRecovery.current,
    });
    // The passkey offer first; the phone's waits for another code sign-in.
    const offerPhone = !offerPasskey && (await passkeyOffer.decidePhone(user));
    completeLogin(
      user,
      result,
      { embeddedKey: keyPair.privateKey, credentialBundle, sessionType: 'api_key' },
      { offerPasskey, offerPhone },
    );
  };

  const checkSession = async () => {
    const { subOrganizationId } = user;
    if (!subOrganizationId) {
      setUiState(UiStates.EMAIL_INPUT);
      return null;
    }
    const turnkeySessionData = getWalletSession(subOrganizationId);
    if (!turnkeySessionData) {
      setUiState(UiStates.EMAIL_INPUT);
      return null;
    }
    // A returning session can open straight onto a signing screen, before the
    // kernel signer DevCredentialsContext started is ready.
    const steps = await signInStepsWithSigner();
    const signer = steps.getKernelSigner();
    // A signer still holding another account's session must not sign for this one.
    if (signer.subOrganizationId !== subOrganizationId) {
      signer.resetClient();
    }
    // A passkey session near its end (ACCOUNTS_V2_SENDS) is renewed below, now,
    // rather than by a prompt once a transaction is under way.
    if (
      signer.hasActiveSession() &&
      !(
        turnkeySessionData.sessionType === 'passkey' &&
        steps.passkeySessionEndsSoon(subOrganizationId)
      )
    ) {
      return true;
    }
    if (turnkeySessionData.sessionType === 'passkey') {
      const expiresAt = await steps.initializePasskey(subOrganizationId);
      setWalletSession(subOrganizationId, {
        sessionType: 'passkey',
        expiresAt,
      });
      return true;
    }
    if (turnkeySessionData.expiresAt < Date.now()) {
      clearWalletSession(subOrganizationId);
      setUiState(UiStates.OTP_INPUT);
      return null;
    }
    try {
      // A v1 code's bundle, or a v2 code session's own key.
      const apiKeyStamper = steps.getSessionKeyStamper(turnkeySessionData);
      await signer.openSessionWithApiStamper(subOrganizationId, apiKeyStamper);
    } catch {
      // Any failure of the key costs one more code; report that it happened so a
      // pattern shows. Never the caught error: a key that isn't valid hex is
      // quoted in its message.
      captureException(storedSessionError());
      // The key can't be read, or was revoked or expired elsewhere: a new code
      // is the way back in.
      clearWalletSession(subOrganizationId);
      setUiState(UiStates.OTP_INPUT);
      return null;
    }
    return true;
  };

  // One check at a time for an account: callers that overlap (a reload's
  // screens) share it, since a second would reset the signer under the first.
  const pendingCheck = useRef<{ sub: string; check: Promise<null | boolean> } | null>(
    null,
  );
  const validateSession = () => {
    const sub = user.subOrganizationId;
    if (pendingCheck.current && pendingCheck.current.sub === sub) {
      return pendingCheck.current.check;
    }
    const check = checkSession().finally(() => {
      if (pendingCheck.current?.check === check) pendingCheck.current = null;
    });
    pendingCheck.current = { sub, check };
    return check;
  };

  const resumeAccount = async (account: RememberedAccount) => {
    // The app wants a fresh sign-in: the person passes the passkey or code step.
    if (accountRequest.prompt === 'login') return false;
    const { subOrganizationId } = account;
    if (!subOrganizationId) return false;
    const session = getWalletSession(subOrganizationId);
    if (!isKeySession(session) || !(session.expiresAt > Date.now())) {
      return false;
    }
    const resumed: UserObject = {
      email: account.email,
      subOrganizationId,
      hasPasskey: account.hasPasskey ?? false,
      walletAddress: account.walletAddress ?? null,
      smartContractAddress: account.smartContractAddress ?? null,
      emailVerified: true,
    };
    const steps = await signInStepsWithSigner();
    // The stored session as it is, a v1 or a v2 code's; completeLogin sets its expiry again.
    const turnkeySessionData: TurnkeySessionData = session;
    let result: Awaited<ReturnType<typeof authenticate>>;
    try {
      const stamper = steps.getSessionKeyStamper(session);
      result = await authenticate(resumed, steps, stamper);
    } catch {
      // Only the key failing means "no silent sign-in". Report a fixed error, not
      // the caught one: its message can quote the stored key.
      captureException(storedSessionError());
      clearWalletSession(subOrganizationId);
      return false;
    }
    // Past this point the person is signed in: a failure here is not a failed resume.
    completeLogin(resumed, result, turnkeySessionData);
    return true;
  };

  const switchAccount = () => {
    clearSessionData(clientId);
    setJwt('');
    resetUser();
    setError(null);
    setUiState(UiStates.EMAIL_INPUT);
  };

  return (
    <AuthContext.Provider
      value={{
        completePasskeyLogin,
        user,
        setUser,
        jwt,
        setJwt,
        completeOTPLogin,
        validateSession,
        resetUser,
        resumeAccount,
        switchAccount,
        openEmailForm,
        emailFormIntent,
        clearEmailFormIntent,
        continueAfterSignIn: passkeyOffer.continueAfterSignIn,
        setPasskeyHint,
        markPasskeyRecovery,
        accountRequest,
        signUpDraft,
        signUp,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

// Hook to use the AuthContext
export const useAuthContext = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuthContext must be used within an AuthProvider');
  }
  return context;
};
