import type { Mock } from 'vitest';
import React from 'react';
import { render, screen, waitFor, act } from '@testing-library/react';

import { DevCredentialsProvider, useDevCredentials } from '../DevCredentialsContext';
import { UIManagerProvider, useUIManager } from '../UIManagerContext';
import { GlobalOraclesProvider } from '../OraclesContext';
import { fetchOemBrand, readCachedBrand } from '../../services/brandService';
import { fetchConfigFromIPFS } from '../../services/ipfsService';
import { getConfigurationById } from '../../services/configurationService';
import { saveFlowSnapshot } from '../../utils/flowSnapshot';
import { reportRefusal } from '../../utils/reportRefusal';
import { takeTeslaReturn } from '../../utils/teslaReturn';
import { sendMessageToReferrer } from '../../utils/messageHandler';
import { initKernelSigner } from '../../services/walletLoader';
import { checkAppDid } from '../../services/v2/appProfile';
import { initializeSession } from '../../services/sessionService';
import { UiStates } from '../../enums';
import { ownWindowUrl, resetEmbedParams } from '../../utils/frameGuard';
import {
  getDeveloperLicense,
  getLicenseAlias,
  isValidDeveloperLicense,
} from '../../services/identityService';

// The seam under test is `validateCredentials` → `fetchOemBrand(clientId, brandName)`.
// Everything the provider touches on the way there is mocked so the test asserts
// only *which brandName reaches the brand fetch* in each transport.
vi.mock('../../services/brandService', async () => ({
  fetchOemBrand: vi.fn().mockResolvedValue(null),
  readCachedBrand: vi.fn().mockReturnValue(null),
}));
vi.mock('../../services/identityService', () => ({
  getDeveloperLicense: vi.fn().mockResolvedValue({}),
  getLicenseAlias: vi.fn().mockResolvedValue('Acme'),
  isValidDeveloperLicense: vi.fn().mockResolvedValue(true),
}));
vi.mock('../../services/walletLoader', () => ({ initKernelSigner: vi.fn() }));
// An app DID's published profile (appProfile.test covers the check itself).
vi.mock('../../services/v2/appProfile', () => ({ checkAppDid: vi.fn() }));
vi.mock('../../services/configurationService', () => ({
  getConfigurationById: vi.fn(),
}));
vi.mock('../../services/ipfsService', () => ({ fetchConfigFromIPFS: vi.fn() }));
vi.mock('../../utils/messageHandler', () => ({
  sendMessageToReferrer: vi.fn(),
  setAppState: vi.fn(),
}));
let mockStandalone = false;
vi.mock('../../utils/isStandalone', () => ({ isStandalone: () => mockStandalone }));
vi.mock('../../utils/reportRefusal', () => ({ reportRefusal: vi.fn() }));
let mockEmbedded = false;
let mockEmbedderOrigin: string | null = null;
vi.mock('../../utils/isEmbed', () => ({
  isEmbed: () => mockEmbedded,
  getEmbedderOrigin: () => mockEmbedderOrigin,
}));
const CLIENT_ID = '0xb92d74B468B4047289AEa7c9B953066E39768C16';
const APP_ORIGIN = 'https://app.example';
const REDIRECT_URI = `${APP_ORIGIN}/callback`;
const fetchOemBrandMock = fetchOemBrand as Mock;

// Surfaces a single state key so tests can assert what did (and didn't) land in
// devCredentialsState after a postMessage.
const StateProbe = ({ probeKey }: { probeKey: string }) => {
  const value = useDevCredentials() as unknown as Record<string, unknown>;
  return <span data-testid="probe">{JSON.stringify(value[probeKey] ?? null)}</span>;
};

const renderProvider = (probeKey = 'clientId') =>
  render(
    <UIManagerProvider>
      <GlobalOraclesProvider>
        <DevCredentialsProvider>
          <StateProbe probeKey={probeKey} />
        </DevCredentialsProvider>
      </GlobalOraclesProvider>
    </UIManagerProvider>,
  );

// In jsdom the page has no opener, so its "parent" is itself: messages from
// the app's window come from `window`.
const dispatchMessage = async (
  data: Record<string, unknown>,
  { origin = APP_ORIGIN, source = window as MessageEventSource | null } = {},
) => {
  await act(async () => {
    window.dispatchEvent(new MessageEvent('message', { data, origin, source }));
  });
};

const dispatchAuthInit = async (
  data: Record<string, unknown>,
  from?: { origin?: string; source?: MessageEventSource | null },
) => {
  // initAuthProcess is async; let its awaits resolve so the AUTH_INIT message
  // listener is attached before we dispatch (otherwise the event is missed).
  await act(async () => {
    await Promise.resolve();
  });
  await dispatchMessage(
    { eventType: 'AUTH_INIT', redirectUri: REDIRECT_URI, ...data },
    from,
  );
};

const probe = () => screen.getByTestId('probe').textContent;

beforeEach(() => {
  // The Vitest config (mockReset) resets mock implementations before each test.
  (getDeveloperLicense as Mock).mockResolvedValue({});
  (getLicenseAlias as Mock).mockResolvedValue('Acme');
  (isValidDeveloperLicense as Mock).mockResolvedValue(true);
  fetchOemBrandMock.mockClear();
  window.history.pushState({}, '', '/');
  mockEmbedded = false;
  mockEmbedderOrigin = null;
  mockStandalone = false;
});

describe('DevCredentialsContext brand forwarding', () => {
  it('popup: forwards brandName from the AUTH_INIT message', async () => {
    renderProvider();
    await dispatchAuthInit({ clientId: CLIENT_ID, brandName: 'GM' });

    await waitFor(() => expect(fetchOemBrandMock).toHaveBeenCalledWith(CLIENT_ID, 'GM'));
  });

  it('popup: no brandName → brand fetch gets undefined (default chrome)', async () => {
    renderProvider();
    await dispatchAuthInit({ clientId: CLIENT_ID });

    await waitFor(() => expect(fetchOemBrandMock).toHaveBeenCalled());
    expect(fetchOemBrandMock).toHaveBeenCalledWith(CLIENT_ID, undefined);
  });

  it('redirect: forwards brandName from the URL query', async () => {
    window.history.pushState({}, '', `/?clientId=${CLIENT_ID}&brandName=GM`);
    renderProvider();

    await waitFor(() => expect(fetchOemBrandMock).toHaveBeenCalledWith(CLIENT_ID, 'GM'));
  });

  it('forwards the SDK brandName verbatim (server scopes it to clientId)', async () => {
    renderProvider();
    await dispatchAuthInit({ clientId: CLIENT_ID, brandName: 'SomeOtherLicenseBrand' });

    await waitFor(() =>
      expect(fetchOemBrandMock).toHaveBeenCalledWith(CLIENT_ID, 'SomeOtherLicenseBrand'),
    );
  });

  it('popup: drops a non-allowlisted key from the AUTH_INIT payload', async () => {
    renderProvider('injectedKey');
    await dispatchAuthInit({ clientId: CLIENT_ID, injectedKey: 'pwn' });

    // wait until the message has been processed (clientId drives the brand fetch)
    await waitFor(() => expect(fetchOemBrandMock).toHaveBeenCalled());
    expect(screen.getByTestId('probe').textContent).toBe('null');
  });
});

