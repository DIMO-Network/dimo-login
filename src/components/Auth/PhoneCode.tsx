import React, { useEffect, useState } from 'react';
import { DevicePhoneMobileIcon } from '@heroicons/react/24/outline';

import { useAuthContext } from '../../context/AuthContext';
import { useUIManager } from '../../context/UIManagerContext';
import { UiStates } from '../../enums';
import { useT } from '../../i18n';
import { rememberSignInWith } from '../../services/accountStore';
import { AccountNeedsSupportError } from '../../services/v2/codeSignIn';
import {
  PhoneCodeError,
  sendPhoneCode,
  type SentPhoneCode,
} from '../../services/v2/phoneCode';
import { statusOf } from '../../utils/errorStatus';
import { formatUsPhone } from '../../utils/phoneNumber';
import { reportOnce } from '../../utils/reportOnce';
import { ActionBar, Button, buttonClassName, DoneHeader, Notice, Screen } from '../ui';
import { cn } from '../ui/cn';
import { CODE_LENGTH, CodeBoxes, hasNewDigit } from './CodeBoxes';
import { PhoneErrorBox, SEND_ERRORS, type PhoneErrorCopy } from './PhoneErrorBox';
import type { PhoneCodeData } from './PhoneInput';

/** accounts texts a number at most once a minute. */
const RESEND_GAP_MS = 60_000;
/** Wrong tries a code takes. accounts answers a used-up code as it does a wrong one. */
const TRIES = 3;
const SUPPORT_LINK = 'mailto:support@dimo.org';

const ERRORS = {
  ...SEND_ERRORS,
  locked: ['otp.error.locked', 'otp.error.locked_next'],
  code: ['otp.error.verify'],
  used: ['otp.error.used', 'otp.error.used_next'],
  unavailable: ['otp.error.try_again'],
  not_ready: ['signin.error.not_ready'],
  support: ['otp.error.support', 'otp.error.support_next'],
} satisfies Record<string, PhoneErrorCopy>;
type Failure = { kind: keyof typeof ERRORS; retryAfterSeconds?: number };

/** Why Verify or a new code failed. What phoneCode didn't report itself is reported, status only. */
const failureOf = (error: unknown): Failure => {
  if (error instanceof PhoneCodeError) {
    const { kind, retryAfterSeconds } = error;
    // A number that already got a code is whole, and from here.
    return kind === 'number' || kind === 'country'
      ? { kind: 'off' }
      : { kind, retryAfterSeconds };
  }
  if (error instanceof AccountNeedsSupportError) return { kind: 'support' };
  reportOnce('Phone sign-in failed', statusOf(error));
  return {
    kind:
      error instanceof Error && error.name === 'AccountNotDeployedError'
        ? 'not_ready'
        : 'unavailable',
  };
};

/**
 * The code texted to the number typed on PHONE_INPUT. A right one signs in to
 * the account that has the number, as an emailed code does, or leads to the
 * email when no account has it (completePhoneLogin). The number and the code's
 * ID come in componentData; nothing of them is stored or told to the app.
 */
