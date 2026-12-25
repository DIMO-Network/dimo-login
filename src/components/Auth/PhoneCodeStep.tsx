import React, { useEffect, useRef, useState } from 'react';
import { DevicePhoneMobileIcon } from '@heroicons/react/24/outline';

import { useUIManager } from '../../context/UIManagerContext';
import { useT } from '../../i18n';
import { AccountNeedsSupportError } from '../../services/v2/codeSignIn';
import {
  PhoneCodeError,
  type PhoneCodeArgs,
  type SentPhoneCode,
} from '../../services/v2/phoneCode';
import { statusOf } from '../../utils/errorStatus';
import { formatUsPhone } from '../../utils/phoneNumber';
import { reportOnce } from '../../utils/reportOnce';
import { ActionBar, Button, DoneHeader, Notice, Screen } from '../ui';
import { CODE_LENGTH, CodeBoxes, hasNewDigit } from './CodeBoxes';
import { PhoneErrorBox, SEND_ERRORS, type PhoneErrorCopy } from './PhoneErrorBox';
import { SupportLink } from './SupportLink';

/** accounts texts a number at most once a minute. */
const RESEND_GAP_MS = 60_000;
/** Wrong tries a code takes. accounts answers a used-up code as it does a wrong one. */
const TRIES = 3;
/**
 * How long a code is checked before the ways out come back. The check goes on (a
 * deploy alone can take minutes) until the person takes one.
 */
const WAY_OUT_MS = 15_000;

// What a sign-in says; adding a number says some of it differently (`errors`).
const ERRORS = {
  ...SEND_ERRORS,
  locked: ['otp.error.locked', 'otp.error.locked_next'],
  // A new code refused: too many codes, not too many tries.
  send_locked: SEND_ERRORS.locked,
  code: ['otp.error.verify'],
  used: ['otp.error.used', 'otp.error.used_next'],
  unavailable: ['otp.error.try_again'],
  not_ready: ['signin.error.not_ready'],
  support: ['otp.error.support', 'otp.error.support_next'],
} satisfies Record<string, PhoneErrorCopy>;
type FailureKind = keyof typeof ERRORS;
type Failure = { kind: FailureKind; retryAfterSeconds?: number };
export type CodeErrors = Partial<Record<FailureKind, PhoneErrorCopy>>;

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
 * "Enter the code we texted you", for a sign-in (PhoneCode) and for a number
 * being added (PhoneProve). `send` texts a new code; `verify` does what a right
 * one is for, and rejects when it isn't. It does nothing more once `left` is
 * aborted: the person left this step, or asked for a new code. Three wrong tries
 * need a new code, which waits a minute.
 */
export const PhoneCodeStep: React.FC<{
  /** E.164. */
  phone: string;
  /** The code on its way to it. Without one it's sent as the step opens. */
  first?: SentPhoneCode;
  send: () => Promise<SentPhoneCode>;
  verify: (code: PhoneCodeArgs, left: AbortSignal) => Promise<void>;
  errors?: CodeErrors;
  onAnotherNumber: () => void;
  onUseEmail?: () => void;
  onNotNow?: () => void;
}> = ({
  phone,
  first,
  send,
  verify: onVerify,
  errors,
  onAnotherNumber,
  onUseEmail,
  onNotNow,
}) => {
  const t = useT();
  const { setBusy } = useUIManager();
  const [sent, setSent] = useState(first);
  const [digits, setDigits] = useState<string[]>(Array(CODE_LENGTH).fill(''));
  const [wrongTries, setWrongTries] = useState(0);
  const [verifying, setVerifying] = useState(false);
  const [slow, setSlow] = useState(false);
  const [sending, setSending] = useState(false);
  const [resent, setResent] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(tick);
  }, []);

  // While a code is checked, Back and the links wait for the answer, or for
  // WAY_OUT_MS. Leaving ends the check, so two never sign in at once.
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
  const held = verifying && !slow;

  const used = wrongTries >= TRIES;
  const code = digits.join('');
  // Not while a new code is on its way: the old one failing would cost the new one a try.
  const ready = code.length === CODE_LENGTH && !!sent && !used && !verifying && !sending;
  const wait = sent
    ? Math.max(0, Math.ceil((sent.sentAt + RESEND_GAP_MS - now) / 1000))
    : 0;
  const shownFailure: Failure | null = used ? { kind: 'used' } : failure;

  const verify = async () => {
    if (!ready) return;
    const check = new AbortController();
    leaving.current = check;
    setVerifying(true);
    setFailure(null);
    setResent(false);
    try {
      const { codeId, encryptionTarget } = sent;
      const args = { phone: sent.phone, codeId, code, encryptionTarget };
      await onVerify(args, check.signal);
    } catch (error) {
      if (check.signal.aborted) return;
      const next = failureOf(error);
      if (next.kind === 'code') setWrongTries((tries) => tries + 1);
      setFailure(next);
    } finally {
      // Ended by a new code, it may be that one's check that is under way.
      if (!check.signal.aborted) setVerifying(false);
    }
  };

  const text = async () => {
    leaving.current?.abort();
    setVerifying(false);
    setSending(true);
    setFailure(null);
    setResent(false);
    try {
      const next = await send();
      setSent(next);
      setNow(next.sentAt);
      setDigits(Array(CODE_LENGTH).fill(''));
      setWrongTries(0);
      setResent(!!sent);
    } catch (error) {
      const next = failureOf(error);
      setFailure(next.kind === 'locked' ? { ...next, kind: 'send_locked' } : next);
    } finally {
      setSending(false);
    }
  };

  const asked = useRef(false);
  useEffect(() => {
    if (first || asked.current) return;
    asked.current = true;
    void text();
    // Once, as the step opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const needsSupport = shownFailure?.kind === 'support';
  // The support link takes Verify's place, and the boxes go: whichever had focus,
  // it moves to what happened, just above the link.
  const supportBox = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (needsSupport) supportBox.current?.focus();
  }, [needsSupport]);
  const actions = (
    <ActionBar className="[&>div]:flex-col">
      {needsSupport ? (
        <SupportLink />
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
      {onNotNow && (
        <Button variant="ghost" fullWidth onClick={onNotNow}>
          {t('phone.not_now')}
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
        {sent && t('otp.body_phone', { phone: formatUsPhone(phone) })}
      </DoneHeader>

      {shownFailure && (
        <div
          ref={supportBox}
          tabIndex={needsSupport ? -1 : undefined}
          className="outline-hidden"
        >
          <PhoneErrorBox
            copy={errors?.[shownFailure.kind] ?? ERRORS[shownFailure.kind]}
            retryAfterSeconds={shownFailure.retryAfterSeconds}
          />
        </div>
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
              disabled={wait > 0 || held}
              loading={sending}
              onClick={text}
            >
              {wait > 0
                ? `${t('otp.resend')} · ${t('otp.in_seconds', { seconds: wait })}`
                : t('otp.resend')}
            </Button>
            <Button variant="ghost" size="sm" disabled={held} onClick={onAnotherNumber}>
              {t('phone.change_number')}
            </Button>
            {onUseEmail && (
              <Button variant="ghost" size="sm" disabled={held} onClick={onUseEmail}>
                {t('otp.use_email')}
              </Button>
            )}
          </div>
        </>
      )}
    </Screen>
  );
};
