import { smsSignInEnabled, v2CarsEnabled, v2ShareRequest } from '../featureFlags';

const ON = {
  REACT_APP_V2_CARS: 'true',
  REACT_APP_ACCOUNTS_V2_SENDS: 'true',
  REACT_APP_ENVIRONMENT: 'dev',
  REACT_APP_ORG_HOST_URL: 'https://org-host.const1.dimo.xyz',
};
const saved = { ...process.env };

beforeEach(() => Object.assign(process.env, ON));
afterEach(() => {
  process.env = { ...saved };
});

describe('v2CarsEnabled', () => {
  it('is on with the flag, v2 sessions, the org host and an environment other than prod', () => {
    expect(v2CarsEnabled()).toBe(true);
  });

  it.each(['dev', 'development', 'local'])('is on in %s', (environment) => {
    process.env.REACT_APP_ENVIRONMENT = environment;
    expect(v2CarsEnabled()).toBe(true);
  });

  // Fails closed: only the named development environments.
  it.each([undefined, '', 'staging', 'prod', 'production', 'DEV'])(
    'is off with REACT_APP_ENVIRONMENT=%j',
    (environment) => {
      if (environment === undefined) delete process.env.REACT_APP_ENVIRONMENT;
      else process.env.REACT_APP_ENVIRONMENT = environment;
      expect(v2CarsEnabled()).toBe(false);
    },
  );

  it.each([undefined, '', '  '])('is off without the org host URL (%j)', (url) => {
    if (url === undefined) delete process.env.REACT_APP_ORG_HOST_URL;
    else process.env.REACT_APP_ORG_HOST_URL = url;
    expect(v2CarsEnabled()).toBe(false);
  });

  it('is off without v2 sessions', () => {
    process.env.REACT_APP_ACCOUNTS_V2_SENDS = 'false';
    expect(v2CarsEnabled()).toBe(false);
  });

  it.each(['false', 'TRUE', '1'])('is off with REACT_APP_V2_CARS=%s', (value) => {
    process.env.REACT_APP_V2_CARS = value;
    expect(v2CarsEnabled()).toBe(false);
  });
});

describe('v2ShareRequest', () => {
  const APP = 'did:dimo:appappappappappappappapp';

  it('is a share request from an app DID with the flag on', () => {
    expect(v2ShareRequest(APP, 'VEHICLE_MANAGER')).toBe(true);
  });

  it.each(['EMAIL_INPUT', 'ACCOUNT_MANAGER', 'SIGN_MESSAGE', undefined])(
    'is no other entry state (%s)',
    (entryState) => {
      expect(v2ShareRequest(APP, entryState)).toBe(false);
    },
  );

  it('is no v1 client ID, and nothing with the flag off', () => {
    expect(
      v2ShareRequest('0x2222222222222222222222222222222222222222', 'VEHICLE_MANAGER'),
    ).toBe(false);
    process.env.REACT_APP_ENVIRONMENT = 'staging';
    expect(v2ShareRequest(APP, 'VEHICLE_MANAGER')).toBe(false);
  });
});

describe('smsSignInEnabled', () => {
  it.each([
    [undefined, false],
    ['false', false],
    ['TRUE', false],
    ['1', false],
    ['true', true],
  ])('REACT_APP_SMS_SIGN_IN=%s → %s', (value, on) => {
    if (value === undefined) delete process.env.REACT_APP_SMS_SIGN_IN;
    else process.env.REACT_APP_SMS_SIGN_IN = value;
    expect(smsSignInEnabled()).toBe(on);
  });
});
