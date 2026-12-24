import React, { useId } from 'react';

import { useDevCredentials } from '../../../context/DevCredentialsContext';
import { useT } from '../../../i18n';
import { getRedirectHost } from '../../../utils/urlHelpers';
import { ActionBar, Button, ErrorBox, Screen, ScreenHeader } from '../../ui';

interface Action {
  label: React.ReactNode;
  onClick: () => void;
  loading?: boolean;
  disabled?: boolean;
}

/** One step of connecting a Tesla: a title, its content, one or two actions. */
export const TeslaScreen: React.FC<{
  title: string;
  primary?: Action;
  secondary?: Action;
  /** Why the main action can't be taken yet. */
  hint?: string;
  storageBlocked?: boolean;
  /** The car's plan was set up here. Stopping doesn't stop it, so say so. */
  planRunning?: boolean;
  children?: React.ReactNode;
}> = ({ title, primary, secondary, hint, storageBlocked, planRunning, children }) => {
  const t = useT();
  const hintId = useId();
  const { redirectUri } = useDevCredentials();
  return (
    <Screen
      actions={
        (primary || secondary) && (
          <ActionBar className="[&>div]:flex-col" hint={hint} hintId={hintId}>
            {primary && (
              <Button
                fullWidth
                onClick={primary.onClick}
                loading={primary.loading}
                loadingLabel={primary.label}
                disabled={primary.disabled}
                disabledReasonId={hint && hintId}
              >
                {primary.label}
              </Button>
            )}
            {secondary && (
              <Button
                variant={primary ? 'ghost' : 'secondary'}
                fullWidth
                onClick={secondary.onClick}
                disabled={secondary.disabled || primary?.loading}
              >
                {secondary.label}
              </Button>
            )}
          </ActionBar>
        )
      }
    >
      <ScreenHeader title={title} host={getRedirectHost(redirectUri)} />
      {storageBlocked && <ErrorBox title={t('signin.error.storage')} />}
      {children}
      {planRunning && (
        <p className="text-body-sm text-fg">
          {t('tesla.plan.running')} {t('tesla.plan.cancel')}
        </p>
      )}
    </Screen>
  );
};