describe('DevCredentialsContext cloudEvent (vehicle document access)', () => {
  const AGREEMENTS = [
    { eventType: 'dimo.document.vehicle.*', ids: [], tags: ['documents'] },
    { eventType: 'dimo.raw.vehicle.*', ids: [], tags: ['documents'] },
  ];

  it('redirect: parses cloudEvent exactly as the SDK encodes it', async () => {
    // login-with-dimo redirectAuth: encodeURIComponent(JSON), then URLSearchParams.
    const params = new URLSearchParams({ clientId: CLIENT_ID });
    params.append('cloudEvent', encodeURIComponent(JSON.stringify(AGREEMENTS)));
    window.history.pushState({}, '', `/?${params.toString()}`);
    renderProvider('cloudEvent');

    await waitFor(() =>
      expect(screen.getByTestId('probe').textContent).toBe(JSON.stringify(AGREEMENTS)),
    );
  });

  it('popup: keeps cloudEvent from the SHARE_VEHICLES_DATA message', async () => {
    renderProvider('cloudEvent');
    await dispatchAuthInit({ clientId: CLIENT_ID, entryState: 'VEHICLE_MANAGER' });
    await dispatchMessage({ eventType: 'SHARE_VEHICLES_DATA', cloudEvent: AGREEMENTS });

    await waitFor(() =>
      expect(screen.getByTestId('probe').textContent).toBe(JSON.stringify(AGREEMENTS)),
    );
  });

  it('warns when some requested cloudEvents are not supported', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const params = new URLSearchParams({
      clientId: CLIENT_ID,
      cloudEvent: JSON.stringify([...AGREEMENTS, { eventType: 'dimo.attestation' }]),
    });
    window.history.pushState({}, '', `/?${params.toString()}`);
    renderProvider('cloudEvent');

    await waitFor(() =>
      expect(warn).toHaveBeenCalledWith(expect.stringContaining('Ignoring 1 cloudEvent')),
    );
    warn.mockRestore();
  });

  it('ignores a malformed cloudEvent param instead of crashing', async () => {
    window.history.pushState({}, '', `/?clientId=${CLIENT_ID}&cloudEvent=%5B%7Bbroken`);
    renderProvider('cloudEvent');

    await waitFor(() => expect(fetchOemBrandMock).toHaveBeenCalled());
    expect(screen.getByTestId('probe').textContent).toBe('null');
  });

  it('accepts plain JSON in a hand-built link', async () => {
    const params = new URLSearchParams({
      clientId: CLIENT_ID,
      cloudEvent: JSON.stringify(AGREEMENTS),
    });
    window.history.pushState({}, '', `/?${params.toString()}`);
    renderProvider('cloudEvent');

    await waitFor(() =>
      expect(screen.getByTestId('probe').textContent).toBe(JSON.stringify(AGREEMENTS)),
    );
  });

  it('OAuth return: restores cloudEvent from the saved flow', async () => {
    const flowRef = saveFlowSnapshot({ clientId: CLIENT_ID, cloudEvent: AGREEMENTS });
    const state = JSON.stringify({ provider: 'google', flowRef });
    window.history.pushState({}, '', `/?state=${encodeURIComponent(state)}`);
    renderProvider('cloudEvent');

    await waitFor(() =>
      expect(screen.getByTestId('probe').textContent).toBe(JSON.stringify(AGREEMENTS)),
    );
  });
});

