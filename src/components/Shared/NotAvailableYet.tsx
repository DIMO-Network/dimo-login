import React from 'react';
import { InformationCircleIcon } from '@heroicons/react/24/outline';

import { useT } from '../../i18n';
import { DoneHeader, Screen } from '../ui';

/** /connect-node while it's off (connectNodeAllowed). Rendered inside AppShell (App.tsx). */
export const NotAvailableYet = () => {
  const t = useT();
  return (
    <Screen>
      <DoneHeader
        tone="neutral"
        icon={<InformationCircleIcon className="size-[26px]" />}
        title={t('connect_node.off.title')}
      >
        {t('connect_node.off.body')}
      </DoneHeader>
    </Screen>
  );
};
