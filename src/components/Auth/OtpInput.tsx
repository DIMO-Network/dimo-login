import React, { useEffect, useState } from 'react';
import debounce from 'lodash/debounce';
import { EnvelopeIcon } from '@heroicons/react/24/outline';

import { useUIManager } from '../../context/UIManagerContext';
import { ACCOUNT_HAS_DID, sendOtp } from '../../services/accountsService';
import { requestV2Code, V2CodeError } from '../../services/v2/codeSignIn';
import { useAuthContext } from '../../context/AuthContext';
import { UiStates } from '../../enums';
import { message, translateText, useT, type Message } from '../../i18n';
import { ActionBar, Button, DoneHeader, ErrorBox, Notice, Screen } from '../ui';
import { CODE_LENGTH, CodeBoxes, hasNewDigit } from './CodeBoxes';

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
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState<OtpError | null>(null);
  const [resent, setResent] = useState(false);

  const sendV2Code = async (isResend: boolean) => {
    const { codeId } = await requestV2Code(user.email, 'email');
    setOtpId(codeId);
    setResent(isResend);
  };

  const sendOtpCode = async (isResend = false, viaV2 = v2) => {
    setError(null);
    try {
      if (viaV2) return await sendV2Code(isResend);
      const result = await sendOtp(user.email).catch((err) => {
        if (err instanceof Error && err.message === ACCOUNT_HAS_DID) return null;
        throw err;
      });
      if (result === null) {
        setV2(true);
        return await sendV2Code(isResend);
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
    if (!complete || verifying) return;
    try {
      setVerifying(true);
      setError(null);
      await completeOTPLogin({ otpId, otpCode: code, ...(v2 && { v2 }) });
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
        disabled={!complete}
      >
        {t('otp.verify')}
      </Button>
    </ActionBar>
  );

  return (
    <Screen actions={actions}>
      <DoneHeader
        tone="ink"
        icon={<EnvelopeIcon className="size-[26px]" />}
        title={t('otp.title')}
      >
        {t('otp.body', { email })}
      </DoneHeader>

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
        onClick={() => sendOtpCode(true)}
      >
        {t('otp.resend')}
      </Button>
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