describe('DevCredentialsContext OAuth return', () => {
  const returnWith = (state: Record<string, unknown>) =>
    window.history.pushState(
      {},
      '',
      `/?code=abc&state=${encodeURIComponent(JSON.stringify(state))}`,
    );

  beforeEach(() => {
    sessionStorage.clear();
  });

  it('resumes the share flow saved before a Google sign-in (popup mode)', async () => {
    const flowRef = saveFlowSnapshot({
      clientId: CLIENT_ID,
      entryState: 'VEHICLE_MANAGER',
      permissionTemplateId: '1',
      vehicleTokenIds: ['12'],
    });
    // Popup mode: the state only knows the login fallback, no URL params.
    returnWith({
      clientId: CLIENT_ID,
      provider: 'google',
      entryState: 'EMAIL_INPUT',
      permissionTemplateId: null,
      flowRef,
    });
    renderProvider('entryState');

    await waitFor(() =>
      expect(screen.getByTestId('probe').textContent).toBe('"VEHICLE_MANAGER"'),
    );
    expect(reportRefusal).not.toHaveBeenCalled();
  });

  it('keeps the permission template from the snapshot over the empty state field', async () => {
    const flowRef = saveFlowSnapshot({ clientId: CLIENT_ID, permissionTemplateId: '1' });
    returnWith({
      clientId: CLIENT_ID,
      provider: 'apple',
      permissionTemplateId: null,
      flowRef,
    });
    renderProvider('permissionTemplateId');

    await waitFor(() => expect(screen.getByTestId('probe').textContent).toBe('"1"'));
  });

  it("refuses a return whose flow this tab didn't save, and applies nothing from it", async () => {
    returnWith({
      clientId: CLIENT_ID,
      redirectUri: 'https://attacker.example/cb',
      provider: 'google',
      entryState: 'VEHICLE_MANAGER',
      flowRef: '0123456789abcdef0123456789abcdef',
    });
    renderProvider('untrustedOAuthReturn');

    await waitFor(() => expect(probe()).toBe('true'));
    expect(fetchOemBrandMock).not.toHaveBeenCalled();
    expect(reportRefusal).toHaveBeenCalledWith('untrusted_oauth_return', {
      provider: 'google',
    });
  });

  it('refuses a return with no flow reference at all', async () => {
    returnWith({ clientId: CLIENT_ID, provider: 'google' });
    renderProvider('clientId');

    await waitFor(() => expect(probe()).toBe('null'));
  });

  it("reports only a provider name it knows from a return it doesn't trust", async () => {
    returnWith({ provider: '<img src=x>', flowRef: '0123456789abcdef0123456789abcdef' });
    renderProvider('untrustedOAuthReturn');

    await waitFor(() => expect(probe()).toBe('true'));
    expect(reportRefusal).toHaveBeenCalledWith('untrusted_oauth_return', {
      provider: 'unknown',
    });
  });

  it('Tesla: returns to the vehicle list, which goes on with the Tesla step', async () => {
    const flowRef = saveFlowSnapshot({
      clientId: CLIENT_ID,
      entryState: 'ADD_VEHICLE',
    });
    returnWith({ provider: 'tesla', flowRef });
    renderProvider('entryState');

    await waitFor(() =>
      expect(screen.getByTestId('probe').textContent).toBe('"VEHICLE_MANAGER"'),
    );
    // Tesla's code is out of the address bar before any screen shows, so the
    // Google/Apple exchange can't pick it up.
    expect(new URLSearchParams(window.location.search).has('code')).toBe(false);
    expect(takeTeslaReturn()).toEqual({ code: 'abc' });
  });

  describe('the app’s account request (prompt, loginHint)', () => {
    const b64 = (value: object) => btoa(JSON.stringify(value)).replace(/=+$/, '');
    const JWT = `${b64({ alg: 'HS256' })}.${b64({ exp: 4102444800 })}.sig`;

    // What App hands initializeSession, as the providers have it.
    let seen: ReturnType<typeof useDevCredentials> & { uiState: UiStates };
    const SessionProbe = () => {
      seen = { ...useDevCredentials(), uiState: useUIManager().uiState };
      return null;
    };
    const renderSessionProbe = () =>
      render(
        <UIManagerProvider>
          <GlobalOraclesProvider>
            <DevCredentialsProvider>
              <SessionProbe />
            </DevCredentialsProvider>
          </GlobalOraclesProvider>
        </UIManagerProvider>,
      );

    const flowWithRequest = () =>
      saveFlowSnapshot({
        clientId: CLIENT_ID,
        entryState: 'VEHICLE_MANAGER',
        prompt: 'select_account',
        loginHint: 'other@example.com',
      });

    afterEach(() => {
      document.cookie = `auth_token_${CLIENT_ID}=; Max-Age=0; path=/`;
      localStorage.clear();
    });

    it('Tesla: the return leaves it behind, so the session made before leaving is used', async () => {
      // The person signed in (as jun) before connecting Tesla.
      document.cookie = `auth_token_${CLIENT_ID}=${JWT}; path=/`;
      localStorage.setItem(
        `user_data_${CLIENT_ID}`,
        JSON.stringify({ email: 'jun@example.com', smartContractAddress: '0xabc' }),
      );
      returnWith({
        clientId: CLIENT_ID,
        provider: 'tesla',
        flowRef: flowWithRequest(),
      });
      renderSessionProbe();
      await waitFor(() => expect(seen.uiState).toBe(UiStates.VEHICLE_MANAGER));
      expect(seen.prompt).toBeUndefined();
      expect(seen.loginHint).toBeUndefined();

      const setJwt = vi.fn();
      const setUiState = vi.fn();
      initializeSession({
        clientId: CLIENT_ID,
        setJwt,
        setUser: vi.fn(),
        uiState: seen.uiState,
        setUiState,
        entryState: seen.entryState,
        prompt: seen.prompt,
        loginHint: seen.loginHint,
      });
      expect(setJwt).toHaveBeenCalledWith(JWT);
      // It stays on the vehicle list, not the sign-in screen.
      expect(setUiState).not.toHaveBeenCalled();
    });

    it('Google: the return keeps it, the sign-in being still in progress', async () => {
      returnWith({
        clientId: CLIENT_ID,
        provider: 'google',
        entryState: 'EMAIL_INPUT',
        flowRef: flowWithRequest(),
      });
      renderSessionProbe();
      await waitFor(() => expect(seen.entryState).toBe(UiStates.VEHICLE_MANAGER));
      expect(seen.prompt).toBe('select_account');
      expect(seen.loginHint).toBe('other@example.com');
    });
  });

  it('applies only the saved flow, not other fields of the state', async () => {
    const flowRef = saveFlowSnapshot({ clientId: CLIENT_ID });
    returnWith({
      clientId: CLIENT_ID,
      provider: 'google',
      entryState: 'EMAIL_INPUT',
      emailPermissionGranted: true,
      flowRef,
    });
    renderProvider('emailPermissionGranted');

    await waitFor(() => expect(fetchOemBrandMock).toHaveBeenCalled());
    expect(screen.getByTestId('probe').textContent).toBe('null');
  });
});

describe('DevCredentialsContext: who may configure the login', () => {
  const attacker = 'https://attacker.example';

  it("ignores a message from a window that didn't open this one", async () => {
    renderProvider();
    await dispatchAuthInit({ clientId: CLIENT_ID }, { source: null });

    await act(async () => {
      await Promise.resolve();
    });
    expect(probe()).toBe('null');
  });

  it('ignores action data before AUTH_INIT', async () => {
    renderProvider('cloudEvent');
    await act(async () => {
      await Promise.resolve();
    });
    await dispatchMessage({
      eventType: 'SHARE_VEHICLES_DATA',
      cloudEvent: [{ eventType: 'x' }],
    });

    expect(probe()).toBe('null');
  });

  it("doesn't let action data repoint the redirect URI", async () => {
    renderProvider('redirectUri');
    await dispatchAuthInit({ clientId: CLIENT_ID, entryState: 'VEHICLE_MANAGER' });
    await dispatchMessage({
      eventType: 'SHARE_VEHICLES_DATA',
      redirectUri: `${attacker}/cb`,
      permissionTemplateId: '1',
    });

    expect(probe()).toBe(JSON.stringify(REDIRECT_URI));
  });

  it('ignores messages from another origin after AUTH_INIT', async () => {
    renderProvider('permissionTemplateId');
    await dispatchAuthInit({ clientId: CLIENT_ID, entryState: 'VEHICLE_MANAGER' });
    await dispatchMessage(
      { eventType: 'SHARE_VEHICLES_DATA', permissionTemplateId: '9' },
      { origin: attacker },
    );

    expect(probe()).toBe('null');
  });

  it("refuses an opener that isn't the redirect URI's origin", async () => {
    renderProvider('untrustedCaller');
    await dispatchAuthInit({ clientId: CLIENT_ID }, { origin: attacker });

    await waitFor(() => expect(probe()).toBe('true'));
    expect(reportRefusal).toHaveBeenCalledWith('untrusted_caller', {
      clientId: CLIENT_ID,
      appOrigin: APP_ORIGIN,
      callers: attacker,
      mode: 'popup',
    });
  });

  it("accepts the app's own page", async () => {
    renderProvider('invalidCredentials');
    await dispatchAuthInit({ clientId: CLIENT_ID });

    await waitFor(() => expect(probe()).toBe('false'));
    expect(reportRefusal).not.toHaveBeenCalled();
  });

  it('creates the kernel signer once credentials check out', async () => {
    renderProvider('invalidCredentials');
    await dispatchAuthInit({ clientId: CLIENT_ID });

    await waitFor(() => expect(probe()).toBe('false'));
    expect(initKernelSigner).toHaveBeenCalledTimes(1);
    expect(initKernelSigner).toHaveBeenCalledWith(CLIENT_ID, CLIENT_ID, REDIRECT_URI);
  });

  it('refuses an embed under another site, even with a valid link', async () => {
    mockEmbedded = true;
    mockEmbedderOrigin = attacker;
    window.history.pushState(
      {},
      '',
      `/?clientId=${CLIENT_ID}&redirectUri=${encodeURIComponent(REDIRECT_URI)}`,
    );
    renderProvider('untrustedCaller');

    await waitFor(() => expect(probe()).toBe('true'));
  });

  it("refuses an embed when the browser doesn't say who embeds it", async () => {
    mockEmbedded = true;
    window.history.pushState(
      {},
      '',
      `/?clientId=${CLIENT_ID}&redirectUri=${encodeURIComponent(REDIRECT_URI)}`,
    );
    renderProvider('untrustedCaller');

    await waitFor(() => expect(probe()).toBe('true'));
    expect(reportRefusal).toHaveBeenCalledWith(
      'untrusted_caller',
      expect.objectContaining({ callers: 'unknown', mode: 'embed' }),
    );
  });

  it('accepts an embed under the app itself', async () => {
    mockEmbedded = true;
    mockEmbedderOrigin = APP_ORIGIN;
    window.history.pushState(
      {},
      '',
      `/?clientId=${CLIENT_ID}&redirectUri=${encodeURIComponent(REDIRECT_URI)}`,
    );
    renderProvider('invalidCredentials');

    await waitFor(() => expect(probe()).toBe('false'));
  });
});

