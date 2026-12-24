/* eslint-disable import/first -- vi.mock calls must precede the imports they mock */
/**
 * Signing in with a phone number end to end. The real App, screens,
 * UIManager, AuthProvider, phone calls and transactions SDK (0.11.0) run
 * against a fake accounts v2 that this file answers and records line by line.
 * Faked: Turnkey's enclave sealing (the code is "sealed" by naming the key
 * it's for), the wallet signer and DIMO's challenge server.
 */
import React from 'react';
import { configure, fireEvent, render, screen, waitFor } from '@testing-library/react';

const mocks = vi.hoisted(() => {
  const TOKEN_EXP = Math.floor(Date.now() / 1000) + 7200;
  const b64 = (value: object) => btoa(JSON.stringify(value));
  return {
    signer: {
      subOrganizationId: undefined as string | undefined,
      apiSessionClient: { expires: 0 },
      resetClient: () => {},
      hasActiveSession: () => false,
    },
    tokenFor: (address: string) =>
      `${b64({ alg: 'none' })}.${b64({ sub: address, exp: TOKEN_EXP })}.sig`,
    sentry: [] as unknown[][],
    /** What the app is told. */
    messages: [] as unknown[][],
  };
});

vi.mock('@sentry/react', () => ({
  captureException: (...args: unknown[]) => mocks.sentry.push(['exception', ...args]),
  captureMessage: (...args: unknown[]) => mocks.sentry.push(['message', ...args]),
  addBreadcrumb: (...args: unknown[]) => mocks.sentry.push(['breadcrumb', ...args]),
}));
vi.mock('../context/DevCredentialsContext', () => {
  const creds = {
    clientId: '0x2222222222222222222222222222222222222222',
    devLicenseAlias: 'Acme',
    oemBrand: null,
    redirectUri: 'https://acme.example/callback',
    utm: '',
    loadingState: { isLoading: false, message: '' },
    waitingForParams: false,
    waitingForDevLicense: false,
    invalidCredentials: false,
  };
  return { useDevCredentials: () => creds };
});
vi.mock('../hooks/useErrorHandler', () => ({ useErrorHandler: () => ({ error: null }) }));
vi.mock('../hooks/useConstructOAuthUrl', () => ({
  useConstructOAuthUrl: () => () => 'https://accounts.example/oauth',
}));
vi.mock('../utils/messageHandler', () => ({
  sendMessageToReferrer: (...args: unknown[]) => mocks.messages.push(['post', ...args]),
  backToThirdParty: (...args: unknown[]) => mocks.messages.push(['back', ...args]),
}));
vi.mock('../services/authService', () => ({
  generateChallenge: async ({ address }: { address: string }) => ({
    success: true,
    data: { challenge: `challenge-for:${address}`, state: address },
  }),
  submitWeb3Challenge: async ({ state }: { state: string }) => ({
    success: true,
    data: { access_token: mocks.tokenFor(state) },
  }),
  submitCodeExchange: vi.fn(),
}));
vi.mock('@turnkey/crypto', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@turnkey/crypto')>()),
  encryptOtpCodeToBundle: async (_code: string, target: string, publicKey: string) =>
    `sealed-to:${target}:for:${publicKey}`,
}));
// The wallet stack: the signer is a stand-in; the keys are real.
vi.mock('../services/turnkeyService', async () => {
  const { ApiKeyStamper } = await import('@turnkey/api-key-stamper');
  const { signer } = mocks;
  return {
    getKernelSigner: () => signer,
    getSmartContractAddress: () => `0x${signer.subOrganizationId}-sca`,
    getWalletAddress: () => `0x${signer.subOrganizationId}-eoa`,
    openApiKeySession: async (sub: string) => {
      signer.subOrganizationId = sub;
      signer.apiSessionClient = { expires: Date.now() + 11 * 60_000 };
    },
    signChallenge: async (challenge: string) => `${challenge}|signed`,
    getKeyPairStamper: (key: { privateKey: string; publicKey: string }) =>
      new ApiKeyStamper({ apiPublicKey: key.publicKey, apiPrivateKey: key.privateKey }),
  };
});

// The offered passkey is ready to add; nobody adds it here.
vi.mock('../services/passkeyEnrollment', () => ({
  prepareEnrollment: async () => ({}),
  enrollPasskey: vi.fn(),
}));

import App from '../App';
import { AuthProvider } from '../context/AuthContext';
import { UIManagerProvider } from '../context/UIManagerContext';
import { usePhoneProof } from '../hooks/usePhoneProof';
import {
  ADDRESS,
  json,
  meAnswer,
  sealedFor,
  sessionJwt,
  tokenFor,
} from '../services/v2/__tests__/codeFixtures';
import { setEmailRequest } from '../stores/AuthStateStore';

