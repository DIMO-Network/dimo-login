import { v2CarsEnabled } from '../featureFlags';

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

  it('is off in prod', () => {
    process.env.REACT_APP_ENVIRONMENT = 'prod';
    expect(v2CarsEnabled()).toBe(false);
  });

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
