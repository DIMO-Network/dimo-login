import React, { type FC, useState } from 'react';
import { DevicePhoneMobileIcon } from '@heroicons/react/24/outline';

import { useAuthContext } from '../../context/AuthContext';
import { useT } from '../../i18n';
import { snoozePhoneOffer } from '../../services/accountStore';
import {
  PhoneError,
  savePhone,
  sendPhoneCode,
  verifyPhoneCode,
} from '../../services/v2/phone';
import { ActionBar, Button, DoneHeader, ErrorBox, Screen, TextField } from '../ui';
import { CODE_LENGTH, CodeBoxes } from './CodeBoxes';

/** E.164 once spaces, dashes, dots and brackets are taken out: +, then 7 to 15 digits. */
const E164 = /^\+[1-9]\d{6,14}$/;
const normalize = (typed: string) => typed.replace(/[\s\-().]/g, '');

type Step = 'number' | 'code' | 'saved';

/**
 * Right after a code sign-in (REACT_APP_SMS_SIGN_IN): add a phone number for
 * text-message codes, or not. accounts v2 texts a code to the number, which is
 * sealed on this device once entered; only after that code verifies does the
 * person save the number on their own Turnkey user (services/v2/phone), so a
 * mistyped number is never saved. Whatever happens here, the sign-in goes on
 * (continueAfterSignIn).
 */
export const PhoneAdd: FC = () => {
  const t = useT();
  const { user, continueAfterSignIn } = useAuthContext();
  const [step, setStep] = useState<Step>('number');
  const [typed, setTyped] = useState('');
  const [otpId, setOtpId] = useState('');
  // Turnkey's target for the code: it is sealed to it on this device.
  const [encryptionTarget, setEncryptionTarget] = useState('');
  const [digits, setDigits] = useState<string[]>(Array(CODE_LENGTH).fill(''));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<PhoneError['kind'] | null>(null);
  const phone = normalize(typed);
  const code = digits.join('');

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (err) {
      setError(err instanceof PhoneError ? err.kind : 'unavailable');
    } finally {
      setBusy(false);
    }
  };

  const send = () =>
    run(async () => {
      const { otpId: sent, encryptionTarget: target } = await sendPhoneCode(user, phone);
      setOtpId(sent);
      setEncryptionTarget(target);
      setDigits(Array(CODE_LENGTH).fill(''));
      setStep('code');
    });

  const verify = () =>
    run(async () => {
      const { verificationToken } = await verifyPhoneCode(
        user,
        otpId,
        code,
        encryptionTarget,
      );
      await savePhone(user, phone, verificationToken);
      setStep('saved');
    });

  const notNow = () => {
    snoozePhoneOffer(user.subOrganizationId);
    continueAfterSignIn();
  };

  if (step === 'saved') {
    return (
      <Screen
        actions={
          <ActionBar>
            <Button fullWidth onClick={continueAfterSignIn}>
              {t('phone.continue')}
            </Button>
          </ActionBar>
        }
      >
        <DoneHeader
          tone="positive"
          icon={<DevicePhoneMobileIcon className="size-[26px]" />}
          title={t('phone.title')}
        >
          {t('phone.saved')}
        </DoneHeader>
      </Screen>
    );
  }

  // Stacked, as on the passkey offer: the main button, then Not now under it.
  const actions = (
    <ActionBar className="[&>div]:flex-col">
      {step === 'number' ? (
        <Button fullWidth onClick={send} loading={busy} disabled={!E164.test(phone)}>
          {t('phone.send')}
        </Button>
      ) : (
        <Button
          fullWidth
          onClick={verify}
          loading={busy}
          disabled={code.length !== CODE_LENGTH}
        >
          {t('phone.verify')}
        </Button>
      )}
      <Button variant="ghost" fullWidth onClick={notNow} disabled={busy}>
        {t('phone.not_now')}
      </Button>
    </ActionBar>
  );

  return (
    <Screen actions={actions}>
      <DoneHeader
        tone="ink"
        icon={<DevicePhoneMobileIcon className="size-[26px]" />}
        title={t('phone.title')}
      >
        {step === 'number' ? t('phone.why') : t('phone.code_sent', { phone })}
      </DoneHeader>

      {error && (
        <ErrorBox
          title={
            error === 'invalid_code'
              ? t('phone.error_code')
              : error === 'invalid_number'
                ? t('phone.error_number')
                : t('phone.error')
          }
        />
      )}

      {step === 'number' ? (
        <TextField
          label={t('phone.number_label')}
          hint={t('phone.number_hint')}
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          value={typed}
          onValueChange={setTyped}
        />
      ) : (
        <>
          <CodeBoxes
            digits={digits}
            onDigitsChange={setDigits}
            invalid={error === 'invalid_code'}
            onSubmit={verify}
          />
          <Button
            variant="ghost"
            size="sm"
            className="self-start"
            onClick={() => {
              setError(null);
              setStep('number');
            }}
          >
            {t('phone.change_number')}
          </Button>
        </>
      )}
    </Screen>
  );
};
