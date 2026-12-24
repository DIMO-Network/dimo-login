import React, { useMemo, useState } from 'react';

import type { TeslaConnect } from '../../../hooks/useTeslaConnect';
import { useLanguage, useT } from '../../../i18n';
import { formatPrice } from '../../../i18n/format';
import type { CarPlan } from '../../../services/teslaPlanService';
import { getCountryOptions } from '../../../utils/countries';
import { NativeSelect, Notice } from '../../ui';
import { useVehicleName } from '../../Vehicles/VehicleRow';
import { TeslaScreen } from './TeslaScreen';

/** The car is connected; its data needs a plan. Stripe's page takes the payment. */
export const PlanStep: React.FC<{
  tesla: TeslaConnect;
  plan: CarPlan;
  cancelled: boolean;
}> = ({ tesla, plan, cancelled }) => {
  const t = useT();
  const language = useLanguage();
  const vehicleName = useVehicleName();
  // Some countries need no plan, so it's asked when DIMO doesn't know it.
  const [country, setCountry] = useState('');
  const countries = useMemo(
    () => (plan.countryKnown ? [] : getCountryOptions(language)),
    [plan.countryKnown, language],
  );
  const price = formatPrice(plan.price, plan.currency);
  const trial = plan.trialDays > 0;

  return (
    <TeslaScreen
      title={t('tesla.plan.title')}
      storageBlocked={tesla.storageBlocked}
      primary={{
        label: trial ? t('tesla.plan.start_trial') : t('tesla.plan.pay'),
        onClick: () => tesla.pay(country || undefined),
        loading: tesla.leaving,
        disabled: !plan.countryKnown && !country,
      }}
      secondary={{ label: t('tesla.plan.not_now'), onClick: tesla.leave }}
    >
      {cancelled && (
        <Notice role="status" title={t('tesla.plan.cancelled')}>
          {t('tesla.plan.not_charged')}
        </Notice>
      )}
      <p className="text-body-sm text-fg">
        {t('tesla.plan.body', { vehicle: tesla.car ? vehicleName(tesla.car) : 'Tesla' })}
      </p>
      <p className="rounded-card bg-card px-4 py-4 text-card-title text-ink">
        {trial
          ? t('tesla.plan.trial', { days: plan.trialDays, price })
          : t('tesla.plan.no_trial', { price })}
      </p>
      {!plan.countryKnown && (
        <NativeSelect
          label={t('tesla.plan.country')}
          placeholder={t('common.select_placeholder')}
          options={countries}
          value={country}
          onChange={(event) => setCountry(event.target.value)}
        />
      )}
      <p className="text-body-sm text-muted">{t('tesla.plan.stripe')}</p>
    </TeslaScreen>
  );
};
