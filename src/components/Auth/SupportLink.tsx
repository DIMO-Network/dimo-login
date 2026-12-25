import React from 'react';

import { useT } from '../../i18n';
import { buttonClassName } from '../ui';
import { cn } from '../ui/cn';

/** What only DIMO support can fix. */
export const SupportLink: React.FC = () => {
  const t = useT();
  return (
    <a className={cn(buttonClassName(), 'w-full')} href="mailto:support@dimo.org">
      {t('otp.contact_support')}
    </a>
  );
};
