/**
 * AuthContext.tsx
 *
 * This file provides the AuthContext and AuthProvider, which manage global authentication
 * state in the application. It can be used to store and access the user's authentication
 * status, user data, and login/logout functions across the entire application.
 *
 * Context: the signed-in user and JWT, and the sign-in steps the screens call
 * (a passkey or email-code login, creating an account), plus validateSession
 * for screens that sign. Every account call is to accounts v2: a code signs in
 * (or, for an email with no account, leads to sign-up), a passkey signs in with
 * Turnkey's STAMP_LOGIN against DIMO's parent organization, and the account is
 * read, deployed if need be, and told of the sign-in with the session opened.
 *
 * Usage:
 * Wrap the application or a part of it with the AuthProvider to make the authentication
 * state available across the app. Use the useAuthContext hook to access the authentication
 * state and functions.

 */

import { captureException } from '@sentry/react';
import React, { createContext, ReactNode, useContext, useRef, useState } from 'react';

import { stopIfLeft } from '../utils/stopIfLeft';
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
import { signInStepsWithSigner, type SignInSteps } from '../services/walletLoader';
// Types only: both modules load later, with the code screen and the wallet.
import type { KeySession, SignedUp } from '../services/v2/accountSession';
import type { CodeSession } from '../services/v2/codeSignIn';
import type { PhoneCodeArgs } from '../services/v2/phoneCode';
import { useSignUpFlow, type SignUp, type SignUpDraft } from '../hooks/useSignUpFlow';
import { usePasskeyOfferGate } from '../hooks/usePasskeyOfferGate';
import { usePhoneProof } from '../hooks/usePhoneProof';
import type { AccountRequest } from '../utils/loginPrompt';
import { sendSignInNotice } from '../services/signInNotice';

/** The account a passkey sign-in must be, when the screen knows it. */
export type ExpectedAccount = { subOrganizationId?: string; email?: string };

