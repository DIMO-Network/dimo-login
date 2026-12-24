import React from 'react';

import { useAppName } from '../../../hooks/useAppName';
import type { SignInNotice, TeslaConnect } from '../../../hooks/useTeslaConnect';
import { useT, type TranslationKey } from '../../../i18n';
import { formatPrice } from '../../../i18n/format';
import { Chip, Notice } from '../../ui';
import { useVehicleName } from '../../Vehicles/VehicleRow';
import { TeslaScreen } from './TeslaScreen';

// What Tesla's own page asks for next.
const PERMISSIONS: { key: TranslationKey; required: boolean }[] = [
  { key: 'tesla.perm.info', required: true },
  { key: 'tesla.perm.location', required: true },
  { key: 'tesla.perm.profile', required: false },
  { key: 'tesla.perm.commands', required: false },
  { key: 'tesla.perm.charging', required: false },
];

/** Before Tesla's sign-in: what it's for, what Tesla asks, and what data costs. */
export const SignInStep: React.FC<{ tesla: TeslaConnect; notice?: SignInNotice }> = ({
  tesla,
  notice,
}) => {
  const t = useT();
  const appName = useAppName();
  const vehicleName = useVehicleName();
  const { car, connected, price } = tesla;

  return (
    <TeslaScreen
      title={t('tesla.sign_in.title')}
      storageBlocked={tesla.storageBlocked}
      planRunning={tesla.paid}
      primary={{
        label: t('tesla.authorize.cta'),
        onClick: () => tesla.goToTesla({ anotherAccount: notice === 'other_account' }),
        loading: tesla.leaving,
      }}
      secondary={
        connected ? { label: t('tesla.go_on'), onClick: tesla.leave } : undefined
      }
    >
      {notice && (
        <Notice tone="warning" role="alert">
          {t(`tesla.notice.${notice}`, {
            vehicle: car ? vehicleName(car) : 'Tesla',
          })}
        </Notice>
      )}
      <p className="text-body-sm text-fg">{t('tesla.sign_in.body', { appName })}</p>
      <div className="flex flex-col gap-2">
        <h2 className="text-body-sm font-semibold text-ink">{t('tesla.sign_in.asks')}</h2>
        <ul className="flex flex-col gap-1.5">
          {PERMISSIONS.map(({ key, required }) => (
            <li
              key={key}
              className="flex items-center justify-between gap-3 rounded-control bg-card px-3.5 py-3 text-body-sm text-ink"
            >
              <span>{t(key)}</span>
              <Chip tone={required ? 'new' : 'neutral'}>
                {required ? t('tesla.required') : t('tesla.recommended')}
              </Chip>
            </li>
          ))}
        </ul>
        <p className="text-body-sm text-muted">{t('tesla.perm.optional_note')}</p>
      </div>
      {!connected && (
        <p className="text-body-sm text-muted">
          {price
            ? t('tesla.price', {
                days: price.trialDays,
                price: formatPrice(price.price, price.currency),
              })
            : t('tesla.price_unknown')}
        </p>
      )}
    </TeslaScreen>
  );
};