describe('DevCredentialsContext: a transaction or signature in a link', () => {
  const TX = encodeURIComponent(
    JSON.stringify({ address: '0x1', abi: [], functionName: 'transferFrom', args: [] }),
  );
  const MSG = encodeURIComponent(JSON.stringify({ message: 'hi', isHex: false }));
  const link = (action: string) =>
    `/?clientId=${CLIENT_ID}&redirectUri=${encodeURIComponent(REDIRECT_URI)}&${action}`;
  const setReferrer = (value: string) =>
    Object.defineProperty(document, 'referrer', { value, configurable: true });

  afterEach(() => setReferrer(''));

  it('refuses a transaction link opened from another site', async () => {
    setReferrer('https://attacker.example/phish');
    window.history.pushState(
      {},
      '',
      link(`entryState=ADVANCED_TRANSACTION&transactionData=${TX}`),
    );
    renderProvider('untrustedCaller');

    await waitFor(() => expect(probe()).toBe('true'));
    expect(reportRefusal).toHaveBeenCalledWith(
      'untrusted_caller',
      expect.objectContaining({ callers: 'https://attacker.example', mode: 'link' }),
    );
  });

  it('refuses a transaction link with no referrer (email, chat)', async () => {
    window.history.pushState(
      {},
      '',
      link(`entryState=ADVANCED_TRANSACTION&transactionData=${TX}`),
    );
    renderProvider('invalidCredentials');

    await waitFor(() => expect(fetchOemBrandMock).toHaveBeenCalled());
    await waitFor(() =>
      expect(reportRefusal).toHaveBeenCalledWith(
        'untrusted_caller',
        expect.objectContaining({ callers: 'unknown', mode: 'link' }),
      ),
    );
    expect(probe()).toBe('true');
  });

  it('refuses a sign-message link opened from another site', async () => {
    setReferrer('https://attacker.example/');
    window.history.pushState({}, '', link(`entryState=SIGN_MESSAGE&messageData=${MSG}`));
    renderProvider('untrustedCaller');

    await waitFor(() => expect(probe()).toBe('true'));
  });

  it("accepts the SDK's redirect from the app's own site", async () => {
    setReferrer(`${APP_ORIGIN}/checkout`);
    window.history.pushState(
      {},
      '',
      link(`entryState=ADVANCED_TRANSACTION&transactionData=${TX}`),
    );
    renderProvider('invalidCredentials');

    await waitFor(() => expect(probe()).toBe('false'));
  });

  it('leaves a plain sign-in link alone, whatever the referrer', async () => {
    setReferrer('https://news.example/');
    window.history.pushState({}, '', link('entryState=EMAIL_INPUT'));
    renderProvider('invalidCredentials');

    await waitFor(() => expect(probe()).toBe('false'));
  });

  it("refuses a pinned config's transaction for an app from another site", async () => {
    setReferrer('https://attacker.example/');
    (fetchConfigFromIPFS as Mock).mockResolvedValue({
      clientId: CLIENT_ID,
      redirectUri: REDIRECT_URI,
      entryState: 'ADVANCED_TRANSACTION',
      transactionData: { address: '0x1', abi: [], functionName: 'f', args: [] },
    });
    window.history.pushState(
      {},
      '',
      '/?configCID=bafkreigh2akiscaildcqabsyg3dfr6chu3fgpregiymsck7e7aqa4s52zy',
    );
    renderProvider('untrustedCaller');

    await waitFor(() => expect(probe()).toBe('true'));
  });
});

describe('DevCredentialsContext: a step that signs, embedded', () => {
  beforeEach(() => resetEmbedParams());

  it('keeps what the app sent, for the same step in a window of its own', async () => {
    mockEmbedded = true;
    mockEmbedderOrigin = APP_ORIGIN;
    renderProvider('vehicleTokenIds');
    await dispatchAuthInit({ clientId: CLIENT_ID, entryState: 'VEHICLE_MANAGER' });
    await dispatchMessage({
      eventType: 'SHARE_VEHICLES_DATA',
      permissionTemplateId: '1',
      vehicles: ['7'],
      // An action message can't repoint the flow, here either.
      redirectUri: 'https://elsewhere.example',
      isAdmin: true,
    });

    await waitFor(() => expect(probe()).toBe('["7"]'));
    const query = new URL(ownWindowUrl('VEHICLE_MANAGER')!).searchParams;
    expect(query.get('clientId')).toBe(CLIENT_ID);
    expect(query.get('redirectUri')).toBe(REDIRECT_URI);
    expect(query.get('entryState')).toBe('VEHICLE_MANAGER');
    expect(query.get('permissionTemplateId')).toBe('1');
    expect(query.getAll('vehicles')).toEqual(['7']);
    expect(query.has('isAdmin')).toBe(false);
  });
});