interface AuthContextProps {
  /**
   * Signs in the account being signed in (`user`) with its passkey: one prompt,
   * which `left` ends (see signInWithPasskeySession).
   */
  completePasskeyLogin: (left?: AbortSignal) => Promise<void>;
  /**
   * Finishes a passkey sign-in whose prompt has opened (startPasskeySession):
   * reads the account, refusing one that isn't `expected`, deploys it if need
   * be and signs in. Resolves with the account. `left`: aborted once the person
   * leaves the form it was asked on; it then signs nobody in, and rejects with
   * an AbortError.
   */
  signInWithPasskeySession: (
    session: Promise<KeySession>,
    expected?: ExpectedAccount,
    left?: AbortSignal,
  ) => Promise<UserObject>;
  user: UserObject;
  setUser: React.Dispatch<React.SetStateAction<UserObject>>;
  jwt: string;
  setJwt: React.Dispatch<React.SetStateAction<string>>;
  /**
   * Signs in with an emailed (or texted) code, or goes on to sign-up. `left`:
   * aborted once the person leaves the code's screen; it then signs nobody in,
   * and rejects with an AbortError.
   */
  completeOTPLogin: (args: OTPAuthArgs, left?: AbortSignal) => Promise<void>;
  /**
   * Signs in with a code texted to a number (PHONE_CODE): the account that has
   * it, or, when none does, on to the person's email with the number proven
   * (usePhoneProof). `flow`: the one the code was sent in; an answer that
   * comes once it's over changes nothing. `left`: as for completeOTPLogin; from
   * then on nothing more is sent either. Rejects as phoneCode does, or as a
   * deploy.
   */
  completePhoneLogin: (
    args: PhoneCodeArgs & { flow: number },
    left?: AbortSignal,
  ) => Promise<void>;
  /** Forgets the phone number typed or proven here: another sign-in goes on. */
  forgetPhone: () => void;
  /**
   * Opens the wallet session. Without one it goes to the sign-in screen itself and
   * answers null; `beforeSignIn` runs right before that, while this screen is still up.
   */
  validateSession: (beforeSignIn?: () => void) => Promise<null | boolean>;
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
   * Goes on from what a sign-in shows last (an offer, or adding a proven phone
   * number) to where it was going. Runs that once; later calls do nothing.
   */
  continueAfterSignIn: () => void;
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

interface OTPAuthArgs {
  /** The accounts v2 codeId (requestV2Code). */
  otpId: string;
  otpCode: string;
  /**
   * No longer read: every code is an accounts v2 code, whether or not the
   * account moved (Turnkey retires the v1 code flow). Kept so callers'
   * arguments stay as they were.
   */
  v2?: boolean;
  /** Turnkey's target for the code, which is sealed to it on this device. */
  encryptionTarget?: string;
  /** The code went to the account's phone ("Text me a code instead"). */
  texted?: boolean;
}

/** Turnkey's token for a stored session; only a v2 code's has one. */
const jwtOf = (session: TurnkeySessionData): string | undefined =>
  session.sessionType === 'otp_session' ? session.session : undefined;

// AuthProvider component to provide the context
export const AuthProvider = ({
  children,
}: {
  children: ReactNode;
}): React.JSX.Element => {
  const [user, setUser] = useState<UserObject>(defaultUser);
  const [jwt, setJwt] = useState<string>('');
  const { clientId, redirectUri, utm, prompt, loginHint } = useDevCredentials();
  const { setUiState, setError, entryState, setComponentData } = useUIManager();
  const {
    draft: signUpDraft,
    clearDraft,
    signUp,
  } = useSignUpFlow({
    setUser,
    // Declared below; called only once the account exists.
    completeSignUp: (created) => completeSignUp(created),
  });

  // The app's prompt and loginHint are about the sign-in that opens this page.
  // Once someone has signed in here (a cached session used at the start
  // counts), they are spent for the rest of the page: "Use another account"
  // then offers every account and may resume one silently.
  const [signedInHere, setSignedInHere] = useState(false);
  if (jwt && !signedInHere) setSignedInHere(true);
  const accountRequest: AccountRequest = signedInHere ? {} : { prompt, loginHint };

  const passkeyOffer = usePasskeyOfferGate(setUiState);
  const passkeyRecovery = useRef(false);
  // A code's session, kept until its sign-in is done: trying again after a
  // failure past the code (the deploy, the wallet) needs no new code.
  const codeLogin = useRef<{ codeId: string; login: CodeSession } | null>(null);
  const phoneProof = usePhoneProof();
  const markPasskeyRecovery = () => {
    passkeyRecovery.current = true;
  };

  // Another sign-in, or another person: the number is never theirs. What was
  // typed is in componentData, for Back to the number's form.
  const forgetPhone = () => {
    phoneProof.drop();
    setComponentData((data: { phoneCode?: unknown } | null) => {
      if (!data?.phoneCode) return data;
      const { phoneCode, ...rest } = data;
      return rest;
    });
  };

  const resetUser = () => {
    setUser(defaultUser);
    clearDraft();
    passkeyOffer.drop();
    passkeyRecovery.current = false;
    codeLogin.current = null;
    forgetPhone();
  };

  const [emailFormIntent, setEmailFormIntent] = useState(false);
  const openEmailForm = () => {
    resetUser();
    setError(null);
    setEmailFormIntent(true);
    setUiState(UiStates.EMAIL_INPUT);
  };
  const clearEmailFormIntent = () => setEmailFormIntent(false);

  /**
   * Proves the stamper's key works and mints this app's token. `passkeySub`:
   * the key is a passkey session's, which the passkey renews once it lapses.
   * `jwt`: Turnkey's token for the session, kept in memory beside its key.
   * `left`: it goes no further once that is aborted.
   */
  const authenticate = async (
    account: UserObject,
    steps: SignInSteps,
    stamper: TStamper,
    session: { passkeySub?: string; jwt?: string; left?: AbortSignal },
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
      session,
    );
  };

  /**
   * Whether a phone number proven on the way here is added next (PHONE_FINISH).
   * Its screen has to have loaded: a missing chunk never holds up someone who is
   * signed in, so the number is let go instead.
   */
  const phoneToFinish = async (): Promise<boolean> => {
    const proof = phoneProof.held();
    if (!proof) return false;
    if (await passkeyOffer.finishLoads()) return phoneProof.held() !== null;
    // Not one proven since, by someone who has left this sign-in.
    if (phoneProof.held() === proof) phoneProof.drop();
    return false;
  };

