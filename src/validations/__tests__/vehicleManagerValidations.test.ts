/* eslint-disable import/first -- vi.mock calls must precede the imports they mock */
// The package ships ESM only; mirror its numeric Permission enum, reverse keys included.
vi.mock('@dimo-network/transactions', () => {
  const names = [
    'GetNonLocationHistory',
    'ExecuteCommands',
    'GetCurrentLocation',
    'GetLocationHistory',
    'GetVINCredential',
    'GetLiveData',
    'GetRawData',
    'GetApproximateLocation',
  ];
  const Permission: Record<string | number, string | number> = {};
  names.forEach((name, i) => {
    Permission[name] = i + 1;
    Permission[i + 1] = name;
  });
  return { Permission };
});

import { vehicleManagerValidations } from '../vehicleManagerValidations';
import type { AllParams } from '../../types';

const check = (permissions: string) =>
  vehicleManagerValidations.validatePermissionParams({ permissions } as AllParams);

describe('permission strings', () => {
  it('take one digit per permission, up to eight', () => {
    expect(check('1').isValid).toBe(true);
    expect(check('11111111').isValid).toBe(true);
  });

  it('reject a ninth digit and say the limit is eight', () => {
    const result = check('111111111');
    expect(result.isValid).toBe(false);
    expect(result.error?.message).toEqual(
      expect.objectContaining({ params: { max: 8 } }),
    );
  });

  it('reject anything but 0 and 1', () => {
    expect(check('12').isValid).toBe(false);
  });
});

describe('what a request asks for', () => {
  const V2 = {
    REACT_APP_V2_CARS: 'true',
    REACT_APP_ACCOUNTS_V2_SENDS: 'true',
    REACT_APP_ENVIRONMENT: 'dev',
    REACT_APP_ORG_HOST_URL: 'https://org-host.example',
  };
  const APP = 'did:dimo:appappappappappappappapp';
  const asks = (params: Record<string, unknown>) =>
    vehicleManagerValidations.validatePermissionTemplate({
      entryState: 'VEHICLE_MANAGER',
      ...params,
    } as unknown as AllParams).isValid;

  beforeEach(() => Object.assign(process.env, V2));
  afterEach(() => Object.keys(V2).forEach((key) => delete process.env[key]));

  it('takes v2 abilities in place of permissions from an app DID', () => {
    expect(asks({ clientId: APP, abilities: 'raw:read' })).toBe(true);
  });

  it('still needs permissions from a v1 client ID, or with the flag off', () => {
    expect(
      asks({
        clientId: '0x2222222222222222222222222222222222222222',
        abilities: 'raw:read',
      }),
    ).toBe(false);
    process.env.REACT_APP_ENVIRONMENT = 'prod';
    expect(asks({ clientId: APP, abilities: 'raw:read' })).toBe(false);
  });

  it('needs something from an app DID too', () => {
    expect(asks({ clientId: APP })).toBe(false);
  });
});
