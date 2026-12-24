/* eslint-disable import/first -- vi.mock calls must precede the imports they mock */
/**
 * The whole Tesla step against a stubbed tesla-oracle and app backend: the
 * real screens, hook and clients, with only fetch, the wallet and the page's
 * navigation standing in.
 */
import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';

const OWNER = '0x1234567890AbcdEF1234567890aBcdef12345678';
const CLIENT_ID = '0x2222222222222222222222222222222222222222';

const mockAuth = {
  user: { email: 'jun@example.com', smartContractAddress: OWNER as string | null },
  jwt: 'app-jwt',
  validateSession: vi.fn(),
  switchAccount: vi.fn(),
};
vi.mock('../../../context/AuthContext', () => ({ useAuthContext: () => mockAuth }));
vi.mock('../../../context/DevCredentialsContext', () => ({
  useDevCredentials: () => ({
    clientId: CLIENT_ID,
    devLicenseAlias: 'Acme',
    redirectUri: 'https://acme.example/callback',
    permissions: '11',
  }),
}));
vi.mock('../../../context/OraclesContext', () => ({
  useOracles: () => ({ onboardingEnabled: true }),
}));
const mockUi = {
  componentData: null as unknown,
  entryState: 'VEHICLE_MANAGER',
  setUiState: vi.fn(),
  setBusy: vi.fn(),
};
vi.mock('../../../context/UIManagerContext', () => ({ useUIManager: () => mockUi }));
const mockSign = vi.fn();
const mockLoginToken = vi.fn();
vi.mock('../../../services/walletLoader', () => ({
  signInStepsWithSigner: async () => ({
    getKernelSigner: () => ({ signTypedData: mockSign }),
    getLoginToken: mockLoginToken,
  }),
}));
vi.mock('../../../utils/navigate', () => ({ goTo: vi.fn() }));
vi.mock('@sentry/react', () => ({
  captureException: vi.fn(),
  captureMessage: vi.fn(),
  withScope: vi.fn(),
}));

import { captureException } from '@sentry/react';

import {
  DEVICE_MINT,
  VEHICLE_MINT,
} from '../../../services/__tests__/fixtures/teslaMintPayloads';
import { readFlowSnapshot, saveFlowSnapshot } from '../../../utils/flowSnapshot';
import { goTo } from '../../../utils/navigate';
import {
  getConnectedCar,
  readTeslaProgress,
  resetTeslaFlow,
  saveTeslaProgress,
  shouldResumeTesla,
} from '../../../utils/teslaFlow';
import { captureTeslaReturn } from '../../../utils/teslaReturn';
import { ConnectTesla } from '../ConnectTesla';

const WHO = { owner: OWNER, clientId: CLIENT_ID };
const VIN = '7SAYGDEE1SA000001';
const VIN2 = '5YJ3E1EA1KF000002';
const DEV_REGISTRY = { verifyingContract: '0x5eAA326fB2fc97fAcCe6A79A304876daD0F2e96c' };
const newCarPayload = {
  ...VEHICLE_MINT,
  domain: { ...VEHICLE_MINT.domain, ...DEV_REGISTRY, chainId: '0x13882' },
};
const reconnectPayload = {
  ...DEVICE_MINT,
  domain: { ...DEVICE_MINT.domain, ...DEV_REGISTRY, chainId: '0x13882' },
};

type Reply = { status?: number; body: unknown } | 'offline';
type Handler = (request: {
  body: any;
  query: URLSearchParams;
  auth?: string;
}) => Reply | unknown;
const ok = (body: unknown): Reply => ({ body });
const refuse = (status: number, reason?: string): Reply => ({ status, body: { reason } });
/** Answers in turn; the last one stays. */
const inTurn = (...replies: Reply[]): Handler => {
  let i = 0;
  return () => replies[Math.min(i++, replies.length - 1)];
};

const PLAN = {
  live: false,
  required: true,
  countryKnown: true,
  price: 8.99,
  currency: 'usd',
  trialDays: 14,
};
const carEntry = (vin: string, model = 'Model Y', year = 2025) => ({
  externalId: '1',
  vin,
  definition: { id: `tesla_${model}_${year}`, make: 'Tesla', model, year },
});

let routes: Record<string, Handler>;
let calls: { route: string; body: any; auth?: string }[];
const callsTo = (route: string) => calls.filter((call) => call.route === route);

const defaults = (): Record<string, Handler> => ({
  'GET /v1/settings': () =>
    ok({
      authUrl: 'https://fleet-auth.prd.vn.cloud.tesla.com/oauth2/v3/authorize',
      clientId: 'tesla-client',
      redirectUri: 'https://oracle.example/ignored',
      virtualKeyUrl: 'https://tesla.com/_ak/auth.drivedimo.com',
    }),
  'POST /v1/vehicles': () => ok({ vehicles: [carEntry(VIN)] }),
  'POST /v1/reauthenticate': () => ok({ vehicles: [carEntry(VIN)] }),
  'POST /v1/disconnected': ({ body }) =>
    ok({ active: [], disconnected: [], new: body.vins }),
  'GET /v1/virtual-key': () => ok({ status: 'Paired', action: 'set_telemetry_config' }),
  'POST /v1/vehicle/verify': ({ body }) =>
    ok({
      statuses: [{ vin: body.vins[0].vin, status: 'Success', details: 'Ready to mint' }],
    }),
  'GET /v1/vehicle/mint': ({ query }) =>
    ok({ vinMintingData: [{ vin: query.get('vins'), typedData: newCarPayload }] }),
  'POST /v1/vehicle/mint': () => ok({ statuses: [{ vin: VIN, status: 'Pending' }] }),
  'GET /v1/vehicle/mint/status': ({ query }) =>
    ok({ statuses: [{ vin: query.get('vins'), status: 'Success' }] }),
  'POST /v1/vehicle/finalize': ({ body }) =>
    ok({ vehicles: [{ vin: body.vins[0], vehicleTokenId: 42 }] }),
  'GET /v1/42/status': () => ok({ action: 'telemetry_configured' }),
  'POST /v1/telemetry/42/start': () => ok({ message: 'ok' }),
  'GET /login-with-dimo/tesla/plan': () =>
    ok({ price: 8.99, currency: 'usd', trialDays: 14 }),
  'GET /login-with-dimo/tesla/42/plan': () => ok(PLAN),
  'POST /login-with-dimo/tesla/42/checkout': () =>
    ok({ live: false, checkoutUrl: 'https://checkout.stripe.com/c/pay/x' }),
});

