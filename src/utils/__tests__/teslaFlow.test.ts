import { saveFlowSnapshot } from '../flowSnapshot';
import {
  clearConnectedCar,
  clearTeslaProgress,
  getConnectedCar,
  markTeslaResumed,
  readTeslaProgress,
  resetTeslaFlow,
  resumeTeslaAfterSignIn,
  saveTeslaProgress,
  setConnectedCar,
  shouldResumeTesla,
} from '../teslaFlow';
import { captureTeslaReturn, takeTeslaReturn } from '../teslaReturn';
import { teslaAuthorizeUrl, teslaCheckoutReturnUrl, teslaKeyUrl } from '../teslaUrls';

const JUN = {
  owner: '0xAbc0000000000000000000000000000000000001',
  clientId: '0xC1ient',
};

const returnTo = (query: string, provider = 'tesla') => {
  const flowRef = saveFlowSnapshot({ clientId: '0xC1ient' });
  const state = encodeURIComponent(JSON.stringify({ provider, flowRef }));
  window.history.replaceState(null, '', `/v1?${query}&state=${state}`);
  return flowRef;
};

beforeEach(() => {
  sessionStorage.clear();
  resetTeslaFlow();
  window.history.replaceState(null, '', '/');
});

describe('the answer Tesla or the checkout sent back', () => {
  it('hands Tesla’s code over once, and leaves only the state in the address bar', () => {
    const flowRef = returnTo('code=secret&locale=en-US&issuer=tesla');
    captureTeslaReturn();
    expect(takeTeslaReturn()).toEqual({ code: 'secret' });
    expect(takeTeslaReturn()).toBeNull();

    const params = new URLSearchParams(window.location.search);
    expect([...params.keys()]).toEqual(['state']);
    expect(JSON.parse(params.get('state')!)).toMatchObject({ flowRef });
    expect(JSON.stringify(window.history.state)).not.toContain('secret');

    // A reload of that address has nothing left to hand over.
    captureTeslaReturn();
    expect(takeTeslaReturn()).toBeNull();
  });

  it.each([
    ['error=login_cancelled', { refused: true }],
    ['checkout=success', { checkout: 'success' }],
    ['checkout=cancelled', { checkout: 'cancelled' }],
  ])('reads %s', (query, answer) => {
    returnTo(query);
    captureTeslaReturn();
    expect(takeTeslaReturn()).toEqual(answer);
  });

  it('never reads a link this tab didn’t start', () => {
    const state = encodeURIComponent(
      JSON.stringify({ provider: 'tesla', flowRef: 'ab'.repeat(16) }),
    );
    window.history.replaceState(null, '', `/v1?code=theirs&state=${state}`);
    captureTeslaReturn();
    expect(takeTeslaReturn()).toBeNull();
  });

  it('leaves Google’s code to Google’s sign-in', () => {
    returnTo('code=google', 'google');
    captureTeslaReturn();
    expect(takeTeslaReturn()).toBeNull();
    expect(window.location.search).toContain('code=google');
  });
});

describe('progress', () => {
  it('is kept for the same account and app, for an hour, or a day once the car is connected', () => {
    vi.useFakeTimers();
    saveTeslaProgress(JUN, { tokenId: 42 });
    expect(readTeslaProgress(JUN)).toEqual({ tokenId: 42 });
    expect(readTeslaProgress({ ...JUN, owner: JUN.owner.toLowerCase() })).toEqual({
      tokenId: 42,
    });
    expect(
      readTeslaProgress({ ...JUN, owner: '0x0000000000000000000000000000000000000002' }),
    ).toBeNull();
    expect(readTeslaProgress({ ...JUN, clientId: '0xOther' })).toBeNull();
    expect(readTeslaProgress({ owner: null, clientId: null })).toBeNull();

    const hour = 60 * 60 * 1000;
    vi.advanceTimersByTime(23 * hour);
    expect(readTeslaProgress(JUN)).toEqual({ tokenId: 42 });
    vi.advanceTimersByTime(hour);
    expect(readTeslaProgress(JUN)).toBeNull();

    saveTeslaProgress(JUN, { wanted: { vin: 'x' } });
    vi.advanceTimersByTime(hour);
    expect(readTeslaProgress(JUN)).toBeNull();
    vi.useRealTimers();
  });

  it('survives storage that holds something else', () => {
    sessionStorage.setItem('dimo_login_tesla', '{not json');
    expect(readTeslaProgress(JUN)).toBeNull();
  });
});

