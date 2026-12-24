import React from 'react';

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
  storageBlocked?: boolean;
  children?: React.ReactNode;
}> = ({ title, primary, secondary, storageBlocked, children }) => {
  const t = useT();
  const { redirectUri } = useDevCredentials();
  return (
    <Screen
      actions={
        (primary || secondary) && (
          <ActionBar className="[&>div]:flex-col">
            {primary && (
              <Button
                fullWidth
                onClick={primary.onClick}
                loading={primary.loading}
                loadingLabel={primary.label}
                disabled={primary.disabled}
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
    </Screen>
  );
};
