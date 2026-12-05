import { v2CarsAllowed, v2ShareRequest } from '../v2CarsGate';

const ON = {
  REACT_APP_ENVIRONMENT: 'dev',
  REACT_APP_ORG_HOST_URL: 'https://org-host.const1.dimo.xyz',
};
const saved = { ...process.env };

beforeEach(() => Object.assign(process.env, ON));
afterEach(() => {
  process.env = { ...saved };
});

describe('v2CarsAllowed', () => {
  it('is on with the org host in a development environment', () => {
    expect(v2CarsAllowed()).toBe(true);
  });

  it.each(['dev', 'development', 'local'])('is on in %s', (environment) => {
    process.env.REACT_APP_ENVIRONMENT = environment;
    expect(v2CarsAllowed()).toBe(true);
  });

  // Fails closed: only the named development environments.
  it.each([undefined, '', 'staging', 'prod', 'production', 'DEV'])(
    'is off with REACT_APP_ENVIRONMENT=%j',
    (environment) => {
      if (environment === undefined) delete process.env.REACT_APP_ENVIRONMENT;
      else process.env.REACT_APP_ENVIRONMENT = environment;
      expect(v2CarsAllowed()).toBe(false);
    },
  );

  it.each([undefined, '', '  '])('is off without the org host URL (%j)', (url) => {
    if (url === undefined) delete process.env.REACT_APP_ORG_HOST_URL;
    else process.env.REACT_APP_ORG_HOST_URL = url;
    expect(v2CarsAllowed()).toBe(false);
  });
});

describe('v2ShareRequest', () => {
  const APP = 'did:dimo:appappappappappappappapp';

  it('is a share request from an app DID', () => {
    expect(v2ShareRequest(APP, 'VEHICLE_MANAGER')).toBe(true);
  });

  it.each(['EMAIL_INPUT', 'ACCOUNT_MANAGER', 'SIGN_MESSAGE', undefined])(
    'is no other entry state (%s)',
    (entryState) => {
      expect(v2ShareRequest(APP, entryState)).toBe(false);
    },
  );

  it('is no v1 client ID, and nothing outside development', () => {
    expect(
      v2ShareRequest('0x2222222222222222222222222222222222222222', 'VEHICLE_MANAGER'),
    ).toBe(false);
    process.env.REACT_APP_ENVIRONMENT = 'staging';
    expect(v2ShareRequest(APP, 'VEHICLE_MANAGER')).toBe(false);
  });
});