describe('resuming', () => {
  it('has nothing to resume on a fresh page', () => {
    expect(shouldResumeTesla(JUN)).toBe(false);
  });

  it('resumes once, so Back stays on the vehicle list', () => {
    saveTeslaProgress(JUN, { tokenId: 42 });
    expect(shouldResumeTesla(JUN)).toBe(true);
    markTeslaResumed();
    expect(shouldResumeTesla(JUN)).toBe(false);
  });

  it('resumes again after signing in again, for the same account only', () => {
    saveTeslaProgress(JUN, { tokenId: 42 });
    markTeslaResumed();
    resumeTeslaAfterSignIn();
    expect(shouldResumeTesla(JUN)).toBe(true);
    expect(shouldResumeTesla({ ...JUN, owner: '0xother' })).toBe(false);
    clearTeslaProgress();
    expect(shouldResumeTesla(JUN)).toBe(false);
  });

  it('waits until it’s known who is signed in', () => {
    saveTeslaProgress(JUN, {});
    expect(shouldResumeTesla({ owner: undefined, clientId: JUN.clientId })).toBe(false);
    expect(shouldResumeTesla(JUN)).toBe(true);
  });

  it('doesn’t take another account’s answer from Tesla as its own', () => {
    returnTo('code=secret');
    captureTeslaReturn();
    expect(shouldResumeTesla(JUN)).toBe(false);
  });
});

describe('the car just connected', () => {
  const car = { tokenId: 42, make: 'Tesla', model: 'Model Y', year: 2025, data: true };

  it('is told to its owner only, until it’s shared', () => {
    setConnectedCar({ ...car, owner: JUN.owner });
    expect(getConnectedCar(JUN.owner.toLowerCase())).toMatchObject(car);
    expect(getConnectedCar('0xother')).toBeNull();
    expect(getConnectedCar(undefined)).toBeNull();
    clearConnectedCar();
    expect(getConnectedCar(JUN.owner)).toBeNull();
  });
});

describe('addresses', () => {
  const ORACLE = {
    authUrl: 'https://fleet-auth.prd.vn.cloud.tesla.com/oauth2/v3/authorize',
    clientId: 'tesla-client',
  };

  it('asks Tesla for DIMO’s permissions, and to come back here', () => {
    const url = new URL(teslaAuthorizeUrl(ORACLE, 'the-ref'));
    expect(url.origin + url.pathname).toBe(ORACLE.authUrl);
    const { state, ...params } = Object.fromEntries(url.searchParams);
    expect(params).toEqual({
      client_id: 'tesla-client',
      redirect_uri: `${window.location.origin}/v1`,
      response_type: 'code',
      scope:
        'openid offline_access user_data vehicle_device_data vehicle_cmds vehicle_charging_cmds vehicle_location',
      prompt_missing_scopes: 'true',
    });
    expect(JSON.parse(state)).toEqual({
      provider: 'tesla',
      flowRef: 'the-ref',
      referrer: 'https://dimo.org',
    });
  });

  it('asks who’s signing in when another account is wanted', () => {
    const url = teslaAuthorizeUrl(ORACLE, 'ref', { anotherAccount: true });
    expect(new URL(url).searchParams.get('prompt')).toBe('login');
  });

  it.each([
    'https://evil.example/authorize',
    'https://tesla.com.evil.example/authorize',
    'https://eviltesla.com/authorize',
    'http://auth.tesla.com/authorize',
    'javascript:alert(1)//tesla.com',
  ])('never leaves for %s', (authUrl) => {
    expect(() => teslaAuthorizeUrl({ ...ORACLE, authUrl }, 'ref')).toThrow('not Tesla’s');
    expect(teslaKeyUrl(authUrl)).toBeNull();
  });

  it('shows Tesla’s own page for the virtual key', () => {
    expect(teslaKeyUrl('https://www.tesla.com/_ak/auth.drivedimo.com')).toBe(
      'https://www.tesla.com/_ak/auth.drivedimo.com',
    );
    expect(teslaKeyUrl('')).toBeNull();
  });

  it('comes back from the checkout to the same flow', () => {
    const url = new URL(teslaCheckoutReturnUrl('the-ref'));
    expect(url.origin + url.pathname).toBe(`${window.location.origin}/v1`);
    expect(JSON.parse(url.searchParams.get('state')!)).toMatchObject({
      provider: 'tesla',
      flowRef: 'the-ref',
    });
  });
});