const fakeFetch = async (input: string, init: RequestInit = {}) => {
  const url = new URL(input);
  const route = `${init.method ?? 'GET'} ${url.pathname}`;
  const body = init.body ? JSON.parse(init.body as string) : undefined;
  const auth = (init.headers as Record<string, string>)?.Authorization;
  calls.push({ route, body, auth });
  const handler = routes[route];
  if (!handler) throw new Error(`Nothing answers ${route}`);
  const reply = (await handler({ body, query: url.searchParams, auth })) as Reply;
  if (reply === 'offline') throw new TypeError('Failed to fetch');
  return new Response(JSON.stringify(reply.body), { status: reply.status ?? 200 });
};

/** Lets everything in flight finish, polls' waits included. */
const settle = async (ms = 0) => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
};

/** Comes back from Tesla or the checkout, as DevCredentialsContext reads it. */
const comeBackWith = (query: string) => {
  // Leaving always saves how far it got.
  if (!readTeslaProgress(WHO)) saveTeslaProgress(WHO, {});
  const flowRef = saveFlowSnapshot({ clientId: CLIENT_ID });
  const state = encodeURIComponent(JSON.stringify({ provider: 'tesla', flowRef }));
  window.history.replaceState(null, '', `/v1?${query}&state=${state}`);
  captureTeslaReturn();
};

const open = async () => {
  const view = render(<ConnectTesla />);
  await settle(1);
  return view;
};
const heading = () => screen.getByRole('heading', { level: 1 }).textContent;
const press = async (name: string | RegExp, ms = 0) => {
  fireEvent.click(screen.getByRole('button', { name }));
  await settle(ms);
};
const toList = () => mockUi.setUiState.mock.calls.some(([s]) => s === 'VEHICLE_MANAGER');
const savedCar = { ...carEntry(VIN).definition, definitionId: 'd', vin: VIN };
const connected = { car: savedCar, tokenId: 42 };

