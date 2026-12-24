/**
 * What tesla-oracle's go-transactions returns to sign, and the hash go-ethereum
 * gives it: the browser has to sign the same one.
 */
export const VEHICLE_MINT = {
  types: {
    EIP712Domain: [
      {
        name: 'name',
        type: 'string',
      },
      {
        name: 'version',
        type: 'string',
      },
      {
        name: 'chainId',
        type: 'uint256',
      },
      {
        name: 'verifyingContract',
        type: 'address',
      },
    ],
    MintVehicleWithDeviceDefinitionSign: [
      {
        name: 'manufacturerNode',
        type: 'uint256',
      },
      {
        name: 'owner',
        type: 'address',
      },
      {
        name: 'deviceDefinitionId',
        type: 'string',
      },
      {
        name: 'attributes',
        type: 'string[]',
      },
      {
        name: 'infos',
        type: 'string[]',
      },
    ],
  },
  primaryType: 'MintVehicleWithDeviceDefinitionSign',
  domain: {
    name: 'DIMO',
    version: '1',
    chainId: '0x89',
    verifyingContract: '0xFA8beC73cebB9D88FF88a2f75E7D7312f2Fd39EC',
    salt: '',
  },
  message: {
    attributes: ['Make', 'Model', 'Year'],
    deviceDefinitionId: 'tesla_model-y_2025',
    infos: ['Tesla', 'Model Y', '2025'],
    manufacturerNode: '0x83',
    owner: '0x1234567890AbcdEF1234567890aBcdef12345678',
  },
};

export const VEHICLE_MINT_HASH =
  '0xe0e41475438380aaab3e56eca89b020abaa1460821aefb61139e3d0423c10a82';

export const DEVICE_MINT = {
  types: {
    EIP712Domain: [
      {
        name: 'name',
        type: 'string',
      },
      {
        name: 'version',
        type: 'string',
      },
      {
        name: 'chainId',
        type: 'uint256',
      },
      {
        name: 'verifyingContract',
        type: 'address',
      },
    ],
    MintSyntheticDeviceSign: [
      {
        name: 'connectionId',
        type: 'uint256',
      },
      {
        name: 'vehicleNode',
        type: 'uint256',
      },
    ],
  },
  primaryType: 'MintSyntheticDeviceSign',
  domain: {
    name: 'DIMO',
    version: '1',
    chainId: '0x89',
    verifyingContract: '0xFA8beC73cebB9D88FF88a2f75E7D7312f2Fd39EC',
    salt: '',
  },
  message: {
    connectionId: '0x5465736c61000000000000000000000000000000000000000000000000000000',
    vehicleNode: '0x7a123',
  },
};

export const DEVICE_MINT_HASH =
  '0xa494e0b7da6ce64e634bc6b82e6e0d2a6c1ada3f3fb0bce77ed2b4cc3fef83cb';
