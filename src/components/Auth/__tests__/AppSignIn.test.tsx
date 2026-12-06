/* eslint-disable import/first -- vi.mock calls must precede the imports they mock */
/**
 * An app DID's plain login, after the person signed in (LIWD, spec §2 steps 4
 * and 5): the sign-in code, returned the way a v1 login's token is. The real
 * messageHandler answers, so each transport is the one the app sees.
 */
import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { SigninError, UsageError } from '@dimo-network/transactions/accounts';

vi.mock('../../../services/v2/appSignIn', () => ({ signInCodeForApp: vi.fn() }));
vi.mock('../../../services/v2/cars', () => ({ emailSessionForCars: vi.fn() }));
const USER = {
  email: 'jun@x.co',
  subOrganizationId: 'sub-jun',
  walletAddress: '0x1111111111111111111111111111111111111111',
  smartContractAddress: '0x5555555555555555555555555555555555555555',
};
const mockValidateSession = vi.fn();
vi.mock('../../../context/AuthContext', () => ({
  useAuthContext: () => ({ user: USER, jwt: '', validateSession: mockValidateSession }),
}));
const APP = 'did:dimo:appappappappappappappapp';
const REDIRECT_URI = 'https://fleet.example/cb';
const JKT = 'NzbLsXh8uDCcd-6MNwXF4W_7noWXFZAfHkxZsRGC9Xs';
const DIMO_STATE = 'abcdefABCDEF0123456789';
const mockCreds: Record<string, unknown> = {};
vi.mock('../../../context/DevCredentialsContext', () => ({
  useDevCredentials: () => mockCreds,
}));
const mockUi = { setUiState: vi.fn() };
vi.mock('../../../context/UIManagerContext', () => ({
  useUIManager: () => mockUi,
}));
let mockStandalone = true;
vi.mock('../../../utils/isStandalone', () => ({ isStandalone: () => mockStandalone }));
vi.mock('../../../utils/errorUtils', () => ({ sendErrorToParent: vi.fn() }));
vi.mock('@sentry/react', () => ({ captureException: vi.fn() }));
// What must never run for an app DID: dex's challenge.
vi.mock('../../../services/authService', () => ({
  generateChallenge: vi.fn(),
  submitWeb3Challenge: vi.fn(),
}));

import { captureException } from '@sentry/react';
import { emailSessionForCars } from '../../../services/v2/cars';
import { signInCodeForApp } from '../../../services/v2/appSignIn';
import { generateChallenge, submitWeb3Challenge } from '../../../services/authService';
import { sendErrorToParent } from '../../../utils/errorUtils';
import { setAppState, setResponseMode } from '../../../utils/messageHandler';
import { UiStates } from '../../../enums';
import { AppSignIn } from '../AppSignIn';

