import React, { useEffect, useRef, useState } from 'react';
import debounce from 'lodash/debounce';
import { DevicePhoneMobileIcon, EnvelopeIcon } from '@heroicons/react/24/outline';

import { useUIManager } from '../../context/UIManagerContext';
import {
  AccountNeedsSupportError,
  requestV2Code,
  V2CodeError,
} from '../../services/v2/codeSignIn';
import { useAuthContext } from '../../context/AuthContext';
import { UiStates } from '../../enums';
import { usePasskeySignIn } from '../../hooks/usePasskeySignIn';
import { usePhoneProof } from '../../hooks/usePhoneProof';
import { message, translateText, useT, type Message } from '../../i18n';
import { ActionBar, Button, DoneHeader, ErrorBox, Notice, Screen } from '../ui';
import { CODE_LENGTH, CodeBoxes, hasNewDigit } from './CodeBoxes';
import { statusOf } from '../../utils/errorStatus';
import { canSignInWithPasskey } from '../../utils/passkeySignIn';
import { reportOnce } from '../../utils/reportOnce';

type Channel = 'email' | 'sms';

/**
 * accounts v2 sends a second code on the same channel no sooner than this. An
 * email asked for sooner (V2_EMAIL_CODE_MIN_INTERVAL_SECONDS) is never sent, and
 * the code already sent stops being the one the screen checks. A number gets one
 * text a minute, whoever asks: sooner, accounts answers with the code still
 * live and texts nothing.
 */
const V2_CODE_GAP_MS: Record<Channel, number> = { email: 30_000, sms: 60_000 };
/**
 * How long a code is checked before the ways out come back. The check goes on
 * (a deploy alone can take minutes) until the person takes one.
 */
const WAY_OUT_MS = 15_000;
const other = (channel: Channel): Channel => (channel === 'sms' ? 'email' : 'sms');

interface OtpInputProps {
  email: string;
}

// codeRejected: the code itself was wrong, so the boxes show as invalid; a
// code that couldn't be sent leaves them alone.
type OtpError = { message: Message; detail?: string; codeRejected?: boolean };

/** accounts' lock after too many codes or tries (429). */
const isLock = (err: unknown) => err instanceof V2CodeError && err.kind === 'locked';