// As accountsV2Flows: whole sign-ins, on a machine that may be busy.
vi.setConfig({ testTimeout: 30_000 });
beforeAll(() => configure({ asyncUtilTimeout: 10_000 }));
afterAll(() => configure({ asyncUtilTimeout: 1_000 }));

const API = 'https://accounts.dev.dimo.org/api/v2';
const CODE = '481234';
const JUN = { email: 'jun@x.co', sub: 'sub-jun', phone: '+12125550123' };

type Body = Record<string, string>;
let requests: { line: string; body: Body }[];
/** Statuses /login/phone and /me/deploy answer first, before they work. */
let loginFailures: number[];
let deployFailures: number[];
let deployed: boolean;
let hasPasskey: boolean;

const passkeys = () => ({ hasPasskey, credentialIds: hasPasskey ? ['cred-1'] : [] });
const me = () =>
  meAnswer({
    email: JUN.email,
    subOrganizationId: JUN.sub,
    smartAccount: deployed ? { address: ADDRESS(2), chain: 'POLYGON' } : null,
    ...passkeys(),
    hasPhone: true,
    phone: { number: JUN.phone, verifiedAt: '2026-12-24T12:00:00Z' },
  });
const refuse = (status: number, code: string) =>
  json(status, { error: { code, message: 'no' } });

const answers: Record<string, (body: Body) => Response> = {
  'GET /phone-codes': () => json(200, { signIn: 'on', offers: false, country: 'US' }),
  'POST /phone-codes': () => json(202, { codeId: 'code-1', encryptionTarget: 'target' }),
  'POST /phone-codes/verify': ({ encryptedOtpBundle }) =>
    json(200, { verificationToken: tokenFor(sealedFor(encryptedOtpBundle)) }),
  'POST /login/phone': ({ phone, sessionPublicKey }) => {
    const failure = loginFailures.shift();
    if (failure) return refuse(failure, 'unavailable');
    if (phone !== JUN.phone) return refuse(404, 'not_found');
    return json(200, {
      subOrganizationId: JUN.sub,
      walletAddress: ADDRESS(1),
      did: null,
      email: JUN.email,
      session: sessionJwt(JUN.sub, sessionPublicKey),
      emailVerified: true,
      otherCredentials: false,
      ...passkeys(),
    });
  },
  'GET /me': () => json(200, me()),
  'POST /me/deploy': () => {
    const failure = deployFailures.shift();
    if (failure) return refuse(failure, 'unavailable');
    deployed = true;
    return json(200, me());
  },
};

const consoleCalls: unknown[][] = [];
beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  usePhoneProof().drop();
  mocks.sentry = [];
  mocks.messages = [];
  consoleCalls.length = 0;
  requests = [];
  loginFailures = [];
  deployFailures = [];
  deployed = true;
  hasPasskey = true;
  setEmailRequest('none');
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
      const line = `${init.method ?? 'GET'} ${String(input).replace(API, '')}`;
      const body = JSON.parse(String(init.body ?? '{}'));
      requests.push({ line, body });
      return answers[line]?.(body) ?? json(599, { error: `unexpected ${line}` });
    }),
  );
  // A device that can keep a passkey.
  vi.stubGlobal(
    'PublicKeyCredential',
    Object.assign(function PublicKeyCredential() {}, {
      isUserVerifyingPlatformAuthenticatorAvailable: async () => true,
    }),
  );
  for (const level of ['log', 'info', 'warn', 'error', 'debug'] as const) {
    vi.spyOn(console, level).mockImplementation((...args: unknown[]) => {
      consoleCalls.push([level, ...args]);
    });
  }
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const lines = () =>
  requests.map(({ line }) => line).filter((l) => l !== 'GET /phone-codes');
const button = (name: string) => screen.findByRole('button', { name });

const enterNumber = async (number: string) => {
  render(
    <UIManagerProvider>
      <AuthProvider>
        <App />
      </AuthProvider>
    </UIManagerProvider>,
  );
  fireEvent.click(await button('Use phone number'));
  fireEvent.change(await screen.findByLabelText('Phone number'), {
    target: { value: number },
  });
  fireEvent.click(await button('Text me a code'));
  await screen.findByRole('heading', { name: 'Enter the code we texted you' });
};
const enterCode = async () => {
  const [first] = screen.getAllByRole('textbox');
  fireEvent.paste(first, { clipboardData: { getData: () => CODE } });
  fireEvent.click(await button('Verify'));
};

