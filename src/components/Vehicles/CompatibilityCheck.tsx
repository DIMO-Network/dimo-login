import { useEffect, useState, type FC } from 'react';

import { CheckCircleIcon, ExclamationTriangleIcon } from '@heroicons/react/24/outline';

import { UiStates } from '../../enums';
import { useUIManager } from '../../context/UIManagerContext';
import { useDevCredentials } from '../../context/DevCredentialsContext';
import { getRedirectHost } from '../../utils/urlHelpers';
import { useT } from '../../i18n';
import { ActionBar, Button, Dots, DoneHeader, Screen, ScreenHeader } from '../ui';
import {
  getDeviceDefinitionIdFromVin,
  vehicleNameFromDefinitionId,
} from '../../services/deviceDefinitionsService';
import { useAuthContext } from '../../context/AuthContext';
import type { VehicleToAdd } from '../../types';
import { useAppName } from '../../hooks/useAppName';

/** Looks up the VIN typed on Add a vehicle: whether DIMO supports it, and how it connects. */
export const CompatibilityCheck: FC = () => {
  const t = useT();
  const { componentData, goBack, setUiState, setComponentData } = useUIManager();
  const { redirectUri } = useDevCredentials();
  const appName = useAppName();
  const { jwt } = useAuthContext();
  // Kept with the lookup, so Back from the next screen finds the answer here.
  const found = componentData?.vehicleToAdd as VehicleToAdd | undefined;
  const [failed, setFailed] = useState(false);
  const isCompatible = Boolean(found);

  useEffect(() => {
    if (found) return undefined;
    let left = false;
    const { vinNumber: vin, country: countryCode } = componentData ?? {};
    const lookUp = async () => {
      const result =
        vin && countryCode
          ? await getDeviceDefinitionIdFromVin({ vin, countryCode }, jwt)
          : null;
      if (left) return;
      const id = result?.data?.deviceDefinitionId;
      if (!result?.success || !id) return setFailed(true);
      setComponentData({
        ...componentData,
        vehicleToAdd: {
          name: vehicleNameFromDefinitionId(id),
          vin,
          deviceDefinitionId: id,
        } satisfies VehicleToAdd,
      });
    };
    void lookUp();
    return () => {
      left = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleContinue = () =>
    setUiState(
      found?.deviceDefinitionId.startsWith('tesla_')
        ? UiStates.CONNECT_TESLA
        : UiStates.CONNECT_DEVICE,
      { setBack: true },
    );

  // Cancel leaves adding a vehicle altogether: back to the vehicle list.
  const handleCancel = () => setUiState(UiStates.VEHICLE_MANAGER);

  if (!found && !failed) {
    return (
      <Screen>
        <ScreenHeader title={t('compat.checking')} host={getRedirectHost(redirectUri)} />
        <div className="flex justify-center py-8 text-muted" role="status">
          <Dots />
        </div>
      </Screen>
    );
  }

  const actions = (
    <ActionBar className="[&>div]:flex-col">
      {isCompatible ? (
        <Button fullWidth onClick={handleContinue}>
          {t('compat.add')}
        </Button>
      ) : (
        <Button fullWidth onClick={goBack}>
          {t('compat.try_another')}
        </Button>
      )}
      <Button variant="ghost" fullWidth onClick={handleCancel}>
        {t('common.cancel')}
      </Button>
    </ActionBar>
  );

  return (
    <Screen actions={actions}>
      <DoneHeader
        tone={isCompatible ? 'positive' : 'negative'}
        icon={
          isCompatible ? (
            <CheckCircleIcon className="size-[26px]" />
          ) : (
            <ExclamationTriangleIcon className="size-[26px]" />
          )
        }
        title={
          found
            ? t('compat.supported', { vehicle: found.name })
            : t('compat.unsupported_generic')
        }
      >
        {isCompatible
          ? t('compat.supported_body', { appName })
          : t('compat.unsupported_body')}
      </DoneHeader>
    </Screen>
  );
};
