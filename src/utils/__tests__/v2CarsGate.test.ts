import {
  appDidSignIn,
  appDidsAllowed,
  connectNodeAllowed,
  v2CarsAllowed,
  v2ShareRequest,
} from '../v2CarsGate';

const ON = {
  REACT_APP_ORG_HOST_URL: 'https://org-host.const1.dimo.xyz',
  REACT_APP_DAUTH_URL: 'https://auth.dev.dimo.org',
  REACT_APP_DID_DIRECTORY_URL: 'https://did.dev.dimo.org',
};
const saved = { ...process.env };

beforeEach(() => Object.assign(process.env, ON));
afterEach(() => {
  process.env = { ...saved };
});

// Any environment, unset included: the gate is the config alone (R5).
const ENVIRONMENTS = [undefined, '', 'dev', 'development', 'local', 'staging', 'prod'];
const setEnvironment = (environment: string | undefined) => {
  if (environment === undefined) delete process.env.REACT_APP_ENVIRONMENT;
  else process.env.REACT_APP_ENVIRONMENT = environment;
};

describe('v2CarsAllowed', () => {
  it.each(ENVIRONMENTS)('is on with the org host, in any environment (%j)', (env) => {
    setEnvironment(env);
    expect(v2CarsAllowed()).toBe(true);
  });

  it.each(ENVIRONMENTS)('is off without the org host, in any environment (%j)', (env) => {
    setEnvironment(env);
    delete process.env.REACT_APP_ORG_HOST_URL;
    expect(v2CarsAllowed()).toBe(false);
  });

  it.each([undefined, '', '  '])('is off with no org host URL (%j)', (url) => {
    if (url === undefined) delete process.env.REACT_APP_ORG_HOST_URL;
    else process.env.REACT_APP_ORG_HOST_URL = url;
    expect(v2CarsAllowed()).toBe(false);
  });

  it('needs nothing else', () => {
    delete process.env.REACT_APP_DAUTH_URL;
    delete process.env.REACT_APP_DID_DIRECTORY_URL;
    expect(v2CarsAllowed()).toBe(true);
  });
});

describe('connectNodeAllowed', () => {
  const RELAY = 'https://node-relay.example';
  it('needs the relay and everything cars need: cars alone don’t turn it on', () => {
    expect(connectNodeAllowed()).toBe(false);
    process.env.REACT_APP_NODE_RELAY_URL = ' ';
    expect(connectNodeAllowed()).toBe(false);
    process.env.REACT_APP_NODE_RELAY_URL = RELAY;
    expect(connectNodeAllowed()).toBe(true);
  });

  it.each(Object.keys(ON))('is off without %s', (name) => {
    process.env.REACT_APP_NODE_RELAY_URL = RELAY;
    delete process.env[name];
    expect(connectNodeAllowed()).toBe(false);
  });
});

describe('appDidsAllowed', () => {
  it.each(ENVIRONMENTS)(
    'is on with the org host, dauth and the directory (%j)',
    (env) => {
      setEnvironment(env);
      expect(appDidsAllowed()).toBe(true);
    },
  );

  it.each([
    'REACT_APP_ORG_HOST_URL',
    'REACT_APP_DAUTH_URL',
    'REACT_APP_DID_DIRECTORY_URL',
  ] as const)('is off without %s, even in development', (name) => {
    process.env.REACT_APP_ENVIRONMENT = 'dev';
    process.env[name] = ' ';
    expect(appDidsAllowed()).toBe(false);
    delete process.env[name];
    expect(appDidsAllowed()).toBe(false);
  });
});

const APP = 'did:dimo:appappappappappappappapp';
const V1 = '0x2222222222222222222222222222222222222222';

describe('v2ShareRequest', () => {
  it('is a share request from an app DID', () => {
    expect(v2ShareRequest(APP, 'VEHICLE_MANAGER')).toBe(true);
  });

  it.each(['EMAIL_INPUT', 'ACCOUNT_MANAGER', 'SIGN_MESSAGE', undefined])(
    'is no other entry state (%s)',
    (entryState) => {
      expect(v2ShareRequest(APP, entryState)).toBe(false);
    },
  );

  it('is no v1 client ID, and nothing without the config', () => {
    expect(v2ShareRequest(V1, 'VEHICLE_MANAGER')).toBe(false);
    delete process.env.REACT_APP_DID_DIRECTORY_URL;
    expect(v2ShareRequest(APP, 'VEHICLE_MANAGER')).toBe(false);
  });
});

describe('appDidSignIn', () => {
  it('is a plain login from an app DID', () => {
    expect(appDidSignIn(APP, 'EMAIL_INPUT')).toBe(true);
  });

  it.each([
    'VEHICLE_MANAGER',
    'ACCOUNT_MANAGER',
    'SIGN_MESSAGE',
    'ADVANCED_TRANSACTION',
    'PROVISION_DEVELOPER_LICENSE',
    'CONNECTED_APPS',
    'LOGOUT',
    undefined,
  ])('is no other entry state (%s)', (entryState) => {
    expect(appDidSignIn(APP, entryState)).toBe(false);
  });

  it('is no v1 client ID, and nothing without the config', () => {
    expect(appDidSignIn(V1, 'EMAIL_INPUT')).toBe(false);
    delete process.env.REACT_APP_DAUTH_URL;
    expect(appDidSignIn(APP, 'EMAIL_INPUT')).toBe(false);
  });
});
