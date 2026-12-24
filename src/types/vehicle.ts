export interface VehicleFilters {
  vehicleTokenIds?: string[];
  vehicleMakes?: string[];
  powertrainTypes?: string[];
}

export type IParams = {
  ownerAddress: `0x${string}` | null;
  targetGrantee: `0x${string}` | null;
  cursor: string;
  direction: string;
  filters?: VehicleFilters;
};

export type VehiclePermissionsAction = 'revoke' | 'extend' | 'update';

/** The vehicle a VIN lookup found, handed on to the screen that connects it. */
export interface VehicleToAdd {
  /** "2021 Ford Bronco" */
  name: string;
  vin: string;
  deviceDefinitionId: string;
}
