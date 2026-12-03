import React, { useEffect, useState } from 'react';
import debounce from 'lodash/debounce';
import { DevicePhoneMobileIcon, EnvelopeIcon } from '@heroicons/react/24/outline';

import { useUIManager } from '../../context/UIManagerContext';
import { ACCOUNT_HAS_DID, sendOtp } from '../../services/accountsService';
import { requestV2Code, V2CodeError } from '../../services/v2/codeSignIn';
import { useAuthContext } from '../../context/AuthContext';
import { UiStates } from '../../enums';
import { usePasskeySignIn } from '../../hooks/usePasskeySignIn';
import { message, translateText, useT, type Message } from '../../i18n';
import { ActionBar, Button, DoneHeader, ErrorBox, Notice, Screen } from '../ui';
import { CODE_LENGTH, CodeBoxes, hasNewDigit } from './CodeBoxes';
import { passkeyFirstEnabled, smsSignInEnabled } from '../../utils/featureFlags';
import { isEmbed } from '../../utils/isEmbed';

type Channel = 'email' | 'sms';

/**
 * accounts v2 sends a second code on the same channel no sooner than this
 * (V2_EMAIL_CODE_MIN_INTERVAL_SECONDS): one asked for sooner is never sent,
 * and the code already sent stops being the one the screen checks.
 */
const V2_CODE_GAP_MS = 30_000;
const other = (channel: Channel): Channel => (channel === 'sms' ? 'email' : 'sms');

interface OtpInputProps {
  email: string;
}

// codeRejected: the code itself was wrong, so the boxes show as invalid; a
// code that couldn't be sent leaves them alone.
type OtpError = { message: Message; detail?: string; codeRejected?: boolean };

