import { useCallback, useEffect, useRef, useState } from 'react';

import { useAuthContext } from '../../context/AuthContext';
import { useT } from '../../i18n';
import type { V2User } from '../../services/v2/accountsV2';
import { fetchOwned, type OwnedVehicle } from '../../services/v2/nodeCars';
import {
  type ConnectedVehicle,
  fetchConnected,
  RelayError,
} from '../../services/v2/nodeRelay';
import { useVehicleName } from '../Vehicles/VehicleRow';
import { reportNodeFailure } from './reportNodeFailure';

export type NodeVehicles = { owned: OwnedVehicle[]; connected: ConnectedVehicle[] };

/**
 * The wallet's vehicles and which of them are connected to a node, for both
 * views of /connect-node. Two reads with the session the person signed in with:
 * nothing is signed, and nothing about accounts v2 is touched.
 */
export const useNodeVehicles = () => {
  const { user, jwt } = useAuthContext();
  const vehicleName = useVehicleName();
  const t = useT();
  const [data, setData] = useState<NodeVehicles | null>(null);
  const [failed, setFailed] = useState<'signed_out' | 'failed' | null>(null);
  const latest = useRef(0);
  const owner = user.smartContractAddress;

  const reload = useCallback(async (): Promise<void> => {
    const load = ++latest.current;
    setFailed(null);
    try {
      if (!owner) throw new Error('The account has no wallet address yet');
      const [owned, connected] = await Promise.all([
        fetchOwned(owner),
        fetchConnected(jwt),
      ]);
      if (load === latest.current) setData({ owned, connected });
    } catch (error) {
      if (load !== latest.current) return;
      reportNodeFailure('load', error);
      const signedOut = error instanceof RelayError && error.code === 'unauthorized';
      setFailed(signedOut ? 'signed_out' : 'failed');
    }
  }, [owner, jwt]);

  useEffect(() => {
    void reload();
  }, [reload]);

  /** "2021 Ford Bronco", or the token id of one the wallet no longer owns. */
  const nameOf = (tokenId: number): string => {
    const vehicle = data?.owned.find((v) => v.tokenId === tokenId);
    const name = vehicle && vehicleName(vehicle);
    return name || t('vehicle.id', { id: tokenId });
  };

  return { user: user as V2User, jwt, data, failed, reload, nameOf };
};