  /**
   * Signs this app in as the account once authenticate has succeeded, then
   * goes where the sign-in was going. One screen at most comes first, which goes
   * there once it's done: a proven phone number being added (`finishPhone`), or
   * the passkey's or the phone's offer. `noticeSession`: the Turnkey session the
   * sign-in opened, for the new-sign-in notice.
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
      finishPhone = false,
      offerPasskey = false,
      offerPhone = false,
      noticeSession,
    }: {
      finishPhone?: boolean;
      offerPasskey?: boolean;
      offerPhone?: boolean;
      noticeSession?: string;
    } = {},
  ) => {
    const updatedUserObject: UserObject = {
      ...account,
      walletAddress,
      smartContractAddress,
    };
    // The account's credential IDs stay in memory.
    const { credentialIds, ...storedUser } = updatedUserObject;

    // Read before createSession remembers the account: a first sign-in on this
    // browser tells accounts v2, which decides whether to email the account. A
    // silent resume never does: it is of a remembered account (the chooser
    // lists only those, and keeps a wallet session only for them).
    const firstHere = !getRememberedAccounts(null).some(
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
    if (firstHere && noticeSession) sendSignInNotice(noticeSession);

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
    if (finishPhone) passkeyOffer.hold(proceed, UiStates.PHONE_FINISH);
    else if (offerPasskey) passkeyOffer.hold(proceed);
    else if (offerPhone) passkeyOffer.hold(proceed, UiStates.PHONE_ADD);
    else proceed();
  };

  /**
   * Signs in with a session whose key this page holds and a passkey renews: a
   * passkey sign-in's, or a sign-up's (the account has the passkey it just
   * made). The account is deployed first if it isn't. The key stays in
   * memory: what is stored is the passkey marker, so a reload asks for the
   * passkey, as before. `signedUp`: a sign-up's, which carries a phone number
   * proven before it.
   */
  const signInWithKey = async (
    steps: SignInSteps,
    account: Parameters<SignInSteps['ensureDeployed']>[1] & {
      email: string;
      subOrganizationId: string;
      walletAddress: string;
      emailVerified: boolean;
      credentialIds?: string[];
      hasPhone?: boolean;
    },
    { key, session }: KeySession,
    { left, signedUp = false }: { left?: AbortSignal; signedUp?: boolean } = {},
  ): Promise<UserObject> => {
    await steps.ensureDeployed(session, account);
    stopIfLeft(left);
    const signedIn: UserObject = {
      email: account.email,
      subOrganizationId: account.subOrganizationId,
      // A passkey signed in, or the sign-up just made one.
      hasPasskey: true,
      walletAddress: account.walletAddress as `0x${string}`,
      smartContractAddress: null,
      emailVerified: account.emailVerified,
      ...(account.credentialIds && { credentialIds: account.credentialIds }),
      ...(account.hasPhone !== undefined && { hasPhone: account.hasPhone }),
    };
    setUser(signedIn);
    const result = await authenticate(signedIn, steps, steps.getKeyPairStamper(key), {
      passkeySub: signedIn.subOrganizationId,
      jwt: session,
    });
    stopIfLeft(left);
    const finishPhone = signedUp && (await phoneToFinish());
    completeLogin(
      signedIn,
      result,
      { sessionType: 'passkey' },
      { finishPhone, noticeSession: session },
    );
    return signedIn;
  };

  const signInWithPasskeySession = async (
    started: Promise<KeySession>,
    expected: ExpectedAccount = {},
    left?: AbortSignal,
  ): Promise<UserObject> => {
    // Before forgetPhone: the number may be of the sign-in that came after.
    stopIfLeft(left);
    forgetPhone();
    const keySession = await started;
    const steps = await signInStepsWithSigner();
    const account = await steps.passkeyAccount(keySession.session, expected);
    return signInWithKey(steps, account, keySession, { left });
  };