export const OtpInput: React.FC<OtpInputProps> = ({ email: emailProp }) => {
  const t = useT();
  const { user, completeOTPLogin, resetUser } = useAuthContext();
  // Every code is accounts v2's (codeSignIn), which Turnkey's current flow
  // serves; otpId holds the v2 codeId. There is no lookup before it: a code for
  // an email with no account leads to sign-up (completeOTPLogin).
  // The account the code goes to (requestV2Code below); the email typed on the
  // sign-in screen only until an account is set.
  const email = user?.email || emailProp || '';
  const { setBusy, setError: setScreenError, setUiState } = useUIManager();
  const [digits, setDigits] = useState<string[]>(Array(CODE_LENGTH).fill(''));
  const [otpId, setOtpId] = useState('');
  // A v2 code's target (Turnkey's): the code is sealed to it on this device.
  const [encryptionTarget, setEncryptionTarget] = useState('');
  // The code to check went by text: not the same as `channel` once a send fails.
  const [texted, setTexted] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [slow, setSlow] = useState(false);
  const [error, setError] = useState<OtpError | null>(null);
  // Only DIMO support can sign this email in: nothing is offered again.
  const [needsSupport, setNeedsSupport] = useState(false);
  const [resent, setResent] = useState(false);
  // Where the code goes. Text needs a phone on the account: offered only to
  // an account known to have one (/me's hasPhone). Not where the phone isn't
  // known (an email just typed): accounts v2 answers the same whether or not
  // a text went out, so one the account has no phone for would never arrive.
  const [channel, setChannel] = useState<Channel>('email');
  const canText = user.hasPhone === true;
  // When each channel's last code went out, and a clock for the countdown.
  const [sentAt, setSentAt] = useState<Partial<Record<Channel, number>>>({});
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(tick);
  }, []);
  /** Seconds until a code on `via` can go out again. */
  const waitSeconds = (via: Channel) => {
    const at = sentAt[via];
    if (at === undefined) return 0;
    return Math.max(0, Math.ceil((at + V2_CODE_GAP_MS[via] - now) / 1000));
  };
  const withWait = (label: string, seconds: number) =>
    seconds > 0 ? `${label} · ${t('otp.in_seconds', { seconds })}` : label;

  // A passkey instead of the code: it finds its account, as "Sign in with a
  // passkey" does, and only one for this email signs in. Embedded too: the
  // browser may not remember the account there, and the iframe's `allow`
  // attribute decides whether the prompt works, as for PASSKEY_LOGIN.
  // Not for a phone number's email: only its code carries the number on.
  const phoneProof = usePhoneProof();
  const [forPhone] = useState(() => phoneProof.held() !== null);
  const passkeyOffered = canSignInWithPasskey() && !forPhone;
  const passkey = usePasskeySignIn({ active: passkeyOffered, email });
  useEffect(() => {
    if (passkey.error) setError({ message: passkey.error });
  }, [passkey.error]);

  // While a code is checked, Back and "Use another account" wait for the answer,
  // or for WAY_OUT_MS. Leaving ends the check, so two never sign in at once.
  const leaving = useRef<AbortController | null>(null);
  useEffect(() => () => leaving.current?.abort(), []);
  useEffect(() => {
    if (!verifying) return undefined;
    setBusy(true);
    const timer = setTimeout(() => {
      setBusy(false);
      setSlow(true);
    }, WAY_OUT_MS);
    return () => {
      clearTimeout(timer);
      setBusy(false);
      setSlow(false);
    };
  }, [verifying, setBusy]);

  const sendV2Code = async (isResend: boolean, via: Channel) => {
    const { codeId, encryptionTarget: target } = await requestV2Code(user.email, via);
    const at = Date.now();
    setSentAt((current) => ({ ...current, [via]: at }));
    setNow(at);
    setOtpId(codeId);
    setEncryptionTarget(target);
    setTexted(via === 'sms');
    setResent(isResend);
  };

  const sendOtpCode = async (isResend = false, via: Channel = channel) => {
    setError(null);
    try {
      await sendV2Code(isResend, via);
    } catch (err) {
      // Too many codes is the person's doing. Anything else may stop every
      // code going out: Sentry hears of it, with the status only.
      if (!isLock(err)) reportOnce('Code send failed', statusOf(err));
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
    const check = new AbortController();
    leaving.current = check;
    try {
      setVerifying(true);
      setError(null);
      await completeOTPLogin(
        { otpId, otpCode: code, encryptionTarget, ...(texted && { texted }) },
        check.signal,
      );
    } catch (err: unknown) {
      if (check.signal.aborted) return;
      // The code was right, and no code will do (reported where it was thrown).
      if (err instanceof AccountNeedsSupportError) {
        setNeedsSupport(true);
        setError({ message: message('create.error_support') });
        return;
      }
      // Only accounts' 401 says the code is wrong (or expired, or used).
      const wrongCode = err instanceof V2CodeError && err.kind === 'invalid';
      // A wrong or expired code, or a lock after too many, is the person's
      // doing. Anything else may fail every code sign-in: Sentry hears of it,
      // with the status only, as the error can quote the email or accounts'
      // answer.
      if (!wrongCode && !isLock(err)) {
        reportOnce('Code sign-in failed', statusOf(err));
      }
      // The code worked but the account couldn't be deployed: Verify tries
      // again with the same session, no new code needed.
      if (err instanceof Error && err.name === 'AccountNotDeployedError') {
        setError({ message: message('signin.error.not_ready') });
        return;
      }
      // Anything else (an outage, at /login/email or after it) says nothing of
      // the code: Verify tries the same one again, which accounts still takes.
      setError({
        message: message(
          wrongCode || isLock(err) ? 'otp.error.verify' : 'otp.error.try_again',
        ),
        detail: err instanceof Error ? err.message : undefined,
        // Only a wrong code marks the boxes; a lock or an outage doesn't.
        codeRejected: wrongCode,
      });
    } finally {
      setVerifying(false);
    }
  };

  const leave = () => {
    leaving.current?.abort();
    if (forPhone) {
      setUiState(UiStates.PHONE_EMAIL, { setBack: true, removeCurrent: true });
      return;
    }
    resetUser();
    setUiState(UiStates.EMAIL_INPUT);
  };

  const actions = needsSupport ? undefined : (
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
          {t('otp.body_sms')}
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

      {!needsSupport && (
        <>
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
        </>
      )}
      <Button
        variant="ghost"
        size="sm"
        className="self-start"
        // A code being verified signs in, or says why not, before another account starts.
        disabled={verifying && !slow}
        onClick={leave}
      >
        {t(forPhone ? 'otp.other_email' : 'signin.other_account')}
      </Button>
    </Screen>
  );
};