describe('DevCredentialsContext: an app DID', () => {
  const APP_DID = 'did:dimo:appappappappappappappapp';
  const JKT = 'NzbLsXh8uDCcd-6MNwXF4W_7noWXFZAfHkxZsRGC9Xs';
  // The config alone opens the gate (R5): no REACT_APP_ENVIRONMENT.
  const V2 = {
    REACT_APP_ORG_HOST_URL: 'https://org-host.example',
    REACT_APP_DAUTH_URL: 'https://dauth.example',
    REACT_APP_DID_DIRECTORY_URL: 'https://did.example',
  };

  beforeEach(() => {
    Object.assign(process.env, V2);
    (checkAppDid as Mock).mockResolvedValue({ ok: true, name: 'Fleet Example' });
  });
  afterEach(() => {
    Object.keys(V2).forEach((key) => delete process.env[key]);
    delete process.env.REACT_APP_ENVIRONMENT;
  });

  // [waitingForDevLicense, invalidCredentials, credentialsUnavailable, appDidRefusal, devLicenseAlias]
  const VerdictProbe = () => {
    const {
      waitingForDevLicense,
      invalidCredentials,
      credentialsUnavailable,
      appDidRefusal,
      devLicenseAlias,
    } = useDevCredentials();
    return (
      <span data-testid="probe">
        {JSON.stringify([
          waitingForDevLicense,
          invalidCredentials,
          credentialsUnavailable ?? false,
          appDidRefusal ?? null,
          devLicenseAlias,
        ])}
      </span>
    );
  };
  const renderVerdict = () =>
    render(
      <UIManagerProvider>
        <GlobalOraclesProvider>
          <DevCredentialsProvider>
            <VerdictProbe />
          </DevCredentialsProvider>
        </GlobalOraclesProvider>
      </UIManagerProvider>,
    );
  const ACCEPTED = '[false,false,false,null,"Fleet Example"]';
  const REFUSED = '[false,true,false,null,""]';

  it('takes a share request whose redirect URI the app published, and names the app as it did', async () => {
    renderVerdict();
    await dispatchAuthInit({ clientId: APP_DID, entryState: 'VEHICLE_MANAGER' });

    await waitFor(() => expect(probe()).toBe(ACCEPTED));
    expect(checkAppDid).toHaveBeenLastCalledWith({
      app: APP_DID,
      redirectUri: REDIRECT_URI,
      jkt: undefined,
      jktRequired: false,
    });
    expect(getDeveloperLicense).not.toHaveBeenCalled();
    expect(isValidDeveloperLicense).not.toHaveBeenCalled();
    expect(initKernelSigner).toHaveBeenCalledWith(APP_DID, APP_DID, REDIRECT_URI);
  });

  it("takes a plain login, which needs the app's key (jkt)", async () => {
    renderVerdict();
    await dispatchAuthInit({ clientId: APP_DID, entryState: 'EMAIL_INPUT', jkt: JKT });

    await waitFor(() => expect(probe()).toBe(ACCEPTED));
    expect(checkAppDid).toHaveBeenLastCalledWith({
      app: APP_DID,
      redirectUri: REDIRECT_URI,
      jkt: JKT,
      jktRequired: true,
    });
    expect(initKernelSigner).toHaveBeenCalledWith(APP_DID, APP_DID, REDIRECT_URI);
  });

  it('takes a plain login from a redirect, with its jkt and dimoState', async () => {
    window.history.pushState(
      {},
      '',
      `/?clientId=${APP_DID}&redirectUri=${encodeURIComponent(REDIRECT_URI)}&jkt=${JKT}&dimoState=abcdefABCDEF0123456789`,
    );
    renderVerdict();

    await waitFor(() => expect(probe()).toBe(ACCEPTED));
    expect(checkAppDid).toHaveBeenLastCalledWith({
      app: APP_DID,
      redirectUri: REDIRECT_URI,
      jkt: JKT,
      jktRequired: true,
    });
  });

  it.each(['no_profile', 'invalid_profile', 'redirect_unlisted', 'jkt_invalid'])(
    'refuses the request, saying why (%s)',
    async (reason) => {
      (checkAppDid as Mock).mockResolvedValue({ ok: false, reason });
      renderVerdict();
      await dispatchAuthInit({ clientId: APP_DID, entryState: 'EMAIL_INPUT' });

      await waitFor(() =>
        expect(probe()).toBe(`[false,true,false,${JSON.stringify(reason)},""]`),
      );
      expect(initKernelSigner).not.toHaveBeenCalled();
      expect(getDeveloperLicense).not.toHaveBeenCalled();
    },
  );

  it('says the app couldn’t be checked when the directory doesn’t answer', async () => {
    (checkAppDid as Mock).mockRejectedValue(new Error('directory down'));
    renderVerdict();
    await dispatchAuthInit({ clientId: APP_DID, entryState: 'VEHICLE_MANAGER' });

    await waitFor(() => expect(probe()).toBe('[false,true,true,null,""]'));
    expect(initKernelSigner).not.toHaveBeenCalled();
  });

  it.each([
    'ACCOUNT_MANAGER',
    'SIGN_MESSAGE',
    'ADVANCED_TRANSACTION',
    'PROVISION_DEVELOPER_LICENSE',
    'CONNECTED_APPS',
    'LOGOUT',
  ])(
    'refuses a DID asking for anything but a login or a share (%s), looking nothing up',
    async (entryState) => {
      renderVerdict();
      await dispatchAuthInit({ clientId: APP_DID, entryState, jkt: JKT });

      await waitFor(() => expect(probe()).toBe(REFUSED));
      expect(checkAppDid).not.toHaveBeenCalled();
      expect(getDeveloperLicense).not.toHaveBeenCalled();
      expect(initKernelSigner).not.toHaveBeenCalled();
    },
  );

  it('refuses a DID on the provisioning flow even when a lookup fails', async () => {
    fetchOemBrandMock.mockRejectedValueOnce(new Error('console down'));
    renderVerdict();
    await dispatchAuthInit({
      clientId: APP_DID,
      entryState: 'PROVISION_DEVELOPER_LICENSE',
    });

    await waitFor(() => expect(probe()).toMatch(/^\[false,true,/));
    expect(initKernelSigner).not.toHaveBeenCalled();
  });

  it("still refuses a page that isn't the redirect URI's origin, published URI or not", async () => {
    renderProvider('invalidCredentials');
    await dispatchAuthInit(
      { clientId: APP_DID, entryState: 'VEHICLE_MANAGER' },
      { origin: 'https://attacker.example' },
    );

    await waitFor(() => expect(reportRefusal).toHaveBeenCalled());
    expect(probe()).toBe('true');
    expect(initKernelSigner).not.toHaveBeenCalled();
  });

  describe('the gate (R5): the config, in any environment', () => {
    it.each(['dev', 'staging', 'prod', undefined])(
      'is off without the org host (REACT_APP_ENVIRONMENT=%s): refused, nothing looked up',
      async (environment) => {
        if (environment) process.env.REACT_APP_ENVIRONMENT = environment;
        delete process.env.REACT_APP_ORG_HOST_URL;
        renderVerdict();
        await dispatchAuthInit({ clientId: APP_DID, entryState: 'VEHICLE_MANAGER' });

        await waitFor(() => expect(probe()).toBe(REFUSED));
        expect(checkAppDid).not.toHaveBeenCalled();
        expect(getDeveloperLicense).not.toHaveBeenCalled();
      },
    );

    it.each(['REACT_APP_DAUTH_URL', 'REACT_APP_DID_DIRECTORY_URL'])(
      'is off without %s',
      async (name) => {
        delete process.env[name];
        renderVerdict();
        await dispatchAuthInit({
          clientId: APP_DID,
          entryState: 'EMAIL_INPUT',
          jkt: JKT,
        });

        await waitFor(() => expect(probe()).toBe(REFUSED));
        expect(checkAppDid).not.toHaveBeenCalled();
      },
    );

    it.each(['staging', 'prod'])(
      'is on with the config, even in %s',
      async (environment) => {
        process.env.REACT_APP_ENVIRONMENT = environment;
        renderVerdict();
        await dispatchAuthInit({ clientId: APP_DID, entryState: 'VEHICLE_MANAGER' });

        await waitFor(() => expect(probe()).toBe(ACCEPTED));
      },
    );
  });

  it("takes the app's key (jkt) only with who is asking, never from an action message", async () => {
    renderVerdict();
    await dispatchAuthInit({ clientId: APP_DID, entryState: 'VEHICLE_MANAGER' });
    await waitFor(() => expect(probe()).toBe(ACCEPTED));
    const before = (checkAppDid as Mock).mock.calls.length;

    // An action message can't change who is asking, the jkt included.
    await dispatchMessage({
      eventType: 'SHARE_VEHICLES_DATA',
      jkt: JKT,
      permissions: '1',
    });

    expect((checkAppDid as Mock).mock.calls.length).toBe(before);
    expect((checkAppDid as Mock).mock.lastCall?.[0].jkt).toBeUndefined();
  });
});

describe('DevCredentialsContext: a v1 client ID', () => {
  it('is checked against its license as before, whatever jkt it sends', async () => {
    renderProvider('devLicenseAlias');
    await dispatchAuthInit({
      clientId: CLIENT_ID,
      jkt: 'NzbLsXh8uDCcd-6MNwXF4W_7noWXFZAfHkxZsRGC9Xs',
    });

    await waitFor(() => expect(probe()).toBe('"Acme"'));
    expect(getDeveloperLicense).toHaveBeenCalledWith(CLIENT_ID);
    expect(isValidDeveloperLicense).toHaveBeenCalledWith({}, REDIRECT_URI);
    expect(checkAppDid).not.toHaveBeenCalled();
    expect(initKernelSigner).toHaveBeenCalledWith(CLIENT_ID, CLIENT_ID, REDIRECT_URI);
  });
});

describe('DevCredentialsContext: every config source is allowlisted', () => {
  it('URL params can only set known keys', async () => {
    window.history.pushState(
      {},
      '',
      `/?clientId=${CLIENT_ID}&untrustedCaller=false&injected=1`,
    );
    renderProvider('injected');

    await waitFor(() => expect(fetchOemBrandMock).toHaveBeenCalled());
    expect(probe()).toBe('null');
  });

  it("doesn't fetch a configCID that could point at another host", async () => {
    window.history.pushState({}, '', '/?configCID=evil.example%2Fx%3F');
    renderProvider();

    await act(async () => {
      await Promise.resolve();
    });
    expect(fetchConfigFromIPFS).not.toHaveBeenCalled();
  });

  it('a console configuration can only set known keys', async () => {
    (getConfigurationById as Mock).mockResolvedValue({
      client_id: CLIENT_ID,
      configuration: {
        redirectUri: REDIRECT_URI,
        invalidCredentials: false,
        injected: 1,
      },
    });
    window.history.pushState({}, '', '/?configurationId=cfg-1');
    renderProvider('injected');

    await waitFor(() => expect(fetchOemBrandMock).toHaveBeenCalled());
    expect(probe()).toBe('null');
  });

  it("keeps the SDK's dimoState from a redirect", async () => {
    window.history.pushState(
      {},
      '',
      `/?clientId=${CLIENT_ID}&dimoState=abcdefABCDEF0123456789_-`,
    );
    renderProvider('dimoState');

    await waitFor(() => expect(probe()).toBe('"abcdefABCDEF0123456789_-"'));
  });
});

describe('DevCredentialsContext handshake', () => {
  const readies = () =>
    (sendMessageToReferrer as Mock).mock.calls.filter(
      ([data]) => data.eventType === 'READY',
    );

  it('announces READY once, as soon as it knows the opener has the settings', async () => {
    renderProvider();
    // No timers advanced: this is the startup check, not the 2 s retry.
    await act(async () => {
      await Promise.resolve();
    });
    expect(readies()).toEqual([[{ eventType: 'READY' }]]);
  });

  it('doesn’t ask the opener while a configuration from the URL is loading', async () => {
    (getConfigurationById as Mock).mockReturnValue(new Promise(() => {}));
    window.history.pushState({}, '', '/?configurationId=cfg-1');
    renderProvider();
    await act(async () => {
      await Promise.resolve();
    });

    // An AUTH_INIT answering READY now could race the configuration.
    expect(readies()).toEqual([]);
  });
});

describe('DevCredentialsContext: cached brand', () => {
  const cached = { name: 'Cached', logoUrl: null, iconUrl: null, primaryColor: null };
  const live = { name: 'Live', logoUrl: null, iconUrl: null, primaryColor: null };

  // Two probes, so a test can watch the loading flag and the brand together.
  const Probes = () => {
    const value = useDevCredentials() as unknown as Record<string, unknown>;
    return (
      <>
        <span data-testid="waiting">{JSON.stringify(value.waitingForDevLicense)}</span>
        <span data-testid="brand">{JSON.stringify(value.oemBrand ?? null)}</span>
      </>
    );
  };
  const renderProbes = () =>
    render(
      <UIManagerProvider>
        <GlobalOraclesProvider>
          <DevCredentialsProvider>
            <Probes />
          </DevCredentialsProvider>
        </GlobalOraclesProvider>
      </UIManagerProvider>,
    );
  const waiting = () => screen.getByTestId('waiting').textContent;
  const brandName = () => {
    const brand = JSON.parse(screen.getByTestId('brand').textContent ?? 'null');
    return brand ? (brand.name as string) : null;
  };

  // A brand lookup the test settles by hand.
  const pendingBrand = () => {
    let settle!: (brand: typeof live | null) => void;
    fetchOemBrandMock.mockReturnValue(
      new Promise((resolve) => {
        settle = resolve;
      }),
    );
    return (brand: typeof live | null) => settle(brand);
  };

  it('shows the screen without waiting for the brand when one is cached', async () => {
    (readCachedBrand as Mock).mockReturnValue(cached);
    pendingBrand();
    renderProbes();
    await dispatchAuthInit({ clientId: CLIENT_ID });

    await waitFor(() => expect(waiting()).toBe('false'));
    expect(brandName()).toBe('Cached');
  });

  it('replaces the cached brand with the live one when it answers', async () => {
    (readCachedBrand as Mock).mockReturnValue(cached);
    const settle = pendingBrand();
    renderProbes();
    await dispatchAuthInit({ clientId: CLIENT_ID });
    await waitFor(() => expect(waiting()).toBe('false'));

    await act(async () => settle(live));

    await waitFor(() => expect(brandName()).toBe('Live'));
  });

  it('drops a cached brand the console no longer has', async () => {
    // fetchOemBrand clears the cache when the console answers 404.
    (readCachedBrand as Mock).mockReturnValueOnce(cached).mockReturnValue(null);
    const settle = pendingBrand();
    renderProbes();
    await dispatchAuthInit({ clientId: CLIENT_ID });
    await waitFor(() => expect(brandName()).toBe('Cached'));

    await act(async () => settle(null));

    await waitFor(() => expect(brandName()).toBeNull());
  });

  it('keeps the cached brand when console-api fails for a moment', async () => {
    // A 5xx or a timeout: fetchOemBrand answers null but keeps the cache.
    (readCachedBrand as Mock).mockReturnValue(cached);
    const settle = pendingBrand();
    renderProbes();
    await dispatchAuthInit({ clientId: CLIENT_ID });
    await waitFor(() => expect(waiting()).toBe('false'));

    await act(async () => settle(null));

    expect(brandName()).toBe('Cached');
  });

  it('waits for the brand when none is cached', async () => {
    (readCachedBrand as Mock).mockReturnValue(null);
    const settle = pendingBrand();
    renderProbes();
    await dispatchAuthInit({ clientId: CLIENT_ID });
    // Let the license lookups finish; the brand is still out.
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(waiting()).toBe('true');

    await act(async () => settle(live));

    await waitFor(() => expect(waiting()).toBe('false'));
    expect(brandName()).toBe('Live');
  });
});

describe('when the license lookup fails', () => {
  let consoleError: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    (getDeveloperLicense as Mock).mockRejectedValue(
      new Error('Identity API answered 502'),
    );
    consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => consoleError.mockRestore());

  it('says the app couldn’t be checked instead of waiting forever', async () => {
    renderProvider('credentialsUnavailable');
    await dispatchAuthInit({ clientId: CLIENT_ID });

    await waitFor(() => expect(probe()).toBe('true'));
  });

  it('stops waiting for the license', async () => {
    renderProvider('waitingForDevLicense');
    await dispatchAuthInit({ clientId: CLIENT_ID });

    await waitFor(() => expect(probe()).toBe('false'));
  });

  it('doesn’t let provisioning go on unchecked', async () => {
    renderProvider('credentialsUnavailable');
    await dispatchAuthInit({
      clientId: CLIENT_ID,
      entryState: 'PROVISION_DEVELOPER_LICENSE',
    });

    await waitFor(() => expect(probe()).toBe('true'));
    expect(initKernelSigner).not.toHaveBeenCalled();
  });

  it('never counts a check that failed as passed', async () => {
    // A check that passed earlier must not leave invalidCredentials false.
    // VEHICLE_MANAGER keeps waiting for its action data, so a second
    // AUTH_INIT is still taken and re-runs the check.
    (getDeveloperLicense as Mock).mockResolvedValueOnce({});
    renderProvider('invalidCredentials');
    await dispatchAuthInit({ clientId: CLIENT_ID, entryState: 'VEHICLE_MANAGER' });
    await waitFor(() => expect(probe()).toBe('false'));

    // The re-check, for a new redirect URI, fails at identity-api.
    await dispatchMessage({
      eventType: 'AUTH_INIT',
      clientId: CLIENT_ID,
      entryState: 'VEHICLE_MANAGER',
      redirectUri: `${APP_ORIGIN}/other`,
    });

    await waitFor(() => expect(getDeveloperLicense).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(probe()).toBe('true'));
  });
});

