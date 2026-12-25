import React, { useEffect, useState } from 'react';

import { useAuthContext } from '../../context/AuthContext';
import { useUIManager } from '../../context/UIManagerContext';
import { UiStates } from '../../enums';
import { rememberSignInWith } from '../../services/accountStore';
import { sendPhoneCode } from '../../services/v2/phoneCode';
import { PhoneCodeStep } from './PhoneCodeStep';
import type { PhoneCodeData } from './PhoneInput';

/**
 * The code texted to the number typed on PHONE_INPUT. A right one signs in to
 * the account that has the number, as an emailed code does, or leads to the
 * email when no account has it (completePhoneLogin). The number and the code's
 * ID come in componentData; nothing of them is stored or told to the app.
 */
export const PhoneCode: React.FC = () => {
  const { completePhoneLogin, openEmailForm, resetUser } = useAuthContext();
  const { componentData, setComponentData, setUiState } = useUIManager();
  const [first] = useState<PhoneCodeData | undefined>(componentData?.phoneCode);

  useEffect(() => {
    if (!first) setUiState(UiStates.PHONE_INPUT);
  }, [first, setUiState]);

  if (!first) return null;
  const { phone, flow } = first;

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

  return (
    <PhoneCodeStep
      phone={phone}
      first={first}
      send={() => sendPhoneCode(phone)}
      // A new code is still the same person's try: the flow of the first.
      verify={(code, left) => completePhoneLogin({ ...code, flow }, left)}
      onAnotherNumber={anotherNumber}
      onUseEmail={emailInstead}
    />
  );
};