/** The app was handed the account's token, and nothing else. */
const signedIn = () =>
  waitFor(() =>
    expect(mocks.messages).toContainEqual([
      'post',
      {
        eventType: 'authResponse',
        token: mocks.tokenFor(`0x${JUN.sub}-sca`),
        walletAddress: `0x${JUN.sub}-sca`,
        email: undefined,
        authType: 'embed',
      },
      'https://acme.example/callback',
    ]),
  );

/** Everything that leaves this page's memory but its requests to accounts. */
const keptOrTold = () =>
  JSON.stringify([
    mocks.messages,
    mocks.sentry,
    consoleCalls.map((call) => call.map(String)),
    { ...localStorage },
    { ...sessionStorage },
    document.cookie,
    window.location.href,
  ]);
const expectNoNumberOrCode = () => {
  expect(keptOrTold()).not.toMatch(/212.{0,2}555.?01/);
  expect(keptOrTold()).not.toContain(CODE);
};

it('number, code, signed in: accounts isn’t told of the sign-in a second time, and the app gets no number', async () => {
  await enterNumber('(212) 555-0123');
  expect(
    screen.getByText(
      'We sent a 6-digit code to (212) 555-0123. It expires in 5 minutes.',
    ),
  ).toBeInTheDocument();
  await enterCode();
  await signedIn();

  expect(lines()).toEqual([
    'POST /phone-codes',
    'POST /phone-codes/verify',
    'POST /login/phone',
    'GET /me',
  ]);
  expect(requests.find(({ line }) => line === 'POST /login/phone')!.body.deviceKey).toBe(
    localStorage.getItem('dimo_device_key'),
  );
  // Remembered as any account is: by email.
  expect(JSON.parse(localStorage.getItem('dimo_accounts')!)).toMatchObject([
    { email: JUN.email, subOrganizationId: JUN.sub },
  ]);
  expectNoNumberOrCode();
  expect(mocks.sentry).toEqual([]);
});

it('a right code signs in, then offers a passkey when there is none', async () => {
  hasPasskey = false;
  await enterNumber('2125550123');
  await enterCode();
  await screen.findByRole('heading', { name: 'Sign in faster next time' });
  expect(mocks.messages).toEqual([]);
  // Signed in already.
  expect(localStorage.getItem(`turnkey_session_${JUN.sub}`)).not.toBeNull();
  fireEvent.click(await button('Not now'));
  await signedIn();
});

it('a number on no account keeps the proof and asks for the email', async () => {
  await enterNumber('212 555 0199');
  await enterCode();
  expect(await screen.findByLabelText('Email')).toBeInTheDocument();
  expect(usePhoneProof().held()).toMatchObject({
    phone: '+12125550199',
    codeId: 'code-1',
    sessionKey: { privateKey: expect.any(String) },
  });
  expect(mocks.messages).toEqual([]);
  // In memory only.
  const { verificationToken, sessionKey } = usePhoneProof().held()!;
  expect(keptOrTold()).not.toContain(verificationToken);
  expect(keptOrTold()).not.toContain(sessionKey.privateKey);
  expectNoNumberOrCode();

  // Back leads to the number, not to a code already used.
  fireEvent.click(await button('Back'));
  expect(await screen.findByLabelText('Phone number')).toHaveValue('212 555 0199');
});

it('another account’s sign-in starts without the number held for this one', async () => {
  await enterNumber('212 555 0199');
  await enterCode();
  await screen.findByLabelText('Email');
  fireEvent.click(await button('Back'));
  fireEvent.click(await button('Use email'));
  await screen.findByLabelText('Email');
  expect(usePhoneProof().held()).toBeNull();
});

it('after a 503 at sign-in, Verify sends the proven code again, not the code', async () => {
  loginFailures = [503];
  await enterNumber('2125550123');
  await enterCode();
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Couldn’t sign you in just now. Try again.',
  );
  fireEvent.click(await button('Verify'));
  await signedIn();
  expect(lines().filter((line) => line === 'POST /phone-codes/verify')).toHaveLength(1);
  expect(lines().filter((line) => line === 'POST /login/phone')).toHaveLength(2);
  expectNoNumberOrCode();
});

it('after a failed deploy, the next try reuses the opened sign-in and no code', async () => {
  deployed = false;
  deployFailures = [503];
  await enterNumber('2125550123');
  await enterCode();
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Your account isn’t ready yet. Try again.',
  );
  expect(mocks.messages).toEqual([]);
  const before = lines().length;
  fireEvent.click(await button('Verify'));
  await signedIn();
  expect(lines().slice(before)).toEqual(['GET /me', 'POST /me/deploy']);
});
