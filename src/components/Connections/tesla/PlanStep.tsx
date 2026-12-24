import React, { useMemo, useState } from 'react';

import { useAppName } from '../../../hooks/useAppName';
import type { TeslaConnect } from '../../../hooks/useTeslaConnect';
import { useLanguage, useT } from '../../../i18n';
import { formatPrice } from '../../../i18n/format';
import type { CarPlan } from '../../../services/teslaPlanService';
import { getCountryOptions } from '../../../utils/countries';
import { NativeSelect, Notice } from '../../ui';
import { useVehicleName } from '../../Vehicles/VehicleRow';
import { TeslaScreen } from './TeslaScreen';

// Where DIMO has no plans. Only for what this screen says: the backend decides.
const NO_PLAN_COUNTRIES = ['CHL', 'JPN'];

/** The car is connected; its data needs a plan. Stripe's page takes the payment. */
export const PlanStep: React.FC<{
  tesla: TeslaConnect;
  plan: CarPlan;
  cancelled: boolean;
}> = ({ tesla, plan, cancelled }) => {
  const t = useT();
  const language = useLanguage();
  const appName = useAppName();
  const vehicleName = useVehicleName();
  const [country, setCountry] = useState('');
  const countries = useMemo(
    () => (plan.countryKnown ? [] : getCountryOptions(language)),
    [plan.countryKnown, language],
  );
  const vehicle = tesla.car ? vehicleName(tesla.car) : 'Tesla';
  const price = formatPrice(plan.price, plan.currency);
  const count = plan.trialDays;
  const exempt = NO_PLAN_COUNTRIES.includes(country);
  const unanswered = !plan.countryKnown && !country;

  const action = () => {
    if (exempt) return t('common.continue');
    return count > 0 ? t('tesla.plan.start_trial') : t('tesla.plan.pay');
  };

  return (
    <TeslaScreen
      title={t('tesla.plan.title')}
      storageBlocked={tesla.storageBlocked}
      primary={{
        label: action(),
        onClick: () => tesla.pay(country || undefined),
        loading: tesla.leaving,
        disabled: unanswered,
      }}
      secondary={{ label: t('tesla.plan.not_now'), onClick: tesla.leave }}
      hint={unanswered ? t('tesla.plan.country_hint') : undefined}
    >
      {cancelled && (
        <Notice role="status" title={t('tesla.plan.cancelled')}>
          {t('tesla.plan.not_charged')}
        </Notice>
      )}
      <p className="text-body-sm text-fg">
        {exempt
          ? t('tesla.connected.title', { vehicle })
          : t('tesla.plan.body', { vehicle, appName })}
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
      <div aria-live="polite" className="flex flex-col gap-4">
        <p className="rounded-card bg-card px-4 py-4 text-card-title text-ink">
          {exempt
            ? t('tesla.plan.not_needed')
            : count > 0
              ? t('tesla.plan.trial', { count, price })
              : t('tesla.plan.no_trial', { price })}
        </p>
        {!exempt && (
          <p className="text-body-sm text-muted">
            {count > 0
              ? t('tesla.plan.stripe_trial', { count, price })
              : t('tesla.plan.stripe_pay')}{' '}
            {t('tesla.plan.cancel')}
          </p>
        )}
      </div>
    </TeslaScreen>
  );
};