const realLocation = window.location;
let assigned = '';
const fragmentOf = (url: URL) =>
  Object.fromEntries(new URLSearchParams(url.hash.replace(/^#/, '')));

beforeEach(() => {
  Object.keys(mockCreds).forEach((key) => delete mockCreds[key]);
  Object.assign(mockCreds, {
    clientId: APP,
    redirectUri: REDIRECT_URI,
    utm: '',
    jkt: JKT,
    dimoState: DIMO_STATE,
    devLicenseAlias: 'Fleet Example',
    oemBrand: null,
  });
  // As the dimoState param's setter does (useParamsHandler).
  setAppState(DIMO_STATE);
  mockStandalone = true;
  mockValidateSession.mockResolvedValue(true);
  vi.mocked(emailSessionForCars).mockResolvedValue(true);
  vi.mocked(signInCodeForApp).mockResolvedValue('the-code');
  assigned = '';
  Object.defineProperty(window, 'location', {
    configurable: true,
    value: {
      ...realLocation,
      set href(url: string) {
        assigned = url;
      },
    },
  });
});
afterEach(() => {
  setAppState(undefined);
  setResponseMode(undefined);
  Object.defineProperty(window, 'location', { configurable: true, value: realLocation });
  Object.defineProperty(window, 'opener', { value: null, configurable: true });
  // Nothing of dex, whatever the test did.
  expect(generateChallenge).not.toHaveBeenCalled();
  expect(submitWeb3Challenge).not.toHaveBeenCalled();
});

it("makes the code for this app and the app's key, after the session check", async () => {
  render(<AppSignIn />);

  await waitFor(() => expect(assigned).not.toBe(''));
  expect(mockValidateSession).toHaveBeenCalled();
  expect(emailSessionForCars).toHaveBeenCalledWith('sub-jun');
  expect(signInCodeForApp).toHaveBeenCalledTimes(1);
  expect(signInCodeForApp).toHaveBeenCalledWith(USER, { app: APP, jkt: JKT });
});

// Look-alike names can't be refused yet, so the redirect host is shown beside
// the name, as on the email and share screens.
it('names the app as it published itself, beside its redirect host, while it works', () => {
  vi.mocked(signInCodeForApp).mockReturnValue(new Promise(() => {}));
  render(<AppSignIn />);

  expect(
    screen.getByRole('heading', { name: 'Signing you in to Fleet Example…' }),
  ).toBeInTheDocument();
  expect(screen.getByText('fleet.example')).toBeInTheDocument();
  expect(screen.getByRole('status')).toBeInTheDocument();
});

it('shows the redirect host when the code can’t be made too', async () => {
  vi.mocked(signInCodeForApp).mockRejectedValueOnce(new Error('down'));
  render(<AppSignIn />);

  await screen.findByRole('alert');
  expect(screen.getByText('fleet.example')).toBeInTheDocument();
});

describe('the code goes back as a v1 login’s token does', () => {
  // Unlike a v1 token, by default in the fragment: a code in a query lands in
  // server, CDN and analytics logs.
  it('in the fragment of a redirect by default, with dimoState', async () => {
    render(<AppSignIn />);

    await waitFor(() => expect(assigned).not.toBe(''));
    const url = new URL(assigned);
    expect(`${url.origin}${url.pathname}`).toBe(REDIRECT_URI);
    expect(fragmentOf(url)).toEqual({ signInCode: 'the-code', dimoState: DIMO_STATE });
    expect(url.search).toBe('');
  });

  it('in the query only with responseMode=query, with dimoState', async () => {
    setResponseMode('query');
    render(<AppSignIn />);

    await waitFor(() => expect(assigned).not.toBe(''));
    const url = new URL(assigned);
    expect(`${url.origin}${url.pathname}`).toBe(REDIRECT_URI);
    expect(Object.fromEntries(url.searchParams)).toEqual({
      signInCode: 'the-code',
      dimoState: DIMO_STATE,
    });
    expect(url.hash).toBe('');
  });

  it('in the fragment with responseMode=fragment, with dimoState', async () => {
    setResponseMode('fragment');
    render(<AppSignIn />);

    await waitFor(() => expect(assigned).not.toBe(''));
    const url = new URL(assigned);
    expect(fragmentOf(url)).toEqual({ signInCode: 'the-code', dimoState: DIMO_STATE });
    expect(url.search).toBe('');
  });

  it("in a popup's authResponse, to the redirect URI's origin, with dimoState", async () => {
    mockStandalone = false;
    const postMessage = vi.fn();
    Object.defineProperty(window, 'opener', {
      value: { postMessage },
      configurable: true,
    });
    const close = vi.spyOn(window, 'close').mockImplementation(() => undefined);
    render(<AppSignIn />);

    await waitFor(() => expect(close).toHaveBeenCalled());
    expect(postMessage).toHaveBeenCalledTimes(1);
    expect(postMessage).toHaveBeenCalledWith(
      {
        eventType: 'authResponse',
        signInCode: 'the-code',
        dimoState: DIMO_STATE,
        mode: 'popup',
      },
      'https://fleet.example',
    );
    expect(assigned).toBe('');
    close.mockRestore();
  });

  it('embedded: posts the authResponse and stays on a done screen', async () => {
    mockStandalone = false;
    const postMessage = vi
      .spyOn(window, 'postMessage')
      .mockImplementation(() => undefined);
    render(<AppSignIn />);

    expect(
      await screen.findByRole('heading', { name: 'You’re signed in' }),
    ).toBeInTheDocument();
    expect(postMessage).toHaveBeenCalledWith(
      expect.objectContaining({ eventType: 'authResponse', signInCode: 'the-code' }),
      'https://fleet.example',
    );
    postMessage.mockRestore();
  });

  it('carries nothing of a v1 login: no token, wallet or email', async () => {
    setResponseMode('fragment');
    render(<AppSignIn />);

    await waitFor(() => expect(assigned).not.toBe(''));
    const url = new URL(assigned);
    for (const key of ['token', 'walletAddress', 'email']) {
      expect(url.searchParams.has(key)).toBe(false);
      expect(key in fragmentOf(url)).toBe(false);
    }
  });
});

it('makes one code under StrictMode', async () => {
  render(
    <React.StrictMode>
      <AppSignIn />
    </React.StrictMode>,
  );

  await waitFor(() => expect(assigned).not.toBe(''));
  expect(signInCodeForApp).toHaveBeenCalledTimes(1);
});

it('makes no code once the session check sends the person to sign in', async () => {
  vi.mocked(emailSessionForCars).mockResolvedValue(false);
  render(<AppSignIn />);

  await waitFor(() => expect(mockUi.setUiState).toHaveBeenCalledWith(UiStates.OTP_INPUT));
  expect(signInCodeForApp).not.toHaveBeenCalled();
  expect(screen.queryByRole('alert')).toBeNull();
});

it('says so when the code can’t be made, and Try again makes it', async () => {
  vi.mocked(signInCodeForApp).mockRejectedValueOnce(
    new SigninError('server_error', 'down', 503),
  );
  render(<AppSignIn />);

  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Couldn’t sign you in to Fleet Example',
  );
  expect(captureException).toHaveBeenCalled();
  expect(assigned).toBe('');
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

  await waitFor(() => expect(assigned).not.toBe(''));
  expect(signInCodeForApp).toHaveBeenCalledTimes(2);
  expect(fragmentOf(new URL(assigned)).signInCode).toBe('the-code');
});

it.each([
  ['dauth refusing the app (a 400)', new SigninError('invalid_request', 'no', 400)],
  ['a key the SDK refuses', new UsageError('jkt_invalid', 'bad jkt')],
])('offers no Try again for %s, only Cancel', async (_, error) => {
  vi.mocked(signInCodeForApp).mockRejectedValueOnce(error);
  render(<AppSignIn />);

  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Please contact the app’s support team.',
  );
  expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
});

it('Cancel tells the app the sign-in was cancelled', async () => {
  vi.mocked(signInCodeForApp).mockRejectedValueOnce(new Error('down'));
  render(<AppSignIn />);

  await screen.findByRole('alert');
  act(() => {
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  });
  expect(sendErrorToParent).toHaveBeenCalledWith(
    'User cancelled sign-in',
    REDIRECT_URI,
    '',
    mockUi.setUiState,
  );
});