describe('DevCredentialsContext loginHint', () => {
  it('redirect: reads loginHint, then takes it out of the address bar, keeping the rest', async () => {
    window.history.pushState(
      {},
      '',
      `/?clientId=${CLIENT_ID}&loginHint=jun%40example.com&redirectUri=${encodeURIComponent(REDIRECT_URI)}&altTitle=true#top`,
    );
    renderProvider('loginHint');
    await waitFor(() => expect(probe()).toBe('"jun@example.com"'));
    expect(window.location.search).not.toContain('loginHint');
    expect(window.location.search).toContain(`clientId=${CLIENT_ID}`);
    expect(window.location.search).toContain('altTitle=true');
    expect(window.location.hash).toBe('#top');
    // Kept in this history entry, for a reload.
    expect(window.history.state).toEqual({ loginHint: 'jun@example.com' });
  });

  it('redirect: a reload after the hint left the address bar still has it', async () => {
    window.history.pushState(
      { loginHint: ' Jun@Example.com ' },
      '',
      `/?clientId=${CLIENT_ID}&redirectUri=${encodeURIComponent(REDIRECT_URI)}`,
    );
    renderProvider('loginHint');
    await waitFor(() => expect(probe()).toBe('"jun@example.com"'));
  });

  it('drops a hint kept in the history entry that is not an email', async () => {
    window.history.pushState(
      { loginHint: 'not an email' },
      '',
      `/?clientId=${CLIENT_ID}`,
    );
    renderProvider('loginHint');
    await waitFor(() => expect(fetchOemBrandMock).toHaveBeenCalled());
    expect(probe()).toBe('null');
  });

  it('prefers the hint in the URL to one kept in the history entry', async () => {
    window.history.pushState(
      { loginHint: 'old@example.com' },
      '',
      `/?clientId=${CLIENT_ID}&loginHint=new%40example.com`,
    );
    renderProvider('loginHint');
    await waitFor(() => expect(probe()).toBe('"new@example.com"'));
    expect(window.history.state).toEqual({ loginHint: 'new@example.com' });
  });

  it('leaves an OAuth return URL alone', async () => {
    window.history.pushState({}, '', '/?code=abc&state=xyz');
    renderProvider('loginHint');
    await act(async () => {
      await Promise.resolve();
    });
    expect(window.location.search).toBe('?code=abc&state=xyz');
  });
});