beforeEach(() => {
  vi.useFakeTimers();
  sessionStorage.clear();
  resetTeslaFlow();
  window.history.replaceState(null, '', '/');
  routes = defaults();
  calls = [];
  vi.stubGlobal('fetch', fakeFetch);
  mockUi.componentData = null;
  mockAuth.user = { email: 'jun@example.com', smartContractAddress: OWNER };
  mockAuth.jwt = 'app-jwt';
  mockAuth.validateSession.mockResolvedValue(true);
  mockSign.mockResolvedValue('0xsigned');
  mockLoginToken.mockResolvedValue('login-token');
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('before Tesla', () => {
  it('says what Tesla will ask and what it costs, then leaves for Tesla', async () => {
    await open();
    expect(heading()).toBe('Connect your Tesla');
    expect(screen.getByText('Vehicle location')).toBeInTheDocument();
    expect(
      screen.getByText(/\$8\.99 a month per car, after 14 free days/),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/You can leave out the recommended ones/),
    ).toBeInTheDocument();

    await press('Continue to Tesla');
    const url = new URL(vi.mocked(goTo).mock.calls[0][0]);
    expect(url.hostname).toBe('fleet-auth.prd.vn.cloud.tesla.com');
    expect(url.searchParams.get('client_id')).toBe('tesla-client');
    // The app's request waits here for the way back.
    const { flowRef } = JSON.parse(url.searchParams.get('state')!);
    expect(readFlowSnapshot(flowRef)).toMatchObject({
      clientId: CLIENT_ID,
      permissions: '11',
      entryState: 'VEHICLE_MANAGER',
    });
  });

  it('goes without the price when the backend doesn’t answer', async () => {
    routes['GET /login-with-dimo/tesla/plan'] = () => 'offline';
    await open();
    expect(screen.getByText(/You see the price before you pay/)).toBeInTheDocument();
  });

  it('stays when the browser blocks storage: the way back couldn’t be trusted', async () => {
    await open();
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    await press('Continue to Tesla');
    expect(goTo).not.toHaveBeenCalled();
    expect(screen.getByText(/blocking site storage/)).toBeInTheDocument();
    setItem.mockRestore();
  });

  it('never leaves for an address that isn’t Tesla’s', async () => {
    routes['GET /v1/settings'] = () =>
      ok({ authUrl: 'https://evil.example/a', clientId: 'x', virtualKeyUrl: '' });
    await open();
    await press('Continue to Tesla');
    expect(goTo).not.toHaveBeenCalled();
    expect(heading()).toBe('Couldn’t connect your Tesla');
  });

  it('can be pressed again after Back from Tesla, when the browser kept the page', async () => {
    await open();
    await press('Continue to Tesla');
    expect(screen.getByRole('button', { name: /Continue to Tesla/ })).toHaveAttribute(
      'aria-busy',
      'true',
    );
    act(() => {
      window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
    });
    expect(screen.getByRole('button', { name: 'Continue to Tesla' })).not.toHaveAttribute(
      'aria-busy',
    );
  });

  it('waits for the stored session when opened straight onto this step', async () => {
    mockAuth.jwt = '';
    await open();
    expect(calls).toEqual([]);
  });
});

describe('back from Tesla', () => {
  it.each([
    ['error=login_cancelled', undefined, /didn’t finish signing in to Tesla/],
    ['code=c', refuse(401, 'missing_scopes'), /Allow both on Tesla’s page/],
    ['code=c', refuse(400, 'invalid_auth_code'), /already used or ran out/],
    ['code=c', refuse(401, 'tesla_login_required'), /sign-in ran out/],
  ])('%s, answered %j: asks to sign in again', async (query, reply, notice) => {
    if (reply) routes['POST /v1/vehicles'] = () => reply;
    comeBackWith(query);
    await open();
    expect(heading()).toBe('Connect your Tesla');
    expect(screen.getByRole('alert')).toHaveTextContent(notice);
    expect(screen.getByRole('button', { name: 'Continue to Tesla' })).toBeInTheDocument();
  });

  it('sends the code once, with the address Tesla sent it to', async () => {
    comeBackWith('code=one-time');
    await open();
    expect(callsTo('POST /v1/vehicles')).toEqual([
      {
        route: 'POST /v1/vehicles',
        auth: 'Bearer app-jwt',
        body: {
          authorizationCode: 'one-time',
          redirectUri: `${window.location.origin}/v1`,
        },
      },
    ]);
    expect(window.location.search).not.toContain('one-time');
  });

  it('offers another account when this one has no cars', async () => {
    routes['POST /v1/vehicles'] = () => ok({ vehicles: [] });
    comeBackWith('code=c');
    await open();
    expect(heading()).toBe('No cars on this Tesla account');
    await press('Use another Tesla account');
    const url = new URL(vi.mocked(goTo).mock.calls[0][0]);
    expect(url.searchParams.get('prompt')).toBe('login');
  });

  it.each([
    [refuse(424, 'vin_not_supported'), /can’t read any car/],
    [refuse(502), /Tesla isn’t answering/],
    ['offline' as const, /DIMO didn’t answer/],
  ])('explains a list that doesn’t come (%j)', async (reply, text) => {
    routes['POST /v1/vehicles'] = () => reply;
    comeBackWith('code=c');
    await open();
    expect(heading()).toBe('Couldn’t connect your Tesla');
    expect(screen.getByRole('alert')).toHaveTextContent(text);
  });

  it('asks Tesla again, not with the used code, when the list didn’t come', async () => {
    routes['POST /v1/vehicles'] = () => 'offline';
    comeBackWith('code=c');
    await open();
    await press('Try again');
    expect(heading()).toBe('Connect your Tesla');
    expect(callsTo('POST /v1/vehicles')).toHaveLength(1);
  });

  it('offers another account when DIMO can’t read any car on this one', async () => {
    routes['POST /v1/vehicles'] = () => refuse(424, 'vin_not_supported');
    comeBackWith('code=c');
    await open();
    await press('Use another Tesla account');
    expect(vi.mocked(goTo).mock.calls[0][0]).toContain('prompt=login');
  });

  it('is nothing to whoever signs in next', async () => {
    comeBackWith('code=c');
    mockAuth.user = { email: 'kai@example.com', smartContractAddress: '0xsomeone' };
    await open();
    expect(heading()).toBe('Connect your Tesla');
    expect(callsTo('POST /v1/vehicles')).toEqual([]);
  });

  it('lists several cars with where each stands, and picks none itself', async () => {
    routes['POST /v1/vehicles'] = () =>
      ok({
        vehicles: [
          carEntry(VIN),
          carEntry(VIN2, 'Model 3', 2019),
          carEntry('X1', 'Model S', 2016),
          carEntry('X2', 'Model X', 2020),
        ],
      });
    routes['POST /v1/disconnected'] = () =>
      ok({
        active: [{ vin: VIN2, vehicleTokenId: 42 }],
        disconnected: [{ vin: 'X1', vehicleTokenId: 7 }],
        new: [VIN],
      });
    comeBackWith('code=c');
    await open();
    expect(heading()).toBe('Choose your Tesla');
    const option = (name: RegExp) => screen.getByRole('radio', { name });
    expect(option(/2025 Tesla Model Y.*0001.*Ready to connect/)).not.toBeChecked();
    expect(option(/Model 3.*Already connected/)).toBeInTheDocument();
    expect(option(/Model S.*Disconnected/)).toBeInTheDocument();
    expect(option(/Model X.*another DIMO account/)).toBeInTheDocument();
    const connect = screen.getByRole('button', { name: 'Connect this car' });
    expect(connect).toHaveAttribute('aria-disabled', 'true');
    expect(connect).toHaveAccessibleDescription('Choose a car to connect.');
  });

  it('picks the car looked up before leaving', async () => {
    routes['POST /v1/vehicles'] = () =>
      ok({ vehicles: [carEntry(VIN), carEntry(VIN2, 'Model 3', 2019)] });
    mockUi.componentData = {
      vehicleToAdd: { vin: '', deviceDefinitionId: 'tesla_Model 3_2019' },
    };
    const { unmount } = await open();
    await press('Continue to Tesla');
    const saved = sessionStorage.getItem('dimo_login_tesla')!;
    // Leaving the page doesn't unmount the screen; undo what unmounting clears.
    unmount();
    sessionStorage.setItem('dimo_login_tesla', saved);
    mockUi.componentData = null;
    comeBackWith('code=c');
    await open();
    expect(screen.getByRole('radio', { name: /Model 3/ })).toBeChecked();
  });
});

describe('creating the car', () => {
  const chooseCar = async (ms = 6_000) => {
    comeBackWith('code=c');
    await open();
    await press('Connect this car', ms);
  };

  it('signs once, waits, and goes on to the plan', async () => {
    await chooseCar();
    expect(mockSign).toHaveBeenCalledTimes(1);
    expect(mockSign).toHaveBeenCalledWith(newCarPayload);
    expect(callsTo('POST /v1/vehicle/mint')[0].body).toEqual({
      vinMintingData: [{ vin: VIN, typedData: newCarPayload, signature: '0xsigned' }],
    });
    expect(heading()).toBe('Start your DIMO plan');
    expect(readTeslaProgress(WHO)).toMatchObject({ tokenId: 42 });
  });

  it('hides Back and says to keep the window open meanwhile', async () => {
    routes['GET /v1/vehicle/mint/status'] = () =>
      ok({ statuses: [{ vin: VIN, status: 'Pending' }] });
    await chooseCar();
    expect(heading()).toBe('Connecting your car…');
    // The heading changes in place, so the status is what tells.
    expect(screen.getByRole('status')).toHaveTextContent('Connecting your car…');
    expect(screen.getByRole('status')).toHaveTextContent('Keep this window open');
    expect(mockUi.setBusy).toHaveBeenLastCalledWith(true);
  });

  it('reconnects a disconnected car instead of making another', async () => {
    routes['POST /v1/disconnected'] = () =>
      ok({ active: [], disconnected: [{ vin: VIN, vehicleTokenId: 500003 }], new: [] });
    routes['GET /v1/vehicle/mint'] = () =>
      ok({ vinMintingData: [{ vin: VIN, typedData: reconnectPayload }] });
    await chooseCar();
    expect(callsTo('POST /v1/vehicle/verify')[0].body).toEqual({
      vins: [{ vin: VIN, vehicleTokenId: 500003 }],
    });
    expect(mockSign).toHaveBeenCalledWith(reconnectPayload);
  });

  it('refuses to sign something else', async () => {
    routes['GET /v1/vehicle/mint'] = () =>
      ok({ vinMintingData: [{ vin: VIN, typedData: reconnectPayload }] });
    await chooseCar();
    expect(mockSign).not.toHaveBeenCalled();
    expect(heading()).toBe('Couldn’t connect your Tesla');
    expect(captureException).toHaveBeenCalled();
  });

  it('says a failed mint is safe to try again, and tries again', async () => {
    routes['GET /v1/vehicle/mint/status'] = () =>
      ok({ statuses: [{ vin: VIN, status: 'Failure' }] });
    await chooseCar(11_000);
    expect(screen.getByRole('alert')).toHaveTextContent('safe to try again');

    routes['GET /v1/vehicle/mint/status'] = defaults()['GET /v1/vehicle/mint/status'];
    await press('Try again', 6_000);
    expect(heading()).toBe('Start your DIMO plan');
  });

  it('says a slow mint may still finish, and picks it up', async () => {
    routes['GET /v1/vehicle/mint/status'] = () =>
      ok({ statuses: [{ vin: VIN, status: 'Pending' }] });
    await chooseCar(6 * 60_000 + 1_000);
    expect(heading()).toBe('Still connecting your Tesla');
    expect(screen.getByRole('alert')).toHaveTextContent('may still finish');

    routes['POST /v1/vehicle/verify'] = () =>
      ok({ statuses: [{ vin: VIN, status: 'Success', details: 'Ready to finalize' }] });
    await press('Check again');
    expect(heading()).toBe('Start your DIMO plan');
    expect(mockSign).toHaveBeenCalledTimes(1);
  });

  it('opens the wallet before asking anything, while the click still counts', async () => {
    comeBackWith('code=c');
    await open();
    const before = calls.length;
    mockAuth.validateSession.mockReturnValue(new Promise(() => {}));
    await press('Connect this car');
    expect(mockAuth.validateSession).toHaveBeenCalled();
    expect(calls).toHaveLength(before);
  });

  it('reports the car connected when the answer to finalize is lost', async () => {
    routes['POST /v1/vehicle/finalize'] = inTurn(
      'offline',
      refuse(403, 'tesla_login_required'),
    );
    // Asked for the list, before connecting, and after the refusal.
    const isNew = ok({ active: [], disconnected: [], new: [VIN] });
    routes['POST /v1/disconnected'] = inTurn(
      isNew,
      isNew,
      isNew,
      ok({ active: [{ vin: VIN, vehicleTokenId: 42 }], disconnected: [], new: [] }),
    );
    await chooseCar(12_000);
    expect(heading()).toBe('Start your DIMO plan');
  });

  it('asks for a passkey again when its prompt was closed', async () => {
    mockSign.mockRejectedValueOnce(new DOMException('closed', 'NotAllowedError'));
    await chooseCar();
    expect(screen.getByRole('alert')).toHaveTextContent('confirm it’s you');
    expect(captureException).not.toHaveBeenCalled();
    await press('Try again', 6_000);
    expect(heading()).toBe('Start your DIMO plan');
  });

  it('goes on with the chosen car after a new Tesla sign-in', async () => {
    routes['POST /v1/vehicle/verify'] = () => refuse(403, 'tesla_login_required');
    await chooseCar();
    expect(screen.getByRole('alert')).toHaveTextContent('sign-in ran out');
    routes = defaults();
    act(() => comeBackWith('code=c2'));
    const saved = readTeslaProgress(WHO)!;
    screen.getByRole('button', { name: 'Continue to Tesla' });
    resetTeslaFlow();
    saveTeslaProgress(WHO, saved);
    comeBackWith('code=c2');
    document.body.innerHTML = '';
    await open();
    await settle(6_000);
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
    expect(heading()).toBe('Start your DIMO plan');
  });
});

describe('what the car needs', () => {
  const needing = (action: string) => () => ok({ status: 'Unpaired', action });

  it('asks for the virtual key only when it’s needed, and looks again on return', async () => {
    routes['GET /v1/virtual-key'] = needing('open_tesla_deeplink');
    comeBackWith('code=c');
    await open();
    await press('Connect this car');
    expect(heading()).toBe('Add DIMO’s virtual key');
    expect(screen.getByRole('link', { name: /Open the Tesla app/ })).toHaveAttribute(
      'href',
      'https://tesla.com/_ak/auth.drivedimo.com',
    );
    expect(callsTo('POST /v1/vehicle/verify')).toEqual([]);

    await press('Check again');
    expect(screen.getByRole('alert')).toHaveTextContent('doesn’t show it yet');

    routes['GET /v1/virtual-key'] = needing('set_telemetry_config');
    const visibility = vi.spyOn(document, 'visibilityState', 'get');
    visibility.mockReturnValue('hidden');
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    visibility.mockReturnValue('visible');
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    await settle(6_000);
    expect(heading()).toBe('Start your DIMO plan');
    visibility.mockRestore();
  });

  it.each([
    ['prompt_toggle', 'Let your car send data', /Allow Third-Party App Data Streaming/],
    ['update_firmware', 'Update your car’s software', /2025\.20/],
  ])('explains %s', async (action, title, text) => {
    routes['GET /v1/virtual-key'] = needing(action);
    comeBackWith('code=c');
    await open();
    await press('Connect this car');
    expect(heading()).toBe(title);
    expect(screen.getByText(text)).toBeInTheDocument();
  });

  it('connects the car without it when put off, and starts no plan', async () => {
    routes['GET /v1/virtual-key'] = needing('open_tesla_deeplink');
    comeBackWith('code=c');
    await open();
    await press('Connect this car');
    await press('Do this later', 6_000);
    expect(toList()).toBe(true);
    expect(getConnectedCar(OWNER)).toMatchObject({ tokenId: 42, data: false });
    expect(callsTo('GET /login-with-dimo/tesla/42/plan')).toEqual([]);
    expect(callsTo('POST /v1/telemetry/42/start')).toEqual([]);
  });

  it('says it isn’t there yet only of what was just asked for', async () => {
    routes['GET /v1/virtual-key'] = inTurn(
      needing('open_tesla_deeplink')(),
      needing('prompt_toggle')(),
    );
    comeBackWith('code=c');
    await open();
    await press('Connect this car');
    await press('Check again');
    expect(heading()).toBe('Let your car send data');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('asks again for Tesla’s key page when it didn’t come the first time', async () => {
    routes['GET /v1/settings'] = inTurn(
      'offline',
      defaults()['GET /v1/settings']({} as never) as Reply,
    );
    routes['GET /v1/virtual-key'] = needing('open_tesla_deeplink');
    comeBackWith('code=c');
    await open();
    await press('Connect this car');
    expect(screen.getByRole('link', { name: /Open the Tesla app/ })).toBeInTheDocument();
  });

  it('says what putting it off means for the app', async () => {
    routes['GET /v1/virtual-key'] = needing('open_tesla_deeplink');
    comeBackWith('code=c');
    await open();
    await press('Connect this car');
    expect(
      screen.getByText(/still connected to DIMO now.*so Acme gets none/),
    ).toBeInTheDocument();
  });

  it('connects the car anyway when Tesla can’t say what it needs', async () => {
    routes['GET /v1/virtual-key'] = () => refuse(500, 'tesla_unavailable');
    comeBackWith('code=c');
    await open();
    await press('Connect this car', 6_000);
    expect(heading()).toBe('Start your DIMO plan');
  });

  it('asks before the plan when only the connected car can tell', async () => {
    routes['GET /v1/42/status'] = () => ok({ action: 'open_tesla_deeplink' });
    saveTeslaProgress(WHO, connected);
    await open();
    expect(heading()).toBe('Add DIMO’s virtual key');
    expect(callsTo('GET /login-with-dimo/tesla/42/plan')).toEqual([]);
  });
});

describe('a car that’s already connected', () => {
  beforeEach(() => {
    routes['POST /v1/disconnected'] = () =>
      ok({ active: [{ vin: VIN, vehicleTokenId: 42 }], disconnected: [], new: [] });
  });

  it('goes to sharing with nothing signed when it has a plan', async () => {
    routes['GET /login-with-dimo/tesla/42/plan'] = () => ok({ ...PLAN, live: true });
    comeBackWith('code=c');
    await open();
    await press('Continue');
    expect(mockSign).not.toHaveBeenCalled();
    expect(toList()).toBe(true);
    expect(getConnectedCar(OWNER)).toMatchObject({ tokenId: 42, data: true });
  });

  it('asks for the permissions its Tesla sign-in lacks', async () => {
    routes['GET /v1/42/status'] = () => ok({ action: 'missing_scopes' });
    saveTeslaProgress(WHO, connected);
    await open();
    expect(screen.getByRole('alert')).toHaveTextContent('Allow both on Tesla’s page');
  });

  it('gives it the new Tesla sign-in when its own ended', async () => {
    routes['GET /v1/42/status'] = inTurn(
      ok({ action: 'login_required' }),
      ok({ action: 'telemetry_configured' }),
    );
    saveTeslaProgress(WHO, connected);
    const first = await open();
    expect(screen.getByRole('alert')).toHaveTextContent('sign-in ran out');
    first.unmount();

    saveTeslaProgress(WHO, connected);
    comeBackWith('code=c');
    await open();
    expect(callsTo('POST /v1/reauthenticate')).toHaveLength(1);
    expect(callsTo('POST /v1/vehicles')).toEqual([]);
    expect(heading()).toBe('Start your DIMO plan');
  });

  it('notices the wrong Tesla account', async () => {
    routes['POST /v1/reauthenticate'] = () => ok({ vehicles: [carEntry(VIN2)] });
    saveTeslaProgress(WHO, connected);
    comeBackWith('code=c');
    await open();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Your 2025 Tesla Model Y isn’t on that Tesla account',
    );
    await press('Continue to Tesla');
    expect(vi.mocked(goTo).mock.calls[0][0]).toContain('prompt=login');
  });
});

describe('the plan', () => {
  const openPlan = async (plan: object = PLAN) => {
    routes['GET /login-with-dimo/tesla/42/plan'] = () => ok(plan);
    saveTeslaProgress(WHO, connected);
    return open();
  };

  it('shows the trial and leaves for Stripe, with the login’s own token', async () => {
    await openPlan();
    expect(
      screen.getByText('Free for 14 days, then $8.99 a month for this car'),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        /asks for a card.*After 14 days it charges \$8\.99 a month.*until you cancel\. Cancel anytime at account\.dimo\.org/,
      ),
    ).toBeInTheDocument();
    await press('Start free trial');
    const [checkout] = callsTo('POST /login-with-dimo/tesla/42/checkout');
    expect(checkout.auth).toBe('Bearer login-token');
    expect(checkout.body.email).toBe('jun@example.com');
    const back = new URL(checkout.body.returnUrl);
    expect(back.pathname).toBe('/v1');
    const { flowRef } = JSON.parse(back.searchParams.get('state')!);
    expect(readFlowSnapshot(flowRef)).toMatchObject({ clientId: CLIENT_ID });
    expect(goTo).toHaveBeenCalledWith('https://checkout.stripe.com/c/pay/x');
    expect(callsTo('POST /v1/telemetry/42/start')).toEqual([]);
  });

  it('shows only the price once the trial was used', async () => {
    await openPlan({ ...PLAN, trialDays: 0 });
    expect(screen.getByText('$8.99 a month for this car')).toBeInTheDocument();
    expect(screen.getByText(/You pay on Stripe’s secure page today/)).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Continue to payment' }),
    ).toBeInTheDocument();
  });

  it('asks for the country when DIMO doesn’t know it, and starts data where no plan is needed', async () => {
    routes['POST /login-with-dimo/tesla/42/checkout'] = () =>
      ok({ live: true, checkoutUrl: null });
    await openPlan({ ...PLAN, countryKnown: false });
    const start = screen.getByRole('button', { name: 'Start free trial' });
    expect(start).toHaveAttribute('aria-disabled', 'true');
    expect(start).toHaveAccessibleDescription(/Choose your country to continue/);
    const live = (country: string) =>
      fireEvent.change(screen.getByLabelText('Where do you live?'), {
        target: { value: country },
      });
    live('DEU');
    expect(start).not.toHaveAttribute('aria-disabled', 'true');
    live('JPN');
    expect(screen.getByText('You don’t need a plan where you live.')).toBeInTheDocument();
    expect(
      screen.queryByText(/Stripe|\$8\.99|no data without a plan/),
    ).not.toBeInTheDocument();
    await press('Continue');
    expect(callsTo('POST /login-with-dimo/tesla/42/checkout')[0].body.countryCode).toBe(
      'JPN',
    );
    expect(goTo).not.toHaveBeenCalled();
    expect(callsTo('POST /v1/telemetry/42/start')).toHaveLength(1);
    expect(getConnectedCar(OWNER)).toMatchObject({ data: true });
  });

  it('skips the plan where none is needed', async () => {
    await openPlan({ ...PLAN, required: false });
    expect(toList()).toBe(true);
    expect(callsTo('POST /v1/telemetry/42/start')).toHaveLength(1);
  });

  it('goes on to sharing without data on Not now', async () => {
    await openPlan();
    await press('Not now');
    expect(toList()).toBe(true);
    expect(getConnectedCar(OWNER)).toMatchObject({ tokenId: 42, data: false });
    expect(callsTo('POST /v1/telemetry/42/start')).toEqual([]);
  });

  it('never traps the person when the backend fails', async () => {
    routes['GET /login-with-dimo/tesla/42/plan'] = () => refuse(401);
    saveTeslaProgress(WHO, connected);
    await open();
    expect(heading()).toBe('Couldn’t start your car’s data');
    expect(screen.getByText(/Model Y is still connected/)).toBeInTheDocument();
    expect(screen.queryByText(/already set up its plan/)).not.toBeInTheDocument();
    expect(mockAuth.switchAccount).not.toHaveBeenCalled();
    await press('Continue without its data');
    expect(toList()).toBe(true);
  });
});

