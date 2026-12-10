import React, { useEffect, useRef, useState } from 'react';
import { captureException } from '@sentry/react';
import { SigninError, UsageError } from '@dimo-network/transactions/accounts';

import { useAuthContext } from '../../context/AuthContext';
import { useDevCredentials } from '../../context/DevCredentialsContext';
import { useUIManager } from '../../context/UIManagerContext';
import { useAppName } from '../../hooks/useAppName';
import { useT } from '../../i18n';
import type { V2User } from '../../services/v2/accountsV2';
import { signInCodeForApp } from '../../services/v2/appSignIn';
import { sendErrorToParent } from '../../utils/errorUtils';
import { backToThirdParty, sendMessageToReferrer } from '../../utils/messageHandler';
import { getRedirectHost } from '../../utils/urlHelpers';
import { ErrorContent } from '../Shared/ErrorScreen';
import { Loader } from '../Shared/Loader';
import { useCarSession } from '../Vehicles/v2/useCarSession';
import { ActionBar, Button, DoneHeader, OriginChip, Screen, ScreenHeader } from '../ui';

/**
 * The SDK refusing the request (a malformed jkt), or dauth refusing it (4xx:
 * an app DID it doesn't take, say): trying again would change nothing.
 */
const refused = (error: unknown) =>
  error instanceof UsageError ||
  (error instanceof SigninError &&
    error.status >= 400 &&
    error.status < 500 &&
    error.status !== 429);

type Step = 'signing' | 'failed' | 'refused' | 'done';

/**
 * An app DID's plain login, once the person has signed in (LIWD, spec §2
 * steps 4 and 5): a sign-in code for the app, bound to the key it sent (jkt),
 * signed by the person's wallet (services/v2/appSignIn.ts), goes back the way
 * a v1 login's token does, with dimoState: in an authResponse message to the
 * redirect URI's origin, or in the redirect, where it goes in the fragment
 * unless the request set responseMode=query (a code in a query lands in
 * server, CDN and analytics logs). The app is named as it published itself,
 * beside its redirect host: a look-alike name can't be refused, so the host
 * is what tells the person which app it is. Nothing goes to dex, and no
 * token, wallet address or email goes to the app: it redeems the code at
 * dauth for a token whose subject is the person's DID. The car session check
 * runs first, as for a car action. A failure says so and offers Try again; a
 * refusal only Cancel, which the app hears as a cancelled sign-in.
 */
export const AppSignIn: React.FC = () => {
  const t = useT();
  const { user } = useAuthContext();
  const { clientId, redirectUri, utm, jkt, dimoState } = useDevCredentials();
  const appName = useAppName();
  const { setUiState } = useUIManager();
  const ready = useCarSession();
  const [step, setStep] = useState<Step>('signing');
  // One code per showing, StrictMode's second effect included.
  const started = useRef(false);

  const signIn = async () => {
    setStep('signing');
    try {
      if (!(await ready())) return;
      const signInCode = await signInCodeForApp(user as V2User, {
        app: String(clientId),
        jkt: jkt ?? '',
      });
      sendMessageToReferrer(
        { eventType: 'authResponse', signInCode, ...(dimoState && { dimoState }) },
        redirectUri,
      );
      backToThirdParty({ signInCode }, redirectUri, utm, () => setStep('done'), {
        defaultResponseMode: 'fragment',
      });
    } catch (error) {
      captureException(error);
      setStep(refused(error) ? 'refused' : 'failed');
    }
  };

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void signIn();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (step === 'done') {
    return (
      <Screen>
        <DoneHeader title={t('login_done.title')} />
      </Screen>
    );
  }

  const host = getRedirectHost(redirectUri);

  if (step === 'signing') {
    return (
      <Screen>
        <ScreenHeader title={t('app_sign_in.loading', { appName })} host={host} />
        <Loader />
      </Screen>
    );
  }

  const cancel = () =>
    sendErrorToParent('User cancelled sign-in', redirectUri, utm, setUiState);

  return (
    <Screen
      actions={
        <ActionBar>
          <Button variant="secondary" onClick={cancel}>
            {t('common.cancel')}
          </Button>
          {step === 'failed' && (
            <Button onClick={() => void signIn()}>{t('common.try_again')}</Button>
          )}
        </ActionBar>
      }
    >
      <ErrorContent
        title={t('app_sign_in.error.title', { appName })}
        message={t(step === 'refused' ? 'app_sign_in.refused' : 'app_sign_in.error.body')}
      />
      {host && <OriginChip host={host} />}
    </Screen>
  );
};

export default AppSignIn;
