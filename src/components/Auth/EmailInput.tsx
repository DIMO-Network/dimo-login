import React, { Suspense, useEffect, useRef, useState } from 'react';
import { KeyIcon, XMarkIcon } from '@heroicons/react/24/outline';
import { captureException } from '@sentry/react';

import { ErrorMessage } from '../Shared/ErrorMessage';
import { Loader, UIManagerLoaderWrapper } from '../Shared/Loader';
import { LegalNotice } from '../Shared/LegalNotice';
import SSOButton from '../Shared/SSOButton';
import { AppleIcon, GoogleIcon } from '../Icons';
import { Button, Screen, ScreenHeader, TextField } from '../ui';
import {
  forgetAccount,
  getRememberedAccounts,
  rememberSignInWith,
  signInWith,
} from '../../services/accountStore';
import type { RememberedAccount } from '../../services/accountStore';
import { useAuthContext } from '../../context/AuthContext';
import { useDevCredentials } from '../../context/DevCredentialsContext';
import { useUIManager } from '../../context/UIManagerContext';
import { usePasskeyAutofill } from '../../hooks/usePasskeyAutofill';
import { usePasskeySignIn } from '../../hooks/usePasskeySignIn';
import { usePhoneLink } from '../../hooks/usePhoneLink';
import { usePhoneProof } from '../../hooks/usePhoneProof';
import { UiStates } from '../../enums';
import { PhoneInput } from '../../screens';
import { passkeySignInOffered } from '../../utils/passkeySignIn';
import { decodeJwt } from '../../utils/jwtUtils';
import { sendErrorToParent } from '../../utils/errorUtils';
import { normalizeEmail, validateEmail } from '../../utils/emailUtils';
import { getRedirectHost } from '../../utils/urlHelpers';
import { AuthProvider, getOAuthRedirectUri } from '../../utils/authUrls';
import { getKeyboardEventListener, getSignInTitle } from '../../utils/uiUtils';
import { useOAuthCodeExchange } from '../../hooks/useOAuthCodeExchange';
import { useConstructOAuthUrl } from '../../hooks/useConstructOAuthUrl';
import { useGoToLoginOrSignUp } from '../../hooks/useGoToLoginOrSignUp';
import { message, translateText, useT, type Message } from '../../i18n';

interface EmailInputProps {
  onSubmit: (email: string) => void;
}

/**
 * The chooser ignores clicks on its accounts this long after it appears, so a
 * popup opened under a rapid click can't take that click as a choice.
 */
export const CHOOSER_ARM_MS = 500;

const OrDivider = ({ label }: { label: string }) => (
  <div className="flex items-center gap-3 text-label font-normal text-muted">
    <span className="h-px flex-1 bg-outline" aria-hidden="true" />
    {label}
    <span className="h-px flex-1 bg-outline" aria-hidden="true" />
  </div>
);

/**
 * Sign in: an email, Google / Apple (which only give the email), or a passkey.
 * In the US and Canada one link swaps the email's field for a phone number's
 * (PHONE_INPUT, the same screen): the rest stays as it is.
 * Accounts used on this device before are offered first, to choose from (or
 * forget, or step past). Nothing is shared with the app here: the email is
 * asked for after sign-in, with the rest of the app's request (see
 * utils/emailRequest.ts). Cancel goes back to the app signed out: it hears an
 * error and gets no token.
 */