describe('back from Stripe', () => {
  it('waits for the payment to be confirmed, then starts data', async () => {
    routes['GET /login-with-dimo/tesla/42/plan'] = inTurn(
      ok(PLAN),
      ok({ ...PLAN, live: true }),
    );
    saveTeslaProgress(WHO, connected);
    comeBackWith('checkout=success');
    await open();
    expect(heading()).toBe('Confirming your plan…');
    await settle(2_000);
    expect(callsTo('POST /v1/telemetry/42/start')).toHaveLength(1);
    expect(getConnectedCar(OWNER)).toMatchObject({ data: true });
    expect(callsTo('POST /login-with-dimo/tesla/42/checkout')).toEqual([]);
  });

  it('says the plan goes on when its data can’t start', async () => {
    routes['GET /login-with-dimo/tesla/42/plan'] = () => ok({ ...PLAN, live: true });
    routes['POST /v1/telemetry/42/start'] = () => refuse(500);
    saveTeslaProgress(WHO, connected);
    comeBackWith('checkout=success');
    await open();
    expect(heading()).toBe('Couldn’t start your car’s data');
    expect(
      screen.getByText(/won’t pay again.*until you cancel it.*account\.dimo\.org/),
    ).toBeInTheDocument();
  });

  it('says so too when the car turns out to need something', async () => {
    routes['GET /v1/42/status'] = () => ok({ action: 'prompt_toggle' });
    saveTeslaProgress(WHO, { ...connected, paid: true });
    routes['GET /login-with-dimo/tesla/42/plan'] = () => ok({ ...PLAN, live: true });
    routes['POST /v1/telemetry/42/start'] = () => refuse(409, 'vehicle_not_ready');
    await open();
    await settle(2_000);
    expect(heading()).toBe('Let your car send data');
    expect(screen.getByText(/the plan goes on until you cancel it/)).toBeInTheDocument();
  });

  it('still counts after hours on the checkout page', async () => {
    saveTeslaProgress(WHO, connected);
    const first = await open();
    routes['GET /login-with-dimo/tesla/42/plan'] = () => ok({ ...PLAN, live: true });
    // Hours pass before Pay, and again on the checkout page.
    vi.setSystemTime(Date.now() + 20 * 60 * 60 * 1000);
    await press('Start free trial');
    const saved = sessionStorage.getItem('dimo_login_tesla')!;
    first.unmount();
    sessionStorage.setItem('dimo_login_tesla', saved);
    vi.setSystemTime(Date.now() + 20 * 60 * 60 * 1000);
    comeBackWith('checkout=success');
    await open();
    expect(getConnectedCar(OWNER)).toMatchObject({ tokenId: 42, data: true });
  });

  it('never offers a second checkout while the first isn’t confirmed, a reload included', async () => {
    saveTeslaProgress(WHO, connected);
    comeBackWith('checkout=success');
    const first = await open();
    await settle(30_000);
    expect(heading()).toBe('Your plan isn’t confirmed yet');
    expect(screen.getByText(/the plan goes on until you cancel it/)).toBeInTheDocument();
    const saved = readTeslaProgress(WHO)!;
    first.unmount();

    // A reload keeps what was saved, and has no answer in the address bar.
    resetTeslaFlow();
    saveTeslaProgress(WHO, saved);
    await open();
    expect(heading()).toBe('Confirming your plan…');
    routes['GET /login-with-dimo/tesla/42/plan'] = () => ok({ ...PLAN, live: true });
    await settle(2_000);
    expect(toList()).toBe(true);
    expect(callsTo('POST /login-with-dimo/tesla/42/checkout')).toEqual([]);
  });

  it('says nothing was charged when it was cancelled', async () => {
    saveTeslaProgress(WHO, connected);
    comeBackWith('checkout=cancelled');
    await open();
    expect(heading()).toBe('Start your DIMO plan');
    expect(screen.getByRole('status')).toHaveTextContent('You haven’t been charged.');
  });
});