export const OtpInput: React.FC<OtpInputProps> = ({ email: emailProp }) => {
  const t = useT();
  const { user, completeOTPLogin, resetUser } = useAuthContext();
  // An account that moved to v2 (it has a DID) gets its code from accounts v2
  // (codeSignIn), and otpId holds the v2 codeId: one with no sub-org yet (the
  // email screen found it moved), or one v1 refuses with ACCOUNT_HAS_DID (a
  // session renewal, say, after a reload).
  const [v2, setV2] = useState(!user.subOrganizationId);
  // The account the code goes to (sendOtp below); the email typed on the
  // sign-in screen only until an account is set.
  const email = user?.email || emailProp || '';
  const { setError: setScreenError, setUiState } = useUIManager();
  const [digits, setDigits] = useState<string[]>(Array(CODE_LENGTH).fill(''));
  const [otpId, setOtpId] = useState('');
  // A v2 code's target (Turnkey's): the code is sealed to it on this device.
  const [encryptionTarget, setEncryptionTarget] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState<OtpError | null>(null);
  const [resent, setResent] = useState(false);
  // Where the code goes. Text needs the flag, and a phone on a v1 account; a
  // moved account's phone isn't known before sign-in, so it's always offered.
  const [channel, setChannel] = useState<Channel>('email');
  const canText = smsSignInEnabled() && (v2 || user.hasPhone === true);
  // When each channel's last v2 code went out, and a clock for the countdown.
  const [sentAt, setSentAt] = useState<Partial<Record<Channel, number>>>({});
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!v2) return;
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(tick);
  }, [v2]);
  /** Seconds until a v2 code on `via` can go out again; 0 on v1, which has no gap. */
  const waitSeconds = (via: Channel) => {
    const at = sentAt[via];
    if (!v2 || at === undefined) return 0;
    return Math.max(0, Math.ceil((at + V2_CODE_GAP_MS - now) / 1000));
  };
  const withWait = (label: string, seconds: number) =>
    seconds > 0 ? `${label} · ${t('otp.in_seconds', { seconds })}` : label;

  // A moved account has no email lookup, so the passkey names the account, as
  // "Sign in with a passkey" does; only one for this email signs in. Not
  // embedded: the embedding page may not allow the passkey prompt.
  const passkeyOffered =
    v2 && passkeyFirstEnabled() && !!window.PublicKeyCredential && !isEmbed();
  const passkey = usePasskeySignIn({ active: passkeyOffered, email });
  useEffect(() => {
    if (passkey.error) setError({ message: passkey.error });
  }, [passkey.error]);

  const sendV2Code = async (isResend: boolean, via: Channel) => {
    const { codeId, encryptionTarget: target } = await requestV2Code(user.email, via);
    const at = Date.now();
    setSentAt((current) => ({ ...current, [via]: at }));
    setNow(at);
    setOtpId(codeId);
    setEncryptionTarget(target);
    setResent(isResend);
  };

  const sendOtpCode = async (isResend = false, via: Channel = channel) => {
    setError(null);
    try {
      if (v2) return await sendV2Code(isResend, via);
      const send =
        via === 'sms' ? sendOtp(user.email, 'OTP_TYPE_SMS') : sendOtp(user.email);
      const result = await send.catch((err) => {
        if (err instanceof Error && err.message === ACCOUNT_HAS_DID) return null;
        throw err;
      });
      if (result === null) {
        setV2(true);
        return await sendV2Code(isResend, via);
      }
      if (!result.success) {
        setError({ message: message('otp.error.send'), detail: result.error });
        return;
      }
      setOtpId(result.data.otpId);
      setResent(isResend);
    } catch (err) {
      setError({
        message: message('otp.error.send'),
        detail: err instanceof Error ? err.message : undefined,
      });
    }
  };

  useEffect(() => {
    setScreenError(null);
    // We need to debounce this call because for some reason this component gets un-mounted
    // Which then leads to a double OTP send
    // Debouncing the function prevents this by canceling the first function call that happens before the component gets un-mounted
    const callback = debounce(() => {
      void sendOtpCode();
    }, 1000);
    callback();
    return () => {
      callback.cancel();
    };
    // eslint-disable-next-line
  }, []);

  // Typing a digit (or pasting a code) dismisses the last error.
  const changeDigits = (next: string[]) => {
    if (hasNewDigit(digits, next)) setError(null);
    setDigits(next);
  };

  const code = digits.join('');
  const complete = code.length === CODE_LENGTH;

  const handleSubmit = async () => {
    // A passkey attempt and a code never race each other to sign in.
    if (!complete || verifying || passkey.busy) return;
    try {
      setVerifying(true);
      setError(null);
      await completeOTPLogin({
        otpId,
        otpCode: code,
        ...(v2 && { v2, encryptionTarget }),
      });
    } catch (err: unknown) {
      setError({
        message: message('otp.error.verify'),
        detail: err instanceof Error ? err.message : undefined,
        // Only a wrong code marks the boxes; a lock or an outage doesn't.
        codeRejected: !(err instanceof V2CodeError) || err.kind === 'invalid',
      });
    } finally {
      setVerifying(false);
    }
  };

  const actions = (
    <ActionBar>
      <Button
        fullWidth
        onClick={handleSubmit}
        loading={verifying}
        loadingLabel={t('otp.verifying')}
        disabled={!complete || passkey.busy}
      >
        {t('otp.verify')}
      </Button>
    </ActionBar>
  );

  return (
    <Screen actions={actions}>
      {channel === 'sms' ? (
        <DoneHeader
          tone="ink"
          icon={<DevicePhoneMobileIcon className="size-[26px]" />}
          title={t('otp.title_sms')}
        >
          {/* A moved account's phone isn't known: only "if it has one". */}
          {v2 ? t('otp.body_sms_v2') : t('otp.body_sms')}
        </DoneHeader>
      ) : (
        <DoneHeader
          tone="ink"
          icon={<EnvelopeIcon className="size-[26px]" />}
          title={t('otp.title')}
        >
          {t('otp.body', { email })}
        </DoneHeader>
      )}

      {error && (
        <ErrorBox title={translateText(error.message, t)}>
          {error.detail && (
            <span className="text-label font-normal text-muted">
              {t('common.error_detail', { detail: error.detail })}
            </span>
          )}
        </ErrorBox>
      )}

      <CodeBoxes
        digits={digits}
        onDigitsChange={changeDigits}
        invalid={!!error?.codeRejected}
        onSubmit={handleSubmit}
      />

      {resent && <Notice tone="positive">{t('otp.resent')}</Notice>}
      <Button
        variant="ghost"
        size="sm"
        className="self-start"
        disabled={waitSeconds(channel) > 0}
        onClick={() => sendOtpCode(true)}
      >
        {withWait(t('otp.resend'), waitSeconds(channel))}
      </Button>
      {(canText || channel === 'sms') && (
        <Button
          variant="ghost"
          size="sm"
          className="self-start"
          disabled={waitSeconds(other(channel)) > 0}
          onClick={() => {
            const next = other(channel);
            setChannel(next);
            setDigits(Array(CODE_LENGTH).fill(''));
            void sendOtpCode(false, next);
          }}
        >
          {withWait(
            channel === 'sms' ? t('otp.email_instead') : t('otp.text_instead'),
            waitSeconds(other(channel)),
          )}
        </Button>
      )}
      {passkeyOffered && (
        <Button
          variant="ghost"
          size="sm"
          className="self-start"
          loading={passkey.busy}
          loadingLabel={t('signin.signing_in')}
          disabled={verifying}
          onClick={() => {
            setError(null);
            void passkey.signIn();
          }}
        >
          {t('otp.use_passkey')}
        </Button>
      )}
      <Button
        variant="ghost"
        size="sm"
        className="self-start"
        onClick={() => {
          resetUser();
          setUiState(UiStates.EMAIL_INPUT);
        }}
      >
        {t('signin.other_account')}
      </Button>
    </Screen>
  );
};
