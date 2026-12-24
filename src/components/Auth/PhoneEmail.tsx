import React, { type FC, useEffect, useState } from 'react';
import { EnvelopeIcon } from '@heroicons/react/24/outline';

import { useAuthContext } from '../../context/AuthContext';
import { useUIManager } from '../../context/UIManagerContext';
import { UiStates } from '../../enums';
import { usePhoneProof } from '../../hooks/usePhoneProof';
import { translateText, useT, type Message } from '../../i18n';
import { unknownAccount } from '../../models/user';
import { preloadScreens } from '../../screens';
import { normalizeEmail, validateEmail } from '../../utils/emailUtils';
import { formatUsPhone } from '../../utils/phoneNumber';
import { getKeyboardEventListener } from '../../utils/uiUtils';
import { ActionBar, Button, DoneHeader, Screen, TextField } from '../ui';
import type { PhoneCodeData } from './PhoneInput';

/**
 * A number no account has, proven on PHONE_CODE: the email finds the person's
 * account or makes one, and the number is added to it (PHONE_FINISH). The email
 * always gets a code, also for an account this device could sign in with a
 * passkey: only its code, or a sign-up from it, carries the number on. Whether
 * the email has an account isn't said yet; the code tells.
 */
export const PhoneEmail: FC<{ onSubmit: (email: string) => void }> = ({ onSubmit }) => {
  const t = useT();
  const { setUser } = useAuthContext();
  const { componentData, setComponentData, setError, setUiState } = useUIManager();
  const phoneProof = usePhoneProof();
  const [phone] = useState(() => phoneProof.held()?.phone);
  const [email, setEmail] = useState<string>(componentData?.phoneCode?.email ?? '');
  const [invalid, setInvalid] = useState<Message | null>(null);

  useEffect(() => {
    if (phone) void preloadScreens([UiStates.OTP_INPUT, UiStates.PHONE_FINISH]);
    else setUiState(UiStates.PHONE_INPUT);
    // Once, as the screen opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!phone) return null;

  const submit = () => {
    const typed = normalizeEmail(email);
    const problem = validateEmail(typed);
    if (problem) return setInvalid(problem);
    // Neither resetUser nor openEmailForm on the way: both forget the number.
    setError(null);
    setUser(unknownAccount(typed));
    setComponentData((data: { phoneCode?: PhoneCodeData } | null) => ({
      ...data,
      phoneCode: { ...data?.phoneCode, email: typed },
    }));
    onSubmit(typed);
    setUiState(UiStates.OTP_INPUT, { setBack: true });
  };

  const actions = (
    <ActionBar>
      <Button fullWidth onClick={submit}>
        {t('common.continue')}
      </Button>
    </ActionBar>
  );

  return (
    <Screen actions={actions}>
      <DoneHeader
        tone="ink"
        icon={<EnvelopeIcon className="size-[26px]" />}
        title={t('phone.email_title')}
      >
        {t('phone.email_body', { phone: formatUsPhone(phone) })}
      </DoneHeader>
      <TextField
        label={t('signin.email_label')}
        type="email"
        inputMode="email"
        autoComplete="email"
        autoCapitalize="none"
        spellCheck={false}
        placeholder={t('signin.email_placeholder')}
        value={email}
        onValueChange={(value) => {
          setEmail(value);
          setInvalid(null);
        }}
        onKeyDown={getKeyboardEventListener('Enter', submit)}
        error={invalid && <span role="alert">{translateText(invalid, t)}</span>}
      />
    </Screen>
  );
};