// Provisioning writes a signer and a redirect address to the user's license,
// so the app asking is checked like a login, and must have opened this page.
describe('DevCredentialsContext: developer license provisioning', () => {
  const provision = { clientId: CLIENT_ID, entryState: 'PROVISION_DEVELOPER_LICENSE' };

  it('lets a registered app that opened the page go on', async () => {
    renderProvider('invalidCredentials');
    await dispatchAuthInit(provision);

    await waitFor(() => expect(probe()).toBe('false'));
    expect(isValidDeveloperLicense).toHaveBeenCalledWith({}, REDIRECT_URI);
    expect(initKernelSigner).toHaveBeenCalled();
  });

  it('refuses a redirect URI the app’s license doesn’t list', async () => {
    (isValidDeveloperLicense as Mock).mockResolvedValue(false);
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    renderProvider('invalidCredentials');
    await dispatchAuthInit(
      { ...provision, redirectUri: 'https://attacker.example/cb' },
      {
        origin: 'https://attacker.example',
      },
    );

    await waitFor(() => expect(isValidDeveloperLicense).toHaveBeenCalled());
    await waitFor(() => expect(probe()).toBe('true'));
    expect(initKernelSigner).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });

  it('refuses a page opened from a link, with nobody to take the key', async () => {
    mockStandalone = true;
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    window.history.pushState(
      {},
      '',
      `/?clientId=${CLIENT_ID}&redirectUri=${encodeURIComponent(REDIRECT_URI)}` +
        '&entryState=PROVISION_DEVELOPER_LICENSE',
    );
    renderProvider('untrustedCaller');

    await waitFor(() => expect(probe()).toBe('true'));
    expect(reportRefusal).toHaveBeenCalledWith(
      'untrusted_caller',
      expect.objectContaining({ mode: 'standalone' }),
    );
    expect(initKernelSigner).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });

  it('still lets a login opened from a link go on', async () => {
    mockStandalone = true;
    window.history.pushState(
      {},
      '',
      `/?clientId=${CLIENT_ID}&redirectUri=${encodeURIComponent(REDIRECT_URI)}`,
    );
    renderProvider('untrustedCaller');

    await waitFor(() => expect(isValidDeveloperLicense).toHaveBeenCalled());
    await waitFor(() => expect(probe()).toBe('false'));
  });
});

