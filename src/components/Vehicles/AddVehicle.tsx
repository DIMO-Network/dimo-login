import { useMemo, useState, type FC } from 'react';
import { ChevronRightIcon } from '@heroicons/react/24/outline';

import { useDevCredentials } from '../../context/DevCredentialsContext';
import { MakeModelYearTab } from '../Shared/MakeModelYearTab';
import { VinNumberTab } from '../Shared/VinNumberTab';
import { getRedirectHost } from '../../utils/urlHelpers';
import { UiStates } from '../../enums';
import { useUIManager } from '../../context/UIManagerContext';
import { appTakesTeslas } from '../../utils/vehicles';
import { supportedMakeModels } from '../../utils/tablelandUtils';
import { DEFAULT_COUNTRY, getCountryOptions } from '../../utils/countries';
import { useLanguage, useT } from '../../i18n';
import { VehicleManagerMandatoryParams } from '../../types';
import { ActionBar, Button, Screen, ScreenHeader, SegmentedControl } from '../ui';
import { VehicleTile } from './VehicleRow';

type Tab = 'make-model' | 'vin';

/** Find a vehicle to connect, by make/model/year or by VIN. */
export const AddVehicle: FC = () => {
  const t = useT();
  const language = useLanguage();
  const { setComponentData, setUiState } = useUIManager();
  const { newVehicleSectionDescription, redirectUri, vehicleMakes, powertrainTypes } =
    useDevCredentials<VehicleManagerMandatoryParams>();

  const [tab, setTab] = useState<Tab>('make-model');
  const [makeModel, setMakeModel] = useState('');
  const [modelYear, setModelYear] = useState('');
  const [vinNumber, setVinNumber] = useState('');
  // ISO alpha-3, as the device-definition lookup takes it.
  const [country, setCountry] = useState(DEFAULT_COUNTRY);
  const countryOptions = useMemo(() => getCountryOptions(language), [language]);

  const handleSubmit = () => {
    setComponentData({ makeModel, modelYear, vinNumber, country });
    setUiState(UiStates.COMPATIBILITY_CHECK, { setBack: true });
  };

  const isDisabled =
    (tab === 'make-model' && !(makeModel && country && modelYear)) ||
    (tab === 'vin' && !vinNumber);

  return (
    <Screen
      actions={
        <ActionBar>
          <Button fullWidth onClick={handleSubmit} disabled={isDisabled}>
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
      <SegmentedControl<Tab>
        label={t('add.tabs_label')}
        value={tab}
        onChange={setTab}
        options={[
          { value: 'make-model', label: t('add.tab.make_model') },
          { value: 'vin', label: t('add.tab.vin') },
        ]}
      />
      {tab === 'make-model' ? (
        <MakeModelYearTab
          makeModel={makeModel}
          setMakeModel={setMakeModel}
          modelYear={modelYear}
          setModelYear={setModelYear}
          country={country}
          setCountry={setCountry}
          supportedMakeModels={supportedMakeModels}
          countryOptions={countryOptions}
        />
      ) : (
        <VinNumberTab
          vinNumber={vinNumber}
          setVinNumber={setVinNumber}
          country={country}
          setCountry={setCountry}
          countryOptions={countryOptions}
        />
      )}
    </Screen>
  );
};