export const PhoneCode: React.FC = () => {
  const t = useT();
  const { completePhoneLogin, openEmailForm, resetUser } = useAuthContext();
  const { componentData, setBusy, setComponentData, setUiState } = useUIManager();
  const [first] = useState<PhoneCodeData | undefined>(componentData?.phoneCode);
  const [sent, setSent] = useState<SentPhoneCode | undefined>(first);
  const [digits, setDigits] = useState<string[]>(Array(CODE_LENGTH).fill(''));
  const [wrongTries, setWrongTries] = useState(0);
  const [verifying, setVerifying] = useState(false);
  const [sending, setSending] = useState(false);
  const [resent, setResent] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(tick);
  }, []);
  useEffect(() => {
    if (!sent) setUiState(UiStates.PHONE_INPUT);
  }, [sent, setUiState]);

  if (!first || !sent) return null;

  const used = wrongTries >= TRIES;
  const code = digits.join('');
  // Not while a new code is on its way: the old one failing would cost the new one a try.
  const ready = code.length === CODE_LENGTH && !used && !verifying && !sending;
  const wait = Math.max(0, Math.ceil((sent.sentAt + RESEND_GAP_MS - now) / 1000));
  const shownFailure: Failure | null = used ? { kind: 'used' } : failure;

  const verify = async () => {
    if (!ready) return;
    setVerifying(true);
    setBusy(true);
    setFailure(null);
    setResent(false);
    try {
      const { phone, codeId, encryptionTarget } = sent;
      // A new code is still the same person's try: the flow of the first.
      const { flow } = first;
      await completePhoneLogin({ phone, codeId, code, encryptionTarget, flow });
    } catch (error) {
      const next = failureOf(error);
      if (next.kind === 'code') setWrongTries((tries) => tries + 1);
      setFailure(next);
    } finally {
      setVerifying(false);
      setBusy(false);
    }
  };

  const resend = async () => {
    setSending(true);
    setFailure(null);
    setResent(false);
    try {
      const next = await sendPhoneCode(sent.phone);
      setSent(next);
      setNow(next.sentAt);
      setDigits(Array(CODE_LENGTH).fill(''));
      setWrongTries(0);
      setResent(true);
    } catch (error) {
      setFailure(failureOf(error));
    } finally {
      setSending(false);
    }
  };

  const anotherNumber = () => {
    resetUser();
    // The one reset that keeps the number typed: it's to be corrected.
    setComponentData(componentData);
    setUiState(UiStates.PHONE_INPUT);
  };
  const emailInstead = () => {
    rememberSignInWith('email');
    openEmailForm();
  };

  const needsSupport = shownFailure?.kind === 'support';
  const actions = (
    <ActionBar>
      {needsSupport ? (
        <a className={cn(buttonClassName(), 'w-full')} href={SUPPORT_LINK}>
          {t('otp.contact_support')}
        </a>
      ) : (
        <Button
          fullWidth
          onClick={verify}
          loading={verifying}
          loadingLabel={t('otp.verifying')}
          disabled={!ready}
        >
          {t('otp.verify')}
        </Button>
      )}
    </ActionBar>
  );

  return (
    <Screen actions={actions}>
      <DoneHeader
        tone="ink"
        icon={<DevicePhoneMobileIcon className="size-[26px]" />}
        title={t('otp.title_sms')}
      >
        {t('otp.body_phone', { phone: formatUsPhone(sent.phone) })}
      </DoneHeader>

      {shownFailure && (
        <PhoneErrorBox
          copy={ERRORS[shownFailure.kind]}
          retryAfterSeconds={shownFailure.retryAfterSeconds}
        />
      )}

      {!needsSupport && (
        <>
          <CodeBoxes
            digits={digits}
            onDigitsChange={(next) => {
              // Typing a digit (or pasting a code) dismisses the last error.
              if (hasNewDigit(digits, next)) setFailure(null);
              setDigits(next);
            }}
            invalid={shownFailure?.kind === 'code' || used}
            onSubmit={verify}
          />
          {resent && (
            <Notice tone="positive" role="status">
              {t('otp.resent')}
            </Notice>
          )}
          <div className="flex flex-col items-start">
            <Button
              variant="ghost"
              size="sm"
              disabled={wait > 0 || verifying}
              loading={sending}
              onClick={resend}
            >
              {wait > 0
                ? `${t('otp.resend')} · ${t('otp.in_seconds', { seconds: wait })}`
                : t('otp.resend')}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              disabled={verifying}
              onClick={anotherNumber}
            >
              {t('phone.change_number')}
            </Button>
            <Button variant="ghost" size="sm" disabled={verifying} onClick={emailInstead}>
              {t('otp.use_email')}
            </Button>
          </div>
        </>
      )}
    </Screen>
  );
};