  const completePasskeyLogin = async (left?: AbortSignal) => {
    const steps = await signInStepsWithSigner();
    stopIfLeft(left);
    const { subOrganizationId, email, credentialIds } = user;
    // Pinned to the account's passkeys when they're known; otherwise the
    // browser offers them all and the account is checked after.
    const { session } = steps.startPasskeySession({
      allowCredentials: credentialIds ?? [],
      signal: left,
    });
    await signInWithPasskeySession(session, { subOrganizationId, email }, left);
  };

  /** A new account's first session (signUp.finish): deployed, then signed in. */
  const completeSignUp = async ({ account, ...keySession }: SignedUp) => {
    const steps = await signInStepsWithSigner();
    await signInWithKey(steps, account, keySession, { signedUp: true });
  };

  /**
   * Signs in with a code: the code is an accounts v2 code (Turnkey's current
   * flow), sealed on this device, and the session it opens is this page's own
   * key (an 'otp_session'). The account is read with it (GET /v2/me) and
   * deployed first if it isn't. A proven code for an email with no account
   * goes on to sign-up, which uses the same proof. With a phone number held, its
   * key seals the code and becomes the session's: one key for the whole sign-in.
   */
  const completeOTPLogin = async (args: OTPAuthArgs, left?: AbortSignal) => {
    const steps = await signInStepsWithSigner();
    // codeSignIn loads only here.
    const { v2CodeSession, NoAccountForEmailError } =
      await import('../services/v2/codeSignIn');
    stopIfLeft(left);
    let login = codeLogin.current?.codeId === args.otpId ? codeLogin.current.login : null;
    if (!login) {
      try {
        login = await v2CodeSession(user, args, steps, phoneProof.held()?.sessionKey);
      } catch (error) {
        stopIfLeft(left);
        if (!(error instanceof NoAccountForEmailError)) throw error;
        signUp.begin(user.email, args.otpId);
        return;
      }
      stopIfLeft(left);
      codeLogin.current = { codeId: args.otpId, login };
    }
    await signInWithCode(steps, login, { left, told: args.texted });
  };

  /**
   * From the session a code opened to signed in. `texted`: the person signed in
   * with a number, so there is none to offer. `told`: the code was a text, and
   * accounts tells the account of such a sign-in itself. `left`: aborted once
   * the person leaves the code's screen; nobody is signed in then, and a wallet
   * session already open ends at once, before another sign-in can start.
   */
  const signInWithCode = async (
    steps: SignInSteps,
    { account: opened, stamper, session }: CodeSession,
    {
      texted = false,
      told = texted,
      left,
    }: { texted?: boolean; told?: boolean; left?: AbortSignal } = {},
  ) => {
    stopIfLeft(left);
    setUser(opened);
    const me = await steps.readAccount(session.session, left);
    stopIfLeft(left);
    await steps.ensureDeployed(session.session, me, left);
    stopIfLeft(left);
    // The login itself doesn't say whether the account can sign in by text.
    const account = { ...opened, hasPhone: me.hasPhone ?? opened.hasPhone };
    const endSession = () => steps.getKernelSigner().resetClient();
    left?.addEventListener('abort', endSession);
    try {
      const result = await authenticate(account, steps, stamper, {
        jwt: session.session,
        ...(left && { left }),
      });
      stopIfLeft(left);
      // A number proven on the way comes first, and alone.
      const finishPhone = await phoneToFinish();
      stopIfLeft(left);
      // Only here: never after a passkey sign-in or a silent resume. The passkey
      // offer first; the phone's waits for another code sign-in. After a texted
      // code, only an account with no passkey at all is offered one.
      const offerPasskey =
        !finishPhone &&
        !(texted && account.hasPasskey) &&
        (await passkeyOffer.decide(account, { ignoreSnooze: passkeyRecovery.current }));
      stopIfLeft(left);
      const offerPhone =
        !finishPhone &&
        !offerPasskey &&
        !texted &&
        // There the page itself offers it.
        entryState !== UiStates.PHONE_NUMBER &&
        (await passkeyOffer.decidePhone(account));
      stopIfLeft(left);
      codeLogin.current = null;
      completeLogin(account, result, session, {
        finishPhone,
        offerPasskey,
        offerPhone,
        noticeSession: told ? undefined : session.session,
      });
    } finally {
      // Signed in: the code's screen going away ends nothing any more.
      left?.removeEventListener('abort', endSession);
    }
  };