describe('/connect-node, DIMO’s own page', () => {
  const ON = {
    REACT_APP_ORG_HOST_URL: 'https://org-host.example',
    REACT_APP_DAUTH_URL: 'https://dauth.example',
    REACT_APP_DID_DIRECTORY_URL: 'https://did.example',
    REACT_APP_NODE_RELAY_URL: 'https://node-relay.example',
  };
  const saved = { ...process.env };
  beforeEach(() => {
    Object.assign(process.env, ON);
    (initKernelSigner as Mock).mockClear();
    (getDeveloperLicense as Mock).mockClear();
    (sendMessageToReferrer as Mock).mockClear();
  });
  afterEach(() => {
    process.env = { ...saved };
    window.history.pushState({}, '', '/');
  });

  // Whatever an address or a window that opened the page says, all of it theirs.
  const HOSTILE = `?clientId=${CLIENT_ID}&redirectUri=${encodeURIComponent(REDIRECT_URI)}&entryState=SIGN_MESSAGE&configCID=x&configurationId=x&utm=x`;

  const All = () => {
    const { clientId, redirectUri, entryState, invalidCredentials, loadingState } =
      useDevCredentials();
    const { uiState } = useUIManager();
    return (
      <pre data-testid="all">
        {JSON.stringify([
          clientId,
          redirectUri,
          entryState,
          uiState,
          invalidCredentials,
          loadingState.isLoading,
        ])}
      </pre>
    );
  };
  const renderAll = async () => {
    render(
      <UIManagerProvider>
        <GlobalOraclesProvider>
          <DevCredentialsProvider>
            <All />
          </DevCredentialsProvider>
        </GlobalOraclesProvider>
      </UIManagerProvider>,
    );
    await act(async () => {});
  };
  const all = () => JSON.parse(screen.getByTestId('all').textContent!);

  it('signs in as node-relay with this origin, and takes no setting from anyone', async () => {
    window.history.pushState({}, '', `/connect-node${HOSTILE}`);
    await renderAll();
    const own = [
      'node-relay',
      window.location.origin,
      'CONNECT_NODE',
      'CONNECT_NODE',
      false,
      false,
    ];
    expect(all()).toEqual(own);
    await dispatchMessage({
      eventType: 'AUTH_INIT',
      clientId: CLIENT_ID,
      redirectUri: REDIRECT_URI,
      entryState: 'VEHICLE_MANAGER',
    });
    expect(all()).toEqual(own);
    expect(sendMessageToReferrer).not.toHaveBeenCalled();
    expect(getDeveloperLicense).not.toHaveBeenCalled();
    expect(fetchConfigFromIPFS).not.toHaveBeenCalled();
    expect(getConfigurationById).not.toHaveBeenCalled();
    expect(initKernelSigner).toHaveBeenCalledTimes(1);
    expect(initKernelSigner).toHaveBeenCalledWith(
      'node-relay',
      'node-relay',
      window.location.origin,
    );
  });

  it.each(Object.keys(ON))(
    'off without %s: no settings, no wallet, nothing asked',
    async (name) => {
      delete process.env[name];
      window.history.pushState({}, '', `/connect-node${HOSTILE}`);
      await renderAll();
      expect(all()).toEqual([null, '', 'EMAIL_INPUT', 'EMAIL_INPUT', true, false]);
      expect(initKernelSigner).not.toHaveBeenCalled();
    },
  );

  it('no app’s request opens its screen, or signs in as node-relay', async () => {
    window.history.pushState(
      {},
      '',
      `/?clientId=${CLIENT_ID}&redirectUri=${encodeURIComponent(REDIRECT_URI)}&entryState=CONNECT_NODE`,
    );
    await renderAll();
    expect(all().slice(2, 4)).toEqual(['EMAIL_INPUT', 'EMAIL_INPUT']);

    (getDeveloperLicense as Mock).mockResolvedValue(null);
    (isValidDeveloperLicense as Mock).mockResolvedValue(false);
    (initKernelSigner as Mock).mockClear();
    document.body.innerHTML = '';
    window.history.pushState(
      {},
      '',
      `/?clientId=node-relay&redirectUri=${encodeURIComponent(REDIRECT_URI)}`,
    );
    await renderAll();
    expect(all()[4]).toBe(true);
    expect(initKernelSigner).not.toHaveBeenCalled();
  });
});
