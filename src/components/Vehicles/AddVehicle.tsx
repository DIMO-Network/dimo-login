import { useMemo, useState, type FC } from 'react';
import { ChevronRightIcon } from '@heroicons/react/24/outline';

import { useDevCredentials } from '../../context/DevCredentialsContext';
import { VinNumberTab } from '../Shared/VinNumberTab';
import { getRedirectHost } from '../../utils/urlHelpers';
import { UiStates } from '../../enums';
import { useUIManager } from '../../context/UIManagerContext';
import { appTakesTeslas } from '../../utils/vehicles';
import { DEFAULT_COUNTRY, getCountryOptions } from '../../utils/countries';
import { useLanguage, useT } from '../../i18n';
import { VehicleManagerMandatoryParams } from '../../types';
import { ActionBar, Button, Screen, ScreenHeader } from '../ui';
import { VehicleTile } from './VehicleRow';

/** Add a vehicle: a Tesla by its Tesla account, any other looked up by its VIN. */
export const AddVehicle: FC = () => {
  const t = useT();
  const language = useLanguage();
  const { setComponentData, setUiState } = useUIManager();
  const { newVehicleSectionDescription, redirectUri, vehicleMakes, powertrainTypes } =
    useDevCredentials<VehicleManagerMandatoryParams>();

  const [vinNumber, setVinNumber] = useState('');
  // ISO alpha-3, as the device-definition lookup takes it.
  const [country, setCountry] = useState(DEFAULT_COUNTRY);
  const countryOptions = useMemo(() => getCountryOptions(language), [language]);

  const handleSubmit = () => {
    setComponentData({ vinNumber, country });
    setUiState(UiStates.COMPATIBILITY_CHECK, { setBack: true });
  };

  return (
    <Screen
      actions={
        <ActionBar>
          <Button fullWidth onClick={handleSubmit} disabled={!vinNumber}>
            {t('add.check')}
          </Button>
        </ActionBar>
      }
    >
      <ScreenHeader
        title={t('add.title')}
        // App-supplied text, shown as sent.
        subtitle={newVehicleSectionDescription || undefined}
        host={getRedirectHost(redirectUri)}
      />
      {appTakesTeslas({ vehicleMakes, powertrainTypes }) && (
        <>
          <button
            type="button"
            onClick={() => setUiState(UiStates.CONNECT_TESLA, { setBack: true })}
            className="flex items-center gap-3 rounded-control bg-card px-3 py-3 text-left transition-colors hover:bg-control"
          >
            <VehicleTile make="Tesla" />
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="text-body-sm font-medium text-ink">{t('add.tesla')}</span>
              <span className="text-label font-normal text-muted">
                {t('add.tesla_body')}
              </span>
            </span>
            <ChevronRightIcon className="size-4 shrink-0 text-muted" aria-hidden="true" />
          </button>
          <h2 className="text-card-title text-ink">{t('add.other')}</h2>
        </>
      )}
      <VinNumberTab
        vinNumber={vinNumber}
        setVinNumber={setVinNumber}
        country={country}
        setCountry={setCountry}
        countryOptions={countryOptions}
      />
    </Screen>
  );
};
