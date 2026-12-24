import React, { useEffect, useRef } from 'react';
import { ArrowTopRightOnSquareIcon } from '@heroicons/react/24/outline';

import type { TeslaConnect } from '../../../hooks/useTeslaConnect';
import { Trans, useT } from '../../../i18n';
import type { CarNeed } from '../../../services/teslaOracleService';
import { buttonClassName, Notice } from '../../ui';
import { TeslaScreen } from './TeslaScreen';

/** What the car needs before it can send data. The person does it in Tesla's app or the car. */
export const NeedStep: React.FC<{
  tesla: TeslaConnect;
  need: Exclude<CarNeed, 'login'>;
  again: boolean;
}> = ({ tesla, need, again }) => {
  const t = useT();
  const { checkAgain, keyUrl } = tesla;

  // Back from the Tesla app or its page: look without being asked. Once per
  // return, and only after this page was really left.
  const check = useRef(checkAgain);
  useEffect(() => {
    check.current = checkAgain;
  });
  useEffect(() => {
    let left = false;
    const onChange = () => {
      if (document.visibilityState === 'hidden') left = true;
      else if (left) {
        left = false;
        check.current();
      }
    };
    document.addEventListener('visibilitychange', onChange);
    return () => document.removeEventListener('visibilitychange', onChange);
  }, []);

  return (
    <TeslaScreen
      title={t(`tesla.${need}.title`)}
      primary={{ label: t('tesla.check_again'), onClick: checkAgain }}
      secondary={{ label: t('tesla.later'), onClick: tesla.later }}
    >
      {again && (
        <Notice tone="warning" role="alert">
          {t('tesla.unchanged')}
        </Notice>
      )}
      <p className="text-body-sm text-fg">{t(`tesla.${need}.body`)}</p>
      {need === 'key' && keyUrl && (
        <>
          <a
            href={keyUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={buttonClassName('secondary')}
          >
            {t('tesla.key.cta')}
            <ArrowTopRightOnSquareIcon className="size-4" aria-hidden="true" />
          </a>
          <p className="text-body-sm text-muted wrap-anywhere">
            <Trans
              k="tesla.key.phone"
              values={{ url: keyUrl.replace(/^https:\/\//, '') }}
              components={{ link: <b className="font-medium text-ink" /> }}
            />
          </p>
        </>
      )}
      <p className="text-body-sm text-muted">{t('tesla.later_note')}</p>
    </TeslaScreen>
  );
};