export const EmailInput: React.FC<EmailInputProps> = ({ onSubmit }) => {
  const t = useT();
  const { clientId, devLicenseAlias, oemBrand, redirectUri, utm } = useDevCredentials();
  const brandName = oemBrand?.name || devLicenseAlias || undefined;
  const appName = brandName || t('common.app_developer_fallback');
  const { error, setError, altTitle, setLoadingState, setUiState, uiState } =
    useUIManager();
  const byPhone = uiState === UiStates.PHONE_INPUT;
  const [fieldError, setFieldError] = useState<Message | null>(null);
  const {
    resumeAccount,
    accountRequest: { loginHint },
    emailFormIntent,
    clearEmailFormIntent,
    openEmailForm,
    forgetPhone,
  } = useAuthContext();
  const phoneProof = usePhoneProof();
  const [accounts, setAccounts] = useState<RememberedAccount[]>(() =>
    getRememberedAccounts(clientId),
  );
  // The app's hint narrows the chooser to that account when it's remembered
  // (and "Use another account" then means a different one, so an empty field).
  // Otherwise the hint is the email to start from. It never signs anyone in.
  // Both emails are lowercase: the hint is normalised, the stored list too.
  const hintedAccount = loginHint
    ? accounts.find((account) => account.email === loginHint)
    : undefined;
  const [email, setEmail] = useState(loginHint && !hintedAccount ? loginHint : '');
  // "Use my email instead" opens the email form rather than the chooser, once.
  const [otherAccount, setOtherAccount] = useState(
    emailFormIntent || (Boolean(loginHint) && !hintedAccount),
  );
  // The person swapped the field here, so they go on typing in the new one.
  const [swapped, setSwapped] = useState(false);
  // A code is being texted: the passkey waits, as the text does for a passkey.
  const [texting, setTexting] = useState(false);
  const armed = useRef(false);
  const passkeyFirst = passkeySignInOffered();
  // "Sign in with a passkey" running: one at a time, a double click included.
  const passkeyPrompt = useRef(false);
  const constructOAuthUrl = useConstructOAuthUrl();
  const goToLoginOrSignUp = useGoToLoginOrSignUp();

  useEffect(() => {
    const timer = setTimeout(() => {
      armed.current = true;
    }, CHOOSER_ARM_MS);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (emailFormIntent) clearEmailFormIntent();
  }, [emailFormIntent, clearEmailFormIntent]);

  // Back at the start, by whatever way: a number proven before is over. What
  // was typed stays, to be corrected.
  useEffect(() => {
    if (uiState !== UiStates.PHONE_EMAIL) phoneProof.drop();
  }, [uiState, phoneProof]);

  const handleSuccessfulEmailSubmission = async (email: string) => {
    // A browser takes one passkey request at a time, and the next screen may
    // open one: the field's ends first.
    autofill.abort();
    try {
      // An earlier attempt's error would otherwise follow onto the next screen.
      setError(null);
      setLoadingState(true, message('signin.signing_in'), false);
      onSubmit(email);
      goToLoginOrSignUp(email);
    } catch (err) {
      captureException(err);
      setError(message('signin.error.details'));
    } finally {
      setLoadingState(false);
      // Still on the form when it failed: the field waits for a passkey again.
      autofill.restart();
    }
  };

  const handleEmailInputSubmit = async () => {
    const emailToUse = normalizeEmail(email);
    const validationError = validateEmail(emailToUse);
    if (validationError) {
      return setFieldError(validationError);
    }
    await handleSuccessfulEmailSubmission(emailToUse);
  };

  // Only a click on the account signs it in silently. When its session can't
  // be resumed the usual passkey / code step takes over.
  const handleChooseAccount = async (account: RememberedAccount) => {
    if (!armed.current) return;
    // The screens after this one name this account, even if it resumes now and
    // its key runs out later.
    onSubmit(account.email);
    try {
      setError(null);
      setLoadingState(true, message('signin.signing_in'), false);
      if (await resumeAccount(account)) return setLoadingState(false);
    } catch (err) {
      captureException(err);
      setError(message('signin.error.details'));
      return setLoadingState(false);
    }
    await handleSuccessfulEmailSubmission(account.email);
  };

  const handleRemoveAccount = (account: RememberedAccount) => {
    if (!armed.current) return;
    forgetAccount(account.email);
    setAccounts(getRememberedAccounts(clientId));
  };

  // "Sign in with a passkey": the passkey finds the account (usePasskeySignIn).
  // The field's passkey request ends first (a browser takes one at a time),
  // without awaiting anything, so the prompt still opens inside the click.
  const handlePasskeySignIn = async () => {
    if (passkeyPrompt.current || texting) return;
    passkeyPrompt.current = true;
    setError(null);
    autofill.abort();
    try {
      await passkey.signIn();
    } finally {
      passkeyPrompt.current = false;
      autofill.restart();
    }
  };

  const handleCancel = () => {
    forgetPhone();
    sendErrorToParent('User cancelled sign-in', redirectUri, utm, setUiState);
  };

  const handleProviderAuth = (provider: AuthProvider) => {
    const url = constructOAuthUrl(provider);
    if (!url) return setError(message('signin.error.storage'));
    autofill.abort();
    forgetPhone();
    window.location.href = url;
  };

  // Google and Apple only give the email, which goes on as a typed one does
  // (its code proves it). One they say isn't verified isn't taken.
  const handleToken = async (token: string) => {
    const decodedJwt = decodeJwt(token);
    if (!decodedJwt?.email) {
      return setError(message('signin.error.no_email'));
    }
    if (decodedJwt.email_verified !== true) {
      return setError(message('signin.error.email_unverified'));
    }
    setEmail(decodedJwt.email);
    await handleSuccessfulEmailSubmission(decodedJwt.email);
  };

  const { isExchanging } = useOAuthCodeExchange({
    clientId: 'login-with-dimo',
    redirectUri: getOAuthRedirectUri(),
    onSuccess: (token) => handleToken(token),
    onFailure: (reason) => {
      // The provider's reason is for developers; the user gets what to do.
      console.error('OAuth code exchange failed:', reason);
      setError(message('signin.error.oauth'));
    },
  });

  // Opening on the number when that was the last way chosen here, unless
  // something else says who is signing in, or how.
  const phone = usePhoneLink(
    uiState === UiStates.EMAIL_INPUT &&
      signInWith() === 'phone' &&
      accounts.length === 0 &&
      !loginHint &&
      !emailFormIntent &&
      !isExchanging,
  );
  const showPhone = () => {
    rememberSignInWith('phone');
    setError(null);
    setFieldError(null);
    setSwapped(true);
    setUiState(UiStates.PHONE_INPUT);
  };
  const showEmail = () => {
    rememberSignInWith('email');
    setSwapped(true);
    setOtherAccount(true);
    openEmailForm();
  };

  const showAccounts = () => {
    forgetPhone();
    setOtherAccount(false);
    if (byPhone) setUiState(UiStates.EMAIL_INPUT);
  };

  const choosing = accounts.length > 0 && !otherAccount && !byPhone;
  // While a form shows: the button's steps are kept loaded, and the email's
  // field offers the device's passkeys in its autofill list.
  const passkeyActive = passkeyFirst && !choosing && !isExchanging;
  const passkey = usePasskeySignIn({ active: passkeyActive, onSubmit });
  const autofill = usePasskeyAutofill({
    active: passkeyActive && !byPhone && !phone.opening,
    onSession: (session) => {
      setError(null);
      return passkey.continueWith(session);
    },
  });
  // The passkey's errors show where the screen's others do.
  useEffect(() => {
    if (passkey.error) setError(passkey.error);
  }, [passkey.error, setError]);

  if (isExchanging) {
    return <Loader message={message('signin.signing_in')} />;
  }
  if (phone.opening) return <Loader />;

  const title = choosing
    ? t('signin.choose_title')
    : getSignInTitle(devLicenseAlias, {
        altTitle: Boolean(altTitle),
        brandName: oemBrand?.name ?? null,
      });
  // The default title names DIMO; this line names the app it leads to.
  const showSubtitle = choosing || (!altTitle && !oemBrand?.name);

  return (
    <UIManagerLoaderWrapper>
      <Screen>
        <ScreenHeader
          title={title}
          subtitle={showSubtitle ? t('signin.subtitle', { appName }) : undefined}
          host={getRedirectHost(redirectUri)}
        />
        {error && <ErrorMessage message={error} />}

        {choosing ? (
          <div className="flex flex-col gap-2">
            {(hintedAccount ? [hintedAccount] : accounts).map((account) => (
              <div key={account.email} className="flex items-center gap-1">
                <Button
                  variant="secondary"
                  className="min-w-0 flex-1"
                  onClick={() => handleChooseAccount(account)}
                >
                  <span className="min-w-0 truncate">
                    {t('signin.continue_as', { email: account.email })}
                  </span>
                </Button>
                {/* Named by hidden text, not aria-label: Sentry's click
                    breadcrumbs record aria-label, and this one holds the email. */}
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => handleRemoveAccount(account)}
                >
                  <XMarkIcon className="size-5" aria-hidden="true" />
                  <span className="sr-only">
                    {t('signin.remove_account', { email: account.email })}
                  </span>
                </Button>
              </div>
            ))}
            <Button variant="ghost" fullWidth onClick={() => setOtherAccount(true)}>
              {t('signin.other_account')}
            </Button>
          </div>
        ) : (
          <>
            {byPhone ? (
              <Suspense fallback={<Loader />}>
                <PhoneInput
                  onUseEmail={showEmail}
                  focusField={swapped}
                  blocked={passkey.busy}
                  onSending={setTexting}
                />
              </Suspense>
            ) : (
              <>
                <TextField
                  label={t('signin.email_label')}
                  action={
                    phone.offered
                      ? { label: t('signin.use_phone'), onClick: showPhone }
                      : undefined
                  }
                  // eslint-disable-next-line jsx-a11y/no-autofocus -- where the person's click led
                  autoFocus={swapped}
                  type="email"
                  inputMode="email"
                  autoComplete={autofill.enabled ? 'email webauthn' : 'email'}
                  onFocus={autofill.refresh}
                  autoCapitalize="none"
                  spellCheck={false}
                  placeholder={t('signin.email_placeholder')}
                  value={email}
                  onValueChange={(value) => {
                    setEmail(value);
                    setFieldError(null);
                  }}
                  onKeyDown={getKeyboardEventListener('Enter', handleEmailInputSubmit)}
                  error={fieldError ? translateText(fieldError, t) : undefined}
                />
                <Button fullWidth onClick={handleEmailInputSubmit}>
                  {t('signin.continue')}
                </Button>
              </>
            )}
            <OrDivider label={t('signin.or')} />
            <div className="flex flex-col gap-2">
              <SSOButton
                onClick={() => handleProviderAuth(AuthProvider.GOOGLE)}
                icon={<GoogleIcon />}
                text={t('signin.google')}
              />
              <SSOButton
                onClick={() => handleProviderAuth(AuthProvider.APPLE)}
                icon={<AppleIcon />}
                text={t('signin.apple')}
              />
              {passkeyFirst && (
                <SSOButton
                  onClick={handlePasskeySignIn}
                  icon={<KeyIcon className="size-5" aria-hidden="true" />}
                  text={t('signin.passkey')}
                  disabled={texting}
                />
              )}
            </div>
            {accounts.length > 0 && (
              <Button variant="ghost" fullWidth onClick={showAccounts}>
                {t('signin.back_to_accounts')}
              </Button>
            )}
          </>
        )}

        <Button variant="ghost" fullWidth onClick={handleCancel}>
          {t('common.cancel')}
        </Button>

        <LegalNotice />
      </Screen>
    </UIManagerLoaderWrapper>
  );
};
