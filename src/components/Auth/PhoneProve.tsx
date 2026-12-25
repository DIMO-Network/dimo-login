import React, { type FC, useRef, useState } from 'react';
import { DevicePhoneMobileIcon } from '@heroicons/react/24/outline';

import { usePhoneProof } from '../../hooks/usePhoneProof';
import { useStepHeading } from '../../hooks/useStepHeading';
import { useT } from '../../i18n';
import { getSessionJwt } from '../../services/sessionStamper';
import {
  PhoneCodeError,
  provePhone,
  sendPhoneCode,
  type PhoneCodeArgs,
  type SentPhoneCode,
} from '../../services/v2/phoneCode';
import { typedUsPhone } from '../../utils/phoneNumber';
import { stopIfLeft } from '../../utils/stopIfLeft';
import { ActionBar, Button, DoneHeader, Screen } from '../ui';
import { PhoneCodeStep, type CodeErrors } from './PhoneCodeStep';
import { PhoneErrorBox, SEND_ERRORS } from './PhoneErrorBox';
import { isAboutNumber, PhoneNumberField } from './PhoneNumberField';

// The person is signed in already, so what fails here can wait.
const ERRORS = {
  off: ['phone.error_off', 'phone.add_later'],
  locked: ['otp.error.locked', 'phone.add_later'],
  send_locked: ['phone.error_locked', 'phone.add_later'],
  unavailable: ['phone.error'],
} satisfies CodeErrors;

/**
 * Proves a number for whoever is signed in: the number, then the code texted to
 * it. The proof is held in memory (usePhoneProof), and `onProven` says it's
 * there to be added (PhoneFinish). With `phone` it starts at the code. "Not
 * now" lets go of whatever is under way. Nothing is texted once the session has
 * ended (`onSignedOut`): it takes one to add the number.
 */
export const PhoneProve: FC<{
  phone?: string;
  onProven: () => void;
  onNotNow: () => void;
  onSignedOut: () => void;
}> = ({ phone, onProven, onNotNow, onSignedOut }) => {
  const t = useT();
  const phoneProof = usePhoneProof();
  const [typed, setTyped] = useState(phone ? typedUsPhone(phone) : '');
  // The number being proven, with the code sent to it; null at the number's form.
  const [proving, setProving] = useState<{
    phone: string;
    first?: SentPhoneCode;
  } | null>(phone ? { phone } : null);
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<PhoneCodeError | null>(null);
  // The flow of the number being proven: its proof is held only while it lasts.
  const flow = useRef(0);
  useStepHeading(proving ? 'code' : 'number');

  const text = async (to: string) => {
    const session = getSessionJwt();
    if (!session) {
      phoneProof.drop();
      onSignedOut();
      throw new PhoneCodeError('unavailable');
    }
    flow.current ||= phoneProof.start();
    return sendPhoneCode(to, session);
  };

  const send = async () => {
    if (sending) return;
    setSending(true);
    setFailure(null);
    try {
      const first = await text(typed);
      setProving({ phone: first.phone, first });
    } catch (error) {
      setFailure(error as PhoneCodeError);
    } finally {
      setSending(false);
    }
  };

  const verify = async (code: PhoneCodeArgs, left: AbortSignal) => {
    const proof = await provePhone(code, left);
    // The flow may be another number's by now.
    stopIfLeft(left);
    if (!phoneProof.hold(flow.current, proof)) throw new PhoneCodeError('unavailable');
    onProven();
  };

  const notNow = () => {
    phoneProof.drop();
    onNotNow();
  };

  if (proving) {
    return (
      <PhoneCodeStep
        phone={proving.phone}
        first={proving.first}
        send={() => text(proving.phone)}
        verify={verify}
        errors={ERRORS}
        onAnotherNumber={() => {
          flow.current = 0;
          setProving(null);
        }}
        onNotNow={notNow}
      />
    );
  }

  const kind = failure?.kind;
  const boxed = kind === 'locked' ? 'send_locked' : kind === 'refused' ? kind : 'off';
  // Stacked, as on the passkey offer: the main button, then Not now under it.
  const actions = (
    <ActionBar className="[&>div]:flex-col">
      <Button fullWidth onClick={send} loading={sending}>
        {t('phone.send')}
      </Button>
      <Button variant="ghost" fullWidth onClick={notNow}>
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
        {t('phone.why')}
      </DoneHeader>
      {failure && !isAboutNumber(kind) && (
        <PhoneErrorBox
          copy={boxed === 'refused' ? SEND_ERRORS.refused : ERRORS[boxed]}
          retryAfterSeconds={failure.retryAfterSeconds}
        />
      )}
      <PhoneNumberField
        value={typed}
        readOnly={sending}
        onValueChange={(value) => {
          setTyped(value);
          setFailure(null);
        }}
        onEnter={send}
        failure={kind}
      />
    </Screen>
  );
};
