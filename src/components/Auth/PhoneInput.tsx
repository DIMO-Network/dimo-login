import React, { useEffect, useRef, useState } from 'react';

import { useUIManager } from '../../context/UIManagerContext';
import { UiStates } from '../../enums';
import { usePhoneProof } from '../../hooks/usePhoneProof';
import { useT } from '../../i18n';
import {
  sendPhoneCode,
  type PhoneCodeError,
  type SentPhoneCode,
} from '../../services/v2/phoneCode';
import { getKeyboardEventListener } from '../../utils/uiUtils';
import { Button, TextField } from '../ui';
import { PhoneErrorBox, SEND_ERRORS } from './PhoneErrorBox';

/** What the number's form leaves in componentData for PHONE_CODE, and finds again on the way back. */
export type PhoneCodeData = SentPhoneCode & {
  typed: string;
  /** The flow the code was sent in (usePhoneProof). */
  flow: number;
};

// The number itself is the problem, so it's said on the field.
const FIELD_ERRORS = {
  number: 'phone.error_incomplete',
  country: 'phone.error_country',
} as const;

/** For autofill's sake a US form, whatever the language on screen. */
const PLACEHOLDER = '(415) 555-0142';

/**
 * The phone number's part of the sign-in screen (PHONE_INPUT): the field that
 * takes the email's place, and the button that texts a code to it. EmailInput
 * renders the rest around it, the same for both. Which numbers can get a code
 * is accounts' to say, and it answers alike for one on an account and one on
 * none. A text and a passkey never run at once, or both could sign in: this
 * form sends nothing while `blocked`, and says when it's `onSending`.
 */
export const PhoneInput: React.FC<{
  onUseEmail: () => void;
  /** The person just swapped the field, so they go on in this one. */
  focusField?: boolean;
  /** Another sign-in is running beside the form. */
  blocked?: boolean;
  /** Told as a code goes on its way, and once it's sent or the form is gone. Stable. */
  onSending: (sending: boolean) => void;
}> = ({ onUseEmail, focusField, blocked = false, onSending }) => {
  const t = useT();
  const phoneProof = usePhoneProof();
  const { componentData, setComponentData, setError, setUiState } = useUIManager();
  const [typed, setTyped] = useState<string>(componentData?.phoneCode?.typed ?? '');
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<PhoneCodeError | null>(null);
  // The person can go elsewhere while a code is on its way, or start another
  // sign-in: its answer then leads nowhere.
  const shown = useRef(false);
  useEffect(() => {
    shown.current = true;
    return () => {
      shown.current = false;
    };
  }, []);

  useEffect(() => {
    onSending(sending);
    return () => onSending(false);
  }, [sending, onSending]);

  const send = async () => {
    if (sending || blocked) return;
    const flow = phoneProof.start();
    setSending(true);
    setFailure(null);
    // An earlier attempt's error, with Google say.
    setError(null);
    try {
      const sent = await sendPhoneCode(typed);
      if (!shown.current || !phoneProof.isCurrent(flow)) return;
      setComponentData({ phoneCode: { ...sent, typed, flow } satisfies PhoneCodeData });
      setUiState(UiStates.PHONE_CODE, { setBack: true });
    } catch (error) {
      setFailure(error as PhoneCodeError);
    } finally {
      setSending(false);
    }
  };

  const kind = failure?.kind;
  const onField =
    kind === 'number' || kind === 'country' ? FIELD_ERRORS[kind] : undefined;
  const boxed = kind === 'locked' || kind === 'refused' ? kind : 'off';

  return (
    <>
      {failure && !onField && (
        <PhoneErrorBox
          copy={SEND_ERRORS[boxed]}
          retryAfterSeconds={failure.retryAfterSeconds}
        />
      )}
      <TextField
        label={t('phone.number_label')}
        action={{ label: t('signin.use_email'), onClick: onUseEmail }}
        lead="+1"
        type="tel"
        inputMode="tel"
        autoComplete="tel-national"
        // eslint-disable-next-line jsx-a11y/no-autofocus -- where the person's click led
        autoFocus={focusField}
        placeholder={PLACEHOLDER}
        value={typed}
        readOnly={sending}
        onValueChange={(value) => {
          setTyped(value);
          setFailure(null);
        }}
        onKeyDown={getKeyboardEventListener('Enter', send)}
        hint={onField ? undefined : t('phone.us_ca_hint')}
        error={onField && <span role="alert">{t(onField)}</span>}
      />
      <Button fullWidth onClick={send} loading={sending} disabled={blocked}>
        {t('phone.send')}
      </Button>
    </>
  );
};