  /**
   * As completeOTPLogin, for a code texted to a number. A number on no account
   * keeps its proof, in memory only, and asks for the email.
   */
  const completePhoneLogin = async (
    { flow, ...args }: PhoneCodeArgs & { flow: number },
    left?: AbortSignal,
  ) => {
    const steps = await signInStepsWithSigner();
    stopIfLeft(left);
    let login =
      codeLogin.current?.codeId === args.codeId ? codeLogin.current.login : null;
    if (!login) {
      const { phoneCodeSession } = await import('../services/v2/phoneCode');
      const opened = await phoneCodeSession(args, steps, left);
      stopIfLeft(left);
      // Another sign-in started meanwhile: only that one goes on. Leaving the
      // code's screen for one ends this, and a passkey ends with its form.
      if (!phoneProof.isCurrent(flow)) return;
      if ('proof' in opened) {
        phoneProof.hold(flow, opened.proof);
        // Back from the email leads to the number: this code is done with.
        setUiState(UiStates.PHONE_EMAIL, { setBack: true, removeCurrent: true });
        return;
      }
      login = opened;
      codeLogin.current = { codeId: args.codeId, login };
    }
    await signInWithCode(steps, login, { texted: true, left });
  };

  const checkSession = async (toSignIn: (screen: UiStates) => void) => {
    const { subOrganizationId } = user;
    if (!subOrganizationId) {
      toSignIn(UiStates.EMAIL_INPUT);
      return null;
    }
    const turnkeySessionData = getWalletSession(subOrganizationId);
    if (!turnkeySessionData) {
      toSignIn(UiStates.EMAIL_INPUT);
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
    // A passkey session near its end is renewed below, now,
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
      toSignIn(UiStates.OTP_INPUT);
      return null;
    }
    try {
      // A v1 code's bundle, or a v2 code session's own key.
      const apiKeyStamper = steps.getSessionKeyStamper(turnkeySessionData);
      await signer.openSessionWithApiStamper(
        subOrganizationId,
        apiKeyStamper,
        null,
        jwtOf(turnkeySessionData),
      );
    } catch {
      // Any failure of the key costs one more code; report that it happened so a
      // pattern shows. Never the caught error: a key that isn't valid hex is
      // quoted in its message.
      captureException(storedSessionError());
      // The key can't be read, or was revoked or expired elsewhere: a new code
      // is the way back in.
      clearWalletSession(subOrganizationId);
      toSignIn(UiStates.OTP_INPUT);
      return null;
    }
    return true;
  };

  // One check at a time for an account: callers that overlap (a reload's
  // screens) share it, since a second would reset the signer under the first.
  const pendingCheck = useRef<{
    sub: string;
    check: Promise<null | boolean>;
    beforeSignIn: (() => void)[];
  } | null>(null);
  const validateSession = (beforeSignIn?: () => void) => {
    const sub = user.subOrganizationId;
    if (pendingCheck.current && pendingCheck.current.sub === sub) {
      if (beforeSignIn) pendingCheck.current.beforeSignIn.push(beforeSignIn);
      return pendingCheck.current.check;
    }
    const callers = beforeSignIn ? [beforeSignIn] : [];
    const check = checkSession((screen) => {
      callers.forEach((call) => call());
      setUiState(screen);
    }).finally(() => {
      if (pendingCheck.current?.check === check) pendingCheck.current = null;
    });
    pendingCheck.current = { sub, check, beforeSignIn: callers };
    return check;
  };

  const resumeAccount = async (account: RememberedAccount) => {
    // Picked, whether or not it can sign in silently.
    forgetPhone();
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
      result = await authenticate(resumed, steps, stamper, { jwt: jwtOf(session) });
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
        signInWithPasskeySession,
        user,
        setUser,
        jwt,
        setJwt,
        completeOTPLogin,
        completePhoneLogin,
        forgetPhone,
        validateSession,
        resetUser,
        resumeAccount,
        switchAccount,
        openEmailForm,
        emailFormIntent,
        clearEmailFormIntent,
        continueAfterSignIn: passkeyOffer.continueAfterSignIn,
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
