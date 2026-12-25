import React, { type FC } from 'react';
import { DevicePhoneMobileIcon } from '@heroicons/react/24/outline';

import { useStepHeading } from '../../hooks/useStepHeading';
import { useT } from '../../i18n';
import { ActionBar, Button, DoneHeader, Screen } from '../ui';

/**
 * The session ended before the number was on the account. Only a new sign-in
 * opens another, so no new code is offered: the sign-in just made goes on.
 */
export const PhoneLater: FC<{ onDone: () => void }> = ({ onDone }) => {
  const t = useT();
  useStepHeading('later');
  return (
    <Screen
      actions={
        <ActionBar>
          <Button fullWidth onClick={onDone}>
            {t('common.continue')}
          </Button>
        </ActionBar>
      }
    >
      <DoneHeader
        tone="ink"
        icon={<DevicePhoneMobileIcon className="size-[26px]" />}
        title={t('phone.unavailable_title')}
      >
        {t('phone.add_later')}
      </DoneHeader>
    </Screen>
  );
};