describe('starting data', () => {
  beforeEach(() => {
    routes['GET /login-with-dimo/tesla/42/plan'] = () => ok({ ...PLAN, live: true });
    saveTeslaProgress(WHO, connected);
  });

  it('really starts it for a car whose status says it’s set up', async () => {
    routes['GET /v1/42/status'] = () => ok({ action: 'telemetry_configured' });
    await open();
    expect(callsTo('POST /v1/telemetry/42/start')).toHaveLength(1);
  });

  it('shows what the car needs when it turns out not to be ready', async () => {
    routes['GET /v1/42/status'] = inTurn(
      ok({ action: 'telemetry_configured' }),
      ok({ action: 'prompt_toggle' }),
    );
    routes['POST /v1/telemetry/42/start'] = () => refuse(409, 'vehicle_not_ready');
    await open();
    expect(heading()).toBe('Let your car send data');
  });

  it('explains a car with too many apps', async () => {
    routes['POST /v1/telemetry/42/start'] = () => refuse(409, 'telemetry_limit');
    await open();
    expect(screen.getByRole('alert')).toHaveTextContent('Too many apps');
  });
});

describe('leaving and coming back', () => {
  it('finds the finished car after a reload while it was being created', async () => {
    routes['POST /v1/vehicle/verify'] = () =>
      ok({ statuses: [{ vin: VIN, status: 'Success', details: 'Ready to finalize' }] });
    saveTeslaProgress(WHO, { car: savedCar });
    await open();
    expect(mockSign).not.toHaveBeenCalled();
    expect(callsTo('POST /v1/vehicle/mint')).toEqual([]);
    expect(heading()).toBe('Start your DIMO plan');
  });

  it('makes no second car when the page was reloaded while the first was finishing', async () => {
    routes['POST /v1/disconnected'] = () =>
      ok({ active: [{ vin: VIN, vehicleTokenId: 42 }], disconnected: [], new: [] });
    saveTeslaProgress(WHO, { car: savedCar });
    await open();
    expect(callsTo('POST /v1/vehicle/verify')).toEqual([]);
    expect(callsTo('POST /v1/vehicle/mint')).toEqual([]);
    expect(mockSign).not.toHaveBeenCalled();
    expect(heading()).toBe('Start your DIMO plan');
    expect(readTeslaProgress(WHO)).toMatchObject({ tokenId: 42 });
  });

  it('signs in again and comes back here when the DIMO sign-in ran out', async () => {
    routes['GET /v1/42/status'] = () => refuse(401);
    saveTeslaProgress(WHO, connected);
    const { unmount } = await open();
    expect(mockAuth.switchAccount).toHaveBeenCalled();
    unmount();
    expect(shouldResumeTesla(WHO)).toBe(true);
    expect(readTeslaProgress(WHO)).toMatchObject({ tokenId: 42 });
  });

  /** No wallet session: it goes to the sign-in screen itself, then answers. */
  const toSignIn = async (beforeSignIn?: () => void) => {
    beforeSignIn?.();
    return null;
  };

  it('does the same when only the wallet session ended', async () => {
    mockAuth.validateSession.mockImplementation(toSignIn);
    saveTeslaProgress(WHO, connected);
    const { unmount } = await open();
    // validateSession itself goes to the sign-in screen.
    expect(mockAuth.switchAccount).not.toHaveBeenCalled();
    unmount();
    expect(shouldResumeTesla(WHO)).toBe(true);
  });

  it.each([
    ['opens', async () => true],
    ['needs a new sign-in', toSignIn],
    ['fails', () => Promise.reject(new Error('offline'))],
  ])('forgets the step after Back, when the wallet then %s', async (_what, outcome) => {
    let go: () => void = () => {};
    mockAuth.validateSession.mockImplementation(async (beforeSignIn?: () => void) => {
      await new Promise<void>((done) => (go = done));
      return outcome(beforeSignIn);
    });
    saveTeslaProgress(WHO, connected);
    const { unmount } = await open();
    unmount();
    expect(readTeslaProgress(WHO)).toBeNull();
    go();
    await settle();
    expect(readTeslaProgress(WHO)).toBeNull();
    expect(shouldResumeTesla(WHO)).toBe(false);
  });

  it('keeps nothing of an answer that comes after Back', async () => {
    let finish: (reply: Reply) => void = () => {};
    routes['POST /v1/vehicle/verify'] = () =>
      ok({ statuses: [{ vin: VIN, status: 'Success', details: 'Ready to finalize' }] });
    routes['POST /v1/vehicle/finalize'] = () => new Promise((done) => (finish = done));
    saveTeslaProgress(WHO, { car: savedCar });
    const { unmount } = await open();
    expect(callsTo('POST /v1/vehicle/finalize')).toHaveLength(1);
    unmount();
    finish(ok({ vehicles: [{ vin: VIN, vehicleTokenId: 42 }] }));
    await settle();
    expect(readTeslaProgress(WHO)).toBeNull();
    expect(callsTo('GET /v1/42/status')).toEqual([]);
  });

  it('forgets the step after Back', async () => {
    saveTeslaProgress(WHO, connected);
    const { unmount } = await open();
    unmount();
    expect(shouldResumeTesla(WHO)).toBe(false);
    expect(readTeslaProgress(WHO)).toBeNull();
  });

  it('works under StrictMode, which runs effects twice', async () => {
    comeBackWith('code=c');
    render(
      <React.StrictMode>
        <ConnectTesla />
      </React.StrictMode>,
    );
    await settle(1);
    expect(callsTo('POST /v1/vehicles')).toHaveLength(1);
    expect(heading()).toBe('Choose your Tesla');
  });
});

it('moves focus to each new step’s heading', async () => {
  comeBackWith('code=c');
  await open();
  expect(screen.getByRole('heading', { level: 1 })).toHaveFocus();
});

it('reports nothing personal', async () => {
  routes['POST /v1/vehicle/finalize'] = () => ({
    status: 400,
    body: { error: `VIN ${VIN} jun@example.com broke` },
  });
  comeBackWith('code=one-time');
  await open();
  await press('Connect this car', 30_000);
  expect(heading()).toBe('Couldn’t connect your Tesla');
  const reported = vi.mocked(captureException).mock.calls.map(([e]) => String(e));
  expect(reported).toEqual(['TeslaOracleError: tesla-oracle: unknown (400)']);
});
