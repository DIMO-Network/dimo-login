import React, { useEffect } from 'react';

import { useAuthContext } from '../../context/AuthContext';
import { useDevCredentials } from '../../context/DevCredentialsContext';
import { useUIManager } from '../../context/UIManagerContext';
import { UiStates } from '../../enums';
import { lazyScreen } from '../../screens';
import { VehicleManagerMandatoryParams } from '../../types/params';
import { shouldResumeTesla } from '../../utils/teslaFlow';
import { v2ShareRequest } from '../../utils/v2CarsGate';
import SelectVehicles from './SelectVehicles';

// The v2 share screen and the accounts SDK it reaches load only when shown.
const ShareRequest = lazyScreen(() =>
  import('./v2/ShareRequest').then((m) => ({ default: m.ShareRequest })),
);

/**
 * The share-vehicles flow's entry: the request, then the vehicle list. Where
 * v2 cars are allowed (v2CarsGate), a share request whose clientId is an app
 * DID shares cars on the org host instead (ShareRequest).
 */
export const VehicleManager: React.FC = () => {
  const { clientId, entryState, permissionTemplateId, permissions } =
    useDevCredentials<VehicleManagerMandatoryParams>();
  const { setComponentData, setUiState } = useUIManager();
  const { user } = useAuthContext();

  // ManageVehicle reads the request from componentData.
  useEffect(() => {
    setComponentData({
      ...(permissionTemplateId && { permissionTemplateId }),
      ...(permissions && { permissions }),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [permissionTemplateId, permissions]);

  // Back from Tesla or the plan's checkout, or reloaded while connecting a
  // Tesla: that step goes on, with this list behind it.
  const resumeTesla = shouldResumeTesla({ owner: user?.smartContractAddress, clientId });
  useEffect(() => {
    if (resumeTesla) setUiState(UiStates.CONNECT_TESLA, { setBack: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resumeTesla]);

  if (resumeTesla) return null;
  if (v2ShareRequest(clientId, entryState)) return <ShareRequest />;
  // Missing permissions are reported by the entry validations.
  if (!permissionTemplateId && !permissions) return null;
  return <SelectVehicles />;
};

export default VehicleManager;
