/* eslint-disable import/first -- vi.mock calls must precede the imports they mock */
/**
 * Signing in and up end to end, on accounts v2 only. The real screens,
 * UIManager and AuthProvider, the real code sign-in, account session module
 * and transactions SDK (0.11.0) run against a fake network (accounts and
 * Turnkey) that this file answers and records line by line. Faked: Turnkey's
 * enclave sealing (the code is "sealed" by naming the key it's for), the
 * passkey prompts (navigator.credentials and passkey creation), the wallet
 * signer and DIMO's challenge server.
 */
import React, { useState } from 'react';
import {
  act,
  configure,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';

const mocks = vi.hoisted(() => {
  const SESSION_MS = 11 * 60_000;
  const TOKEN_EXP = Math.floor(Date.now() / 1000) + 7200;
  const b64 = (value: object) => btoa(JSON.stringify(value));
  /** KernelSigner as far as sign-in uses it. */
  class FakeKernelSigner {
    subOrganizationId?: string;
    kernelAddress?: `0x${string}`;
    walletAddress?: `0x${string}`;
    apiSessionClient = { expires: 0 };
    config = {
      turnkeyApiBaseUrl: 'https://api.turnkey.com',
      sessionTimeoutSeconds: '900',
    };
    resetClient() {
      this.subOrganizationId = undefined;
      this.kernelAddress = undefined;
      this.walletAddress = undefined;
      this.apiSessionClient = { expires: 0 };
    }
    hasActiveSession() {
      return this.apiSessionClient.expires > Date.now();
    }
    async openSessionWithApiStamper(sub: string) {
      this.subOrganizationId = sub;
      this.kernelAddress = `0x${sub}-sca` as `0x${string}`;
      this.walletAddress = `0x${sub}-eoa` as `0x${string}`;
      this.apiSessionClient = { expires: Date.now() + SESSION_MS };
    }
  }
  return {
    signer: new FakeKernelSigner(),
    FakeKernelSigner,
    /** Each passkey session the signer was opened with: [sub, passkeySub]. */
    opened: [] as [string, string | null][],
    // One expiry for the whole file, so the token for an address is the same
    // whenever it is made: one made from the clock would differ from the one a
    // test expects once a second has passed between the two, and the test
    // would wait for a token that never comes.
    tokenFor: (address: string) =>
      `${b64({ alg: 'none' })}.${b64({ sub: address, exp: TOKEN_EXP })}.sig`,
    sentry: [] as unknown[][],
    messages: [] as unknown[][],
    /** The app's settings; an app DID's in its own tests. */
    creds: {} as Record<string, unknown>,
    /** Each call to DIMO's challenge server (dex): never one for an app DID. */
    dex: [] as unknown[][],
    oauthSuccess: undefined as ((token: string) => unknown) | undefined,
  };
});

vi.mock('@sentry/react', () => ({
  captureException: (...args: unknown[]) => mocks.sentry.push(['exception', ...args]),
  captureMessage: (...args: unknown[]) => mocks.sentry.push(['message', ...args]),
  addBreadcrumb: (...args: unknown[]) => mocks.sentry.push(['breadcrumb', ...args]),
}));
vi.mock('../context/DevCredentialsContext', () => ({
  useDevCredentials: () => mocks.creds,
}));
// What the app is told: postMessage and the redirect back.
vi.mock('../utils/messageHandler', () => ({
  sendMessageToReferrer: (...args: unknown[]) => mocks.messages.push(['post', ...args]),
  backToThirdParty: (...args: unknown[]) => mocks.messages.push(['back', ...args]),
}));
// Google/Apple's address: no oracles needed.
vi.mock('../hooks/useConstructOAuthUrl', () => ({
  useConstructOAuthUrl: () => () => 'https://accounts.example/oauth',
}));
vi.mock('../hooks/useOAuthCodeExchange', () => ({
  useOAuthCodeExchange: ({ onSuccess }: { onSuccess: (token: string) => unknown }) => {
    mocks.oauthSuccess = onSuccess;
    return { isExchanging: false };
  },
}));
// The offers' screens load before showing; these tests render them directly.
vi.mock('../screens', () => ({
  PasskeyOffer: { preload: async () => {} },
  PhoneAdd: { preload: async () => {} },
}));
// Phone sign-in is off, and asking accounts so is no part of these flows.
vi.mock('../services/v2/phoneStatus', () => ({
  phoneStatus: async () => null,
  phoneOffered: () => false,
}));
// The account has a phone already: no phone offer.
vi.mock('../services/v2/phone', () => ({ accountPhone: async () => '+15551234567' }));
// DIMO's challenge server: a challenge for the smart account, a token for it.
vi.mock('../services/authService', () => ({
  generateChallenge: async (params: { address: string }) => {
    mocks.dex.push(['challenge', params]);
    return {
      success: true,
      data: { challenge: `challenge-for:${params.address}`, state: params.address },
    };
  },
  submitWeb3Challenge: async (params: { state: string }) => {
    mocks.dex.push(['submit', params]);
    return { success: true, data: { access_token: mocks.tokenFor(params.state) } };
  },
}));
// Turnkey's client fetches through cross-fetch, past the fake network: its
// requests go there instead, so nothing reaches Turnkey.
vi.mock('@turnkey/http', async (importOriginal) => {
  const real = await importOriginal<typeof import('@turnkey/http')>();
  class TurnkeyClient extends real.TurnkeyClient {
    async request(url: string, body: unknown) {
      const payload = JSON.stringify(body);
      const stamp = await this.stamper.stamp(payload);
      const response = await fetch(this.config.baseUrl + url, {
        method: 'POST',
        headers: { [stamp.stampHeaderName]: stamp.stampHeaderValue },
        body: payload,
      });
      if (!response.ok) throw new Error(`Turnkey answered ${response.status}`);
      return response.json();
    }
  }
  return { ...real, TurnkeyClient };
});
// The wallet stack: the signer is a stand-in; keys and stamps are real.
vi.mock('../services/turnkeyService', async () => {
  const { ApiKeyStamper, SignatureFormat } = await import('@turnkey/api-key-stamper');
  const overKey = ({
    privateKey,
    publicKey,
  }: {
    privateKey: string;
    publicKey: string;
  }) => new ApiKeyStamper({ apiPublicKey: publicKey, apiPrivateKey: privateKey });
  return {
    getKernelSigner: () => mocks.signer,
    getSmartContractAddress: () => mocks.signer.kernelAddress,
    getWalletAddress: () => mocks.signer.walletAddress,
    openApiKeySession: async (
      sub: string,
      _stamper: unknown,
      passkeySub: string | null,
    ) => {
      mocks.opened.push([sub, passkeySub]);
      await mocks.signer.openSessionWithApiStamper(sub);
    },
    initializePasskey: async () => {
      throw new Error('no sub-org passkey session in these flows');
    },
    signChallenge: async (challenge: string) => `${challenge}|signed`,
    getApiKeyStamper: () => {
      throw new Error('no v1 bundles in these flows');
    },
    getKeyPairStamper: overKey,
    getSessionKeyStamper: overKey,
    sealOtpCode: async (_code: string, target: string, publicKey: string) =>
      `sealed-to:${target}:for:${publicKey}`,
    signRaw: (key: { privateKey: string; publicKey: string }, message: string) =>
      overKey(key).sign(message, SignatureFormat.Raw),
    passkeyStamper: {},
    passkeySessionEndsSoon: () => false,
    createKernelSigner: () => mocks.signer,
    createPasskey: async () => [
      {
        credentialId: 'bmV3LWNyZWQ',
        clientDataJson: 'cdj',
        attestationObject: 'ao',
        transports: ['AUTHENTICATOR_TRANSPORT_INTERNAL'],
      },
      'new-challenge',
    ],
  };
});

import { UIManagerProvider, useUIManager } from '../context/UIManagerContext';
import { AuthProvider } from '../context/AuthContext';
import { EmailInput } from '../components/Auth/EmailInput';
import { OtpInput } from '../components/Auth/OtpInput';
import { PasskeyGeneration } from '../components/Auth/PasskeyGeneration';
import { RelayEmailNotice } from '../components/Auth/RelayEmailNotice';
import { PasskeyLogin } from '../components/Auth/PasskeyLogin';
import { PasskeyLoginFail } from '../components/Auth/PasskeyLoginFail';
import { PasskeyOffer } from '../components/Auth/PasskeyOffer';
import { UiStates } from '../enums';
import { setEmailRequest } from '../stores/AuthStateStore';
import { provenCode } from '../services/v2/codeSignIn';
import {
  ADDRESS,
  b64url,
  json,
  sealedFor,
  sessionJwt,
  tokenFor,
} from '../services/v2/__tests__/codeFixtures';
import { resetReportOnce } from '../utils/reportOnce';

/**
 * Each flow is a whole sign-in through the real screens, SDK and crypto:
 * several requests, renders and lazy loads, each step awaited with Testing
 * Library. On a loaded machine (the suite's other workers, or anything else
 * running) one step can take seconds, so each gets up to 10 s and a test up to
 * 30 s, rather than Testing Library's 1 s and vitest's 5 s, which failed
 * flows that were only slow.
 */
vi.setConfig({ testTimeout: 30_000 });
beforeAll(() => configure({ asyncUtilTimeout: 10_000 }));
afterAll(() => configure({ asyncUtilTimeout: 1_000 }));

const ACCOUNTS = 'https://accounts.dev.dimo.org';
const TURNKEY = 'https://api.turnkey.com';
const PARENT_ORG = 'parent-org-1';

/** The screens of a sign-in, as App shows them. */
const Screens = () => {
  const { uiState } = useUIManager();
  const [email, setEmail] = useState('');
  switch (uiState) {
    case UiStates.EMAIL_INPUT:
      return <EmailInput onSubmit={setEmail} />;
    case UiStates.OTP_INPUT:
      return <OtpInput email={email} />;
    case UiStates.PASSKEY_GENERATOR:
      return <PasskeyGeneration />;
    case UiStates.SIGNUP_RELAY_NOTICE:
      return <RelayEmailNotice />;
    case UiStates.PASSKEY_LOGIN:
      return <PasskeyLogin email={email} />;
    case UiStates.PASSKEY_LOGIN_FAIL:
      return <PasskeyLoginFail email={email} />;
    case UiStates.PASSKEY_OFFER:
      return <PasskeyOffer />;
    default:
      return <p>{`screen:${uiState}`}</p>;
  }
};

// ---- the fake network ----------------------------------------------------

type Account = {
  email: string;
  sub: string;
  smartAccount: boolean;
  hasPasskey: boolean;
  credentialIds: string[];
};
type Request = {
  method: string;
  url: string;
  headers: Headers;
  body: string;
  keepalive?: boolean;
};

let accountsByEmail: Map<string, Account>;
let sessions: Map<string, Account>;
let requests: Request[];
let codeCount: number;
/**
 * The account each code was sent for: accounts ties a code to the account the
 * email had when it was sent, and /login/email answers 404 for a code sent
 * while it had none.
 */
let codeAccounts: Map<string, Account | undefined>;
/**
 * POST /v2/accounts: `made-elsewhere` makes the account just before (another
 * tab or app) and answers 409; `conflict` answers 409 for an account no code
 * reaches (a row with no sub-org, or an orphan sub-org) and makes nothing.
 */
let signUpAnswer:
  'created' | 'created-undeployed' | 'unavailable' | 'made-elsewhere' | 'conflict';
let signInsAnswer: number;
/**
 * Emails with a Turnkey sub-org but no accounts record: /login/email answers
 * them 409, with no Retry-After (final: only support can help).
 */
let orphanEmails: Set<string>;
/** Whether the device can keep a passkey, which the passkey offer needs. */
let platformAuthenticator: boolean;
/** What /login/email answers first, one status per request, before it signs in. */
let loginFailures: number[];
/** What GET /v2/me answers first, likewise: 409 with no Retry-After is final. */
let meFailures: number[];

const lines = () => requests.map(({ method, url }) => `${method} ${url}`);
const view = (account: Account) => ({
  did: null,
  email: account.email,
  emailVerified: true,
  subOrganizationId: account.sub,
  walletAddress: ADDRESS(1),
  smartAccount: account.smartAccount ? { address: ADDRESS(2), chain: 'POLYGON' } : null,
});
const me = (account: Account) => ({
  ...view(account),
  hasPasskey: account.hasPasskey,
  credentialIds: account.credentialIds,
  hasPhone: true,
});
const openSession = (account: Account, publicKey: string) => {
  const session = sessionJwt(account.sub, publicKey);
  sessions.set(session, account);
  return session;
};
const bearer = (request: Request) =>
  sessions.get((request.headers.get('authorization') ?? '').replace(/^Bearer /, ''));

const answer = (request: Request): Response => {
  const { method, url } = request;
  const body = request.body ? JSON.parse(request.body) : {};
  if (url === `${ACCOUNTS}/api/v2/email-codes`) {
    codeCount += 1;
    codeAccounts.set(`code-${codeCount}`, accountsByEmail.get(body.email));
    return json(200, { codeId: `code-${codeCount}`, encryptionTarget: 'target' });
  }
  if (url === `${ACCOUNTS}/api/v2/email-codes/verify`) {
    return json(200, { verificationToken: tokenFor(sealedFor(body.encryptedOtpBundle)) });
  }
  if (url === `${ACCOUNTS}/api/v2/login/email`) {
    const failure = loginFailures.shift();
    if (failure === 503) {
      return json(503, { error: { code: 'unavailable', message: 'try again shortly' } });
    }
    if (failure === 401) {
      return json(401, {
        error: { code: 'unauthenticated', message: 'invalid or expired code' },
      });
    }
    if (orphanEmails.has(body.email)) {
      return json(409, {
        error: { code: 'conflict', message: 'this account needs support to sign in' },
      });
    }
    const account = codeAccounts.get(body.codeId);
    if (!account) {
      return json(404, {
        error: { code: 'not_found', message: 'no account for this email' },
      });
    }
    return json(200, {
      subOrganizationId: account.sub,
      walletAddress: ADDRESS(1),
      did: null,
      session: openSession(account, body.sessionPublicKey),
      emailVerified: true,
      otherCredentials: false,
      hasPasskey: account.hasPasskey,
      credentialIds: account.credentialIds,
    });
  }
  if (url === `${ACCOUNTS}/api/v2/accounts` && method === 'POST') {
    if (signUpAnswer === 'unavailable') {
      return json(503, { error: { code: 'unavailable', message: 'try again shortly' } });
    }
    if (signUpAnswer === 'made-elsewhere') {
      accountsByEmail.set(body.email, {
        email: body.email,
        sub: `sub-${body.email.split('@')[0]}`,
        smartAccount: true,
        hasPasskey: false,
        credentialIds: [],
      });
    }
    if (signUpAnswer === 'made-elsewhere' || signUpAnswer === 'conflict') {
      return json(409, {
        error: { code: 'conflict', message: 'account exists: sign in' },
      });
    }
    const account: Account = {
      email: body.email,
      sub: `sub-${body.email.split('@')[0]}`,
      smartAccount: signUpAnswer === 'created',
      hasPasskey: Boolean(body.passkey),
      credentialIds: body.passkey ? [body.passkey.attestation.credentialId] : [],
    };
    accountsByEmail.set(account.email, account);
    return json(201, {
      account: view(account),
      session: openSession(account, body.sessionPublicKey),
    });
  }
  if (url.startsWith(`${ACCOUNTS}/api/v2/me`)) {
    const account = bearer(request);
    if (!account) return json(401, { error: { code: 'unauthenticated', message: 'no' } });
    if (url.endsWith('/me') && method === 'GET') {
      const failure = meFailures.shift();
      if (failure === 409) {
        return json(409, {
          error: { code: 'conflict', message: 'ambiguous account; contact support' },
        });
      }
      if (failure === 503) {
        return json(503, {
          error: { code: 'unavailable', message: 'try again shortly' },
        });
      }
      return json(200, me(account));
    }
    if (url.endsWith('/me/deploy')) {
      account.smartAccount = true;
      return json(200, me(account));
    }
    if (url.endsWith('/me/passkeys')) {
      account.hasPasskey = true;
      return json(200, me(account));
    }
    if (url.endsWith('/me/sign-ins')) {
      return signInsAnswer === 204
        ? new Response(null, { status: 204 })
        : json(signInsAnswer, { error: { code: 'internal', message: 'boom' } });
    }
  }
  if (url === `${TURNKEY}/public/v1/submit/stamp_login`) {
    if (stampLoginRefusal) {
      return json(stampLoginRefusal, { message: `refused: organization ${PARENT_ORG}` });
    }
    const stamp = JSON.parse(request.headers.get('X-Stamp-Webauthn') ?? '{}');
    const account = [...accountsByEmail.values()].find((a) =>
      a.credentialIds.includes(stamp.credentialId),
    );
    if (!account || body.organizationId !== PARENT_ORG) {
      return json(404, { message: 'no user found for this credential' });
    }
    return json(200, {
      activity: {
        result: {
          stampLoginResult: { session: openSession(account, body.parameters.publicKey) },
        },
      },
    });
  }
  if (url === `${TURNKEY}/public/v1/query/whoami`) {
    const account = [...accountsByEmail.values()].find(
      (a) => a.sub === body.organizationId,
    );
    return json(200, { organizationId: account?.sub, userId: `user-of-${account?.sub}` });
  }
  return json(599, { error: `unexpected ${method} ${url}` });
};

// ---- the browser ----------------------------------------------------------

/** The passkey the browser offers when asked: its credential ID (base64url). */
let browserPasskey: string;
/** A 4xx Turnkey answers every STAMP_LOGIN with, whatever the passkey; null for none. */
let stampLoginRefusal: number | null;
const assertion = () => ({
  type: 'public-key',
  id: browserPasskey,
  rawId: new ArrayBuffer(4),
  response: {
    clientDataJSON: new Uint8Array([1]).buffer,
    authenticatorData: new Uint8Array([2]).buffer,
    signature: new Uint8Array([3]).buffer,
    userHandle: null,
  },
  getClientExtensionResults: () => ({}),
});

const consoleCalls: unknown[][] = [];

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  // Each test is a new page load: what was reported so far is forgotten.
  resetReportOnce();
  localStorage.clear();
  sessionStorage.clear();
  mocks.signer = new mocks.FakeKernelSigner();
  mocks.opened = [];
  mocks.sentry = [];
  mocks.messages = [];
  mocks.dex = [];
  mocks.creds = {
    clientId: '0x2222222222222222222222222222222222222222',
    devLicenseAlias: 'Acme',
    oemBrand: null,
    redirectUri: 'https://acme.example/callback',
    utm: '',
  };
  consoleCalls.length = 0;
  accountsByEmail = new Map([
    [
      'jun@x.co',
      {
        email: 'jun@x.co',
        sub: 'sub-jun',
        smartAccount: true,
        hasPasskey: true,
        credentialIds: ['anVuLWNyZWQ'],
      },
    ],
  ]);
  sessions = new Map();
  requests = [];
  codeCount = 0;
  codeAccounts = new Map();
  signUpAnswer = 'created-undeployed';
  signInsAnswer = 204;
  orphanEmails = new Set();
  platformAuthenticator = false;
  loginFailures = [];
  meFailures = [];
  browserPasskey = 'anVuLWNyZWQ';
  stampLoginRefusal = null;
  setEmailRequest('none');
  process.env.REACT_APP_TURNKEY_PARENT_ORG_ID = PARENT_ORG;
  process.env.REACT_APP_RPCID_URL = 'localhost';
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
      const request = {
        method: init.method ?? 'GET',
        url: String(input),
        headers: new Headers(init.headers),
        body: typeof init.body === 'string' ? init.body : '',
        keepalive: init.keepalive,
      };
      requests.push(request);
      return answer(request);
    }),
  );
  // A browser with passkeys, a platform authenticator and no autofill list.
  vi.stubGlobal(
    'PublicKeyCredential',
    Object.assign(function PublicKeyCredential() {}, {
      isConditionalMediationAvailable: async () => false,
      isUserVerifyingPlatformAuthenticatorAvailable: async () => platformAuthenticator,
    }),
  );
  Object.defineProperty(navigator, 'credentials', {
    value: { get: vi.fn(async () => assertion()) },
    configurable: true,
  });
  for (const level of ['log', 'info', 'warn', 'error', 'debug'] as const) {
    vi.spyOn(console, level).mockImplementation((...args: unknown[]) => {
      consoleCalls.push([level, ...args]);
    });
  }
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  delete process.env.REACT_APP_TURNKEY_PARENT_ORG_ID;
});

const renderLogin = () =>
  render(
    <UIManagerProvider>
      <AuthProvider>
        <Screens />
      </AuthProvider>
    </UIManagerProvider>,
  );

const enterEmail = (email: string) => {
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: email } });
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
};

/** The code screen sends its first code after a one-second debounce: run it now. */
const passDebounce = () =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(1_000);
  });

/**
 * The code has arrived on the screen: it counts down to the next one, which it
 * does in the same render that keeps the code's ID and target. Seeing only the
 * request go out isn't enough: Verify pressed before the answer lands has no
 * code to check, and the sign-in never comes.
 */
const codeArrived = () =>
  screen.findByRole('button', { name: /^Send a new code · in \d+ s$/ });

const enterCode = async () => {
  await passDebounce();
  await codeArrived();
  expect(lines()).toContain(`POST ${ACCOUNTS}/api/v2/email-codes`);
  const [first] = screen.getAllByRole('textbox') as HTMLInputElement[];
  fireEvent.paste(first, { clipboardData: { getData: () => '123456' } });
  fireEvent.click(screen.getByRole('button', { name: 'Verify' }));
};

/** The app was handed a token for the account's smart account. */
const signedInAs = async (sub: string) => {
  await waitFor(() =>
    expect(mocks.messages).toContainEqual([
      'post',
      expect.objectContaining({
        eventType: 'authResponse',
        token: mocks.tokenFor(`0x${sub}-sca`),
      }),
      'https://acme.example/callback',
    ]),
  );
};

const noticeSent = () =>
  waitFor(() => expect(lines()).toContain(`POST ${ACCOUNTS}/api/v2/me/sign-ins`));

/** Every request went to accounts v2 or Turnkey: nothing of v1. */
const expectOnlyV2 = () => {
  for (const line of lines()) {
    expect(line).toMatch(
      new RegExp(`^(GET|POST|DELETE) (${ACCOUNTS}/api/v2/|${TURNKEY}/public/v1/)`),
    );
  }
};

describe('an existing email', () => {
  it('code, then signed in, then getMe; the notice goes to /v2/me/sign-ins', async () => {
    renderLogin();
    enterEmail('jun@x.co');
    await enterCode();
    await signedInAs('sub-jun');
    await noticeSent();

    expect(lines()).toEqual([
      `POST ${ACCOUNTS}/api/v2/email-codes`,
      `POST ${ACCOUNTS}/api/v2/email-codes/verify`,
      `POST ${ACCOUNTS}/api/v2/login/email`,
      `GET ${ACCOUNTS}/api/v2/me`,
      `POST ${ACCOUNTS}/api/v2/me/sign-ins`,
    ]);
    const notice = requests[4];
    expect(notice.headers.get('authorization')).toBe(
      requests[3].headers.get('authorization'),
    );
    expect(JSON.parse(notice.body)).toEqual({
      deviceKey: localStorage.getItem('dimo_device_key'),
      language: 'en',
    });
    expect(notice.keepalive).toBe(true);
  });

  it('a code sign-in whose account isn’t deployed deploys it once before going on', async () => {
    accountsByEmail.get('jun@x.co')!.smartAccount = false;
    renderLogin();
    enterEmail('jun@x.co');
    await enterCode();
    await signedInAs('sub-jun');

    expect(lines().slice(0, 5)).toEqual([
      `POST ${ACCOUNTS}/api/v2/email-codes`,
      `POST ${ACCOUNTS}/api/v2/email-codes/verify`,
      `POST ${ACCOUNTS}/api/v2/login/email`,
      `GET ${ACCOUNTS}/api/v2/me`,
      `POST ${ACCOUNTS}/api/v2/me/deploy`,
    ]);
    expect(JSON.parse(requests[4].body)).toEqual({ chain: 'POLYGON' });
  });

  it('a failed notice never fails the sign-in', async () => {
    signInsAnswer = 500;
    renderLogin();
    enterEmail('jun@x.co');
    await enterCode();
    await signedInAs('sub-jun');
    await noticeSent();
    expect(screen.getByText('screen:SUCCESS')).toBeInTheDocument();
  });

  it('the passkey offer adds through addPasskeys (POST /v2/me/passkeys), with no removal', async () => {
    platformAuthenticator = true;
    // Turnkey's client takes only a real organization ID (a UUID).
    const KIM = '1b4e28ba-2fa1-41d2-883f-0016d3cca427';
    accountsByEmail.set('kim@x.co', {
      email: 'kim@x.co',
      sub: KIM,
      smartAccount: true,
      hasPasskey: false,
      credentialIds: [],
    });
    renderLogin();
    enterEmail('kim@x.co');
    await enterCode();

    const add = await screen.findByRole('button', { name: 'Add a passkey' });
    await waitFor(() => expect(add).not.toHaveAttribute('aria-disabled', 'true'));
    fireEvent.click(add);
    await screen.findByText('Passkey added.');

    const passkeys = requests.find(({ url }) => url.endsWith('/api/v2/me/passkeys'))!;
    const session = requests
      .find(({ url }) => url.endsWith('/api/v2/me'))!
      .headers.get('authorization');
    expect(passkeys.headers.get('authorization')).toBe(session);
    const body = JSON.parse(passkeys.body);
    expect(Object.keys(body)).toEqual(['signedCreateAuthenticatorsRequest']);
    expect(JSON.parse(body.signedCreateAuthenticatorsRequest.body)).toMatchObject({
      type: 'ACTIVITY_TYPE_CREATE_AUTHENTICATORS_V2',
      organizationId: KIM,
      parameters: { userId: `user-of-${KIM}` },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await signedInAs(KIM);
    expectOnlyV2();
  });
});

// LIWD for an app DID: the sign-in is the same, then the app gets a sign-in
// code (APP_SIGN_IN), never dex's token.
describe('an app DID', () => {
  beforeEach(() => {
    mocks.creds = {
      clientId: 'did:dimo:appappappappappappappapp',
      devLicenseAlias: 'Fleet Example',
      oemBrand: null,
      redirectUri: 'https://fleet.example/cb',
      utm: '',
      jkt: 'NzbLsXh8uDCcd-6MNwXF4W_7noWXFZAfHkxZsRGC9Xs',
    };
  });

  it('signs in with a code, then goes on to its sign-in code, never to dex', async () => {
    setEmailRequest('required');
    renderLogin();
    enterEmail('jun@x.co');
    await enterCode();

    expect(await screen.findByText('screen:APP_SIGN_IN')).toBeInTheDocument();
    expect(mocks.dex).toEqual([]);
    // Nothing went to the app yet: no token, no email step.
    expect(mocks.messages).toEqual([]);
    expectOnlyV2();
  });

  it('a v1 app on the same sign-in still trades the challenge with dex', async () => {
    mocks.creds = {
      ...mocks.creds,
      clientId: '0x2222222222222222222222222222222222222222',
      redirectUri: 'https://acme.example/callback',
    };
    renderLogin();
    enterEmail('jun@x.co');
    await enterCode();
    await signedInAs('sub-jun');

    expect(mocks.dex.map(([step]) => step)).toEqual(['challenge', 'submit']);
  });
});

describe('a code sign-in accounts couldn’t finish', () => {
  it('a 503 at /login/email says to try again; Verify sends only /login/email again, and signs in', async () => {
    loginFailures = [503];
    renderLogin();
    enterEmail('jun@x.co');
    await enterCode();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Couldn’t sign you in just now. Try again.');
    expect(alert).not.toHaveTextContent('That code didn’t work');
    screen
      .getAllByRole('textbox')
      .forEach((box) => expect(box).not.toHaveAttribute('aria-invalid'));

    fireEvent.click(screen.getByRole('button', { name: 'Verify' }));
    await signedInAs('sub-jun');
    expect(lines().slice(0, 5)).toEqual([
      `POST ${ACCOUNTS}/api/v2/email-codes`,
      `POST ${ACCOUNTS}/api/v2/email-codes/verify`,
      `POST ${ACCOUNTS}/api/v2/login/email`,
      `POST ${ACCOUNTS}/api/v2/login/email`,
      `GET ${ACCOUNTS}/api/v2/me`,
    ]);
    // The same proof, sent again as it was.
    expect(requests[3].body).toBe(requests[2].body);
  });

  it('a 503 reading the account after the code says to try again; Verify reads it again, and signs in', async () => {
    meFailures = [503];
    renderLogin();
    enterEmail('jun@x.co');
    await enterCode();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Couldn’t sign you in just now. Try again.');
    screen
      .getAllByRole('textbox')
      .forEach((box) => expect(box).not.toHaveAttribute('aria-invalid'));

    fireEvent.click(screen.getByRole('button', { name: 'Verify' }));
    await signedInAs('sub-jun');
    // The session the code opened is used again: no second code check or login.
    expect(lines().slice(0, 5)).toEqual([
      `POST ${ACCOUNTS}/api/v2/email-codes`,
      `POST ${ACCOUNTS}/api/v2/email-codes/verify`,
      `POST ${ACCOUNTS}/api/v2/login/email`,
      `GET ${ACCOUNTS}/api/v2/me`,
      `GET ${ACCOUNTS}/api/v2/me`,
    ]);
  });

  it('a final 409 reading the account after the code says to contact DIMO support, and marks nothing', async () => {
    meFailures = [409];
    renderLogin();
    enterEmail('jun@x.co');
    await enterCode();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(
      'We can’t sign you in or create an account with this email. Please contact DIMO support.',
    );
    expect(alert).not.toHaveTextContent('That code didn’t work');
    // Nothing to retry: no boxes and no Verify.
    expect(screen.queryAllByRole('textbox')).toHaveLength(0);
    expect(screen.queryByRole('button', { name: 'Verify' })).not.toBeInTheDocument();
    expect(mocks.messages).toEqual([]);
    expect(mocks.sentry).toContainEqual([
      'message',
      'Account needs support (GET /v2/me)',
      { level: 'error', extra: { status: 409 } },
    ]);
  });

  it('a 401 at /login/email still says the code didn’t work, and marks it', async () => {
    loginFailures = [401];
    renderLogin();
    enterEmail('jun@x.co');
    await enterCode();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('That code didn’t work');
    screen
      .getAllByRole('textbox')
      .forEach((box) => expect(box).toHaveAttribute('aria-invalid', 'true'));
  });
});

describe('a new email', () => {
  it('code, then no_account, then sign-up, then deploy, then signed in', async () => {
    renderLogin();
    enterEmail('new@x.co');
    await enterCode();
    const create = await screen.findByRole('button', { name: 'Create passkey' });
    fireEvent.click(create);
    await signedInAs('sub-new');
    await noticeSent();

    expect(lines()).toEqual([
      `POST ${ACCOUNTS}/api/v2/email-codes`,
      `POST ${ACCOUNTS}/api/v2/email-codes/verify`,
      `POST ${ACCOUNTS}/api/v2/login/email`,
      `POST ${ACCOUNTS}/api/v2/accounts`,
      `POST ${ACCOUNTS}/api/v2/me/deploy`,
      `POST ${ACCOUNTS}/api/v2/me/sign-ins`,
    ]);
    const login = JSON.parse(requests[2].body);
    const signUp = JSON.parse(requests[3].body);
    expect(signUp).toMatchObject({
      email: 'new@x.co',
      proof: { codeId: 'code-1', verificationToken: login.verificationToken },
      sessionPublicKey: login.sessionPublicKey,
      clientSignature: login.clientSignature,
      passkey: {
        challenge: 'new-challenge',
        attestation: { credentialId: 'bmV3LWNyZWQ' },
      },
      smartAccount: { chain: 'POLYGON' },
    });
    // The new account's session signs it in; a lapse asks for its new passkey.
    expect(mocks.opened).toEqual([['sub-new', 'sub-new']]);
    expectOnlyV2();
  });

  it('a sign-up deployed by accounts deploys nothing more', async () => {
    signUpAnswer = 'created';
    renderLogin();
    enterEmail('new@x.co');
    await enterCode();
    fireEvent.click(await screen.findByRole('button', { name: 'Create passkey' }));
    await signedInAs('sub-new');
    expect(lines()).not.toContain(`POST ${ACCOUNTS}/api/v2/me/deploy`);
  });

  it('an Apple relay address is told first that it makes a separate account', async () => {
    renderLogin();
    enterEmail('abc@privaterelay.appleid.com');
    await enterCode();
    fireEvent.click(await screen.findByRole('button', { name: 'Create a new account' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Create passkey' }));
    await signedInAs('sub-abc');
  });
});

describe('a sign-up that finds the account exists (409)', () => {
  /** The code screen's next code, once it has sent `count` codes in all. */
  const enterNextCode = async (count: number) => {
    await passDebounce();
    await waitFor(() =>
      expect(
        lines().filter((line) => line === `POST ${ACCOUNTS}/api/v2/email-codes`),
      ).toHaveLength(count),
    );
    await codeArrived();
    const [first] = screen.getAllByRole('textbox') as HTMLInputElement[];
    fireEvent.paste(first, { clipboardData: { getData: () => '123456' } });
    fireEvent.click(screen.getByRole('button', { name: 'Verify' }));
  };

  it('made elsewhere after the code was sent: the proof is forgotten, and the next code signs in', async () => {
    signUpAnswer = 'made-elsewhere';
    renderLogin();
    enterEmail('new@x.co');
    await enterCode();
    fireEvent.click(await screen.findByRole('button', { name: 'Create passkey' }));
    // Back on the code screen, which sends a new code.
    await enterNextCode(2);
    await signedInAs('sub-new');

    expect(lines().slice(0, 9)).toEqual([
      `POST ${ACCOUNTS}/api/v2/email-codes`,
      `POST ${ACCOUNTS}/api/v2/email-codes/verify`,
      // 404: no account yet.
      `POST ${ACCOUNTS}/api/v2/login/email`,
      // 409: another tab has just made it.
      `POST ${ACCOUNTS}/api/v2/accounts`,
      // 404: this code was sent before the account existed.
      `POST ${ACCOUNTS}/api/v2/login/email`,
      `POST ${ACCOUNTS}/api/v2/email-codes`,
      `POST ${ACCOUNTS}/api/v2/email-codes/verify`,
      `POST ${ACCOUNTS}/api/v2/login/email`,
      `GET ${ACCOUNTS}/api/v2/me`,
    ]);
    expect(JSON.parse(requests[7].body)).toMatchObject({ codeId: 'code-2' });
    expect(provenCode('code-1')).toBeNull();
    expectOnlyV2();
  });

  it('no code reaches the account: the second time, it says to contact support and stops', async () => {
    signUpAnswer = 'conflict';
    renderLogin();
    enterEmail('stuck@x.co');
    await enterCode();
    fireEvent.click(await screen.findByRole('button', { name: 'Create passkey' }));
    await enterNextCode(2);
    fireEvent.click(await screen.findByRole('button', { name: 'Create passkey' }));

    await screen.findByText(
      'We can’t sign you in or create an account with this email. Please contact DIMO support.',
    );
    expect(
      screen.queryByRole('button', { name: 'Create passkey' }),
    ).not.toBeInTheDocument();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(lines()).toEqual([
      `POST ${ACCOUNTS}/api/v2/email-codes`,
      `POST ${ACCOUNTS}/api/v2/email-codes/verify`,
      `POST ${ACCOUNTS}/api/v2/login/email`,
      `POST ${ACCOUNTS}/api/v2/accounts`,
      `POST ${ACCOUNTS}/api/v2/login/email`,
      `POST ${ACCOUNTS}/api/v2/email-codes`,
      `POST ${ACCOUNTS}/api/v2/email-codes/verify`,
      `POST ${ACCOUNTS}/api/v2/login/email`,
      `POST ${ACCOUNTS}/api/v2/accounts`,
      `POST ${ACCOUNTS}/api/v2/login/email`,
    ]);
    expect(provenCode('code-1')).toBeNull();
    expect(provenCode('code-2')).toBeNull();
    expect(mocks.sentry).toContainEqual([
      'message',
      'Sign-up failed',
      { level: 'error', extra: { error: 'SignUpNeedsSupportError' } },
    ]);
  });
});

describe('an email only support can sign in (a sub-org with no accounts record)', () => {
  const SUPPORT =
    'We can’t sign you in or create an account with this email. Please contact DIMO support.';
  const neededSupport = [
    'message',
    'Code sign-in needs support',
    { level: 'error', extra: { status: 409 } },
  ];

  it('its code says to contact support, offers no retry and no sign-up, and Sentry hears the status only', async () => {
    orphanEmails.add('orphan@x.co');
    renderLogin();
    enterEmail('orphan@x.co');
    await enterCode();

    await screen.findByText(SUPPORT);
    expect(screen.queryByRole('button', { name: 'Verify' })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Create passkey' }),
    ).not.toBeInTheDocument();
    expect(lines()).toEqual([
      `POST ${ACCOUNTS}/api/v2/email-codes`,
      `POST ${ACCOUNTS}/api/v2/email-codes/verify`,
      `POST ${ACCOUNTS}/api/v2/login/email`,
    ]);
    expect(mocks.sentry).toEqual([neededSupport]);
    expect(mocks.messages).toEqual([]);
  });

  it('met by a sign-up’s 409, it says to contact support and stops', async () => {
    renderLogin();
    enterEmail('new@x.co');
    await enterCode();
    await screen.findByRole('button', { name: 'Create passkey' });
    // The sub-org appears (with no accounts record) after the code was proven.
    orphanEmails.add('new@x.co');
    signUpAnswer = 'conflict';
    fireEvent.click(screen.getByRole('button', { name: 'Create passkey' }));

    await screen.findByText(SUPPORT);
    expect(
      screen.queryByRole('button', { name: 'Create passkey' }),
    ).not.toBeInTheDocument();
    expect(lines()).toEqual([
      `POST ${ACCOUNTS}/api/v2/email-codes`,
      `POST ${ACCOUNTS}/api/v2/email-codes/verify`,
      `POST ${ACCOUNTS}/api/v2/login/email`,
      `POST ${ACCOUNTS}/api/v2/accounts`,
      `POST ${ACCOUNTS}/api/v2/login/email`,
    ]);
    expect(provenCode('code-1')).toBeNull();
    expect(mocks.sentry).toContainEqual(neededSupport);
    expect(mocks.sentry).toContainEqual([
      'message',
      'Sign-up failed',
      { level: 'error', extra: { error: 'SignUpNeedsSupportError' } },
    ]);
  });
});

describe('the no-account path', () => {
  /** Everything that left the page or stays on it, as text. */
  const outbound = () =>
    JSON.stringify({
      console: consoleCalls.map((call) => call.map(String)),
      sentry: mocks.sentry.map((call) =>
        call.map((arg) =>
          arg instanceof Error
            ? `${arg.name} ${arg.message} ${arg.stack} ${JSON.stringify(arg)}`
            : arg,
        ),
      ),
      messages: mocks.messages,
      href: window.location.href,
      history: window.history.state,
      local: { ...localStorage },
      session: { ...sessionStorage },
      cookie: document.cookie,
      // Only accounts' sign-up and code login may carry the proof, and never the key.
      requests: requests
        .filter(({ url }) => !/\/api\/v2\/(accounts|login\/email)$/.test(url))
        .map(({ url, body, headers }) => [url, body, [...headers.entries()]]),
      keyAnywhere: requests.map(({ body }) => body),
    });

  const secretsOf = (codeId: string) => {
    const proof = provenCode(codeId);
    expect(proof).not.toBeNull();
    return [
      proof!.sessionKey.privateKey,
      proof!.verificationToken,
      proof!.clientSignature.signature,
    ];
  };

  const expectNoSecrets = (secrets: string[]) => {
    const text = outbound();
    const [privateKey, ...proofOnly] = secrets;
    expect(text).not.toContain(privateKey);
    const withoutProofCalls = text.replace(/"keyAnywhere":.*$/, '');
    proofOnly.forEach((secret) => expect(withoutProofCalls).not.toContain(secret));
  };

  it('carries no key or token out, through a successful sign-up', async () => {
    renderLogin();
    enterEmail('new@x.co');
    await enterCode();
    await screen.findByRole('button', { name: 'Create passkey' });
    const secrets = secretsOf('code-1');
    fireEvent.click(screen.getByRole('button', { name: 'Create passkey' }));
    await signedInAs('sub-new');
    await noticeSent();
    expectNoSecrets(secrets);
  });

  it('carries no key or token out when accounts refuses the sign-up, and reports it by name', async () => {
    signUpAnswer = 'unavailable';
    renderLogin();
    enterEmail('new@x.co');
    await enterCode();
    await screen.findByRole('button', { name: 'Create passkey' });
    const secrets = secretsOf('code-1');
    fireEvent.click(screen.getByRole('button', { name: 'Create passkey' }));
    await screen.findByText('Couldn’t create your account. Try again.');
    expect(mocks.sentry.length).toBeGreaterThan(0);
    expectNoSecrets(secrets);
    // Kept for the retry: accounts couldn't make the account.
    expect(provenCode('code-1')).not.toBeNull();
  });
});

describe('passkey sign-in', () => {
  it('on a fresh device: STAMP_LOGIN against the parent org, then getMe, then signed in, with no email', async () => {
    renderLogin();
    fireEvent.click(
      await screen.findByRole('button', { name: 'Sign in with a passkey' }),
    );
    await signedInAs('sub-jun');
    await noticeSent();

    expect(lines()).toEqual([
      `POST ${TURNKEY}/public/v1/submit/stamp_login`,
      `GET ${ACCOUNTS}/api/v2/me`,
      `POST ${ACCOUNTS}/api/v2/me/sign-ins`,
    ]);
    expect(JSON.parse(requests[0].body)).toMatchObject({
      type: 'ACTIVITY_TYPE_STAMP_LOGIN',
      organizationId: PARENT_ORG,
    });
    // Its key stays in memory: the stored session is the passkey marker.
    expect(JSON.parse(localStorage.getItem('turnkey_session_sub-jun')!)).toEqual({
      sessionType: 'passkey',
      expiresAt: expect.any(Number),
    });
    expect(mocks.opened).toEqual([['sub-jun', 'sub-jun']]);
  });

  it('a passkey no account has says so, and nothing signs in', async () => {
    browserPasskey = 'c29tZW9uZS1lbHNl';
    renderLogin();
    fireEvent.click(
      await screen.findByRole('button', { name: 'Sign in with a passkey' }),
    );
    await screen.findByText(
      'We couldn’t find an account for that passkey. Enter your email to sign in.',
    );
    expect(lines()).toEqual([`POST ${TURNKEY}/public/v1/submit/stamp_login`]);
    expect(mocks.messages).toEqual([]);
    expect(mocks.sentry).toEqual([]);
  });

  it('Turnkey refusing it for another reason (a 400) says the passkey couldn’t be used, and Sentry hears the status only', async () => {
    stampLoginRefusal = 400;
    renderLogin();
    fireEvent.click(
      await screen.findByRole('button', { name: 'Sign in with a passkey' }),
    );
    await screen.findByText('Couldn’t use your passkey. Try again or enter your email.');
    expect(lines()).toEqual([`POST ${TURNKEY}/public/v1/submit/stamp_login`]);
    expect(mocks.sentry).toEqual([
      [
        'message',
        'Turnkey refused a passkey sign-in',
        { level: 'error', extra: { status: 400 } },
      ],
    ]);
    expect(mocks.messages).toEqual([]);
  });

  it('“Continue as” a remembered passkey account goes through it too, and checks the account', async () => {
    localStorage.setItem(
      'dimo_accounts',
      JSON.stringify([
        {
          email: 'jun@x.co',
          subOrganizationId: 'sub-jun',
          hasPasskey: true,
          lastUsedAt: 1,
        },
      ]),
    );
    renderLogin();
    await act(async () => {
      vi.advanceTimersByTime(600);
    });
    fireEvent.click(screen.getByRole('button', { name: 'Continue as jun@x.co' }));
    await signedInAs('sub-jun');
    expect(lines().slice(0, 2)).toEqual([
      `POST ${TURNKEY}/public/v1/submit/stamp_login`,
      `GET ${ACCOUNTS}/api/v2/me`,
    ]);
  });

  it('“Continue as” with another account’s passkey refuses it', async () => {
    accountsByEmail.set('bob@x.co', {
      email: 'bob@x.co',
      sub: 'sub-bob',
      smartAccount: true,
      hasPasskey: true,
      credentialIds: ['Ym9iLWNyZWQ'],
    });
    browserPasskey = 'Ym9iLWNyZWQ';
    localStorage.setItem(
      'dimo_accounts',
      JSON.stringify([
        {
          email: 'jun@x.co',
          subOrganizationId: 'sub-jun',
          hasPasskey: true,
          lastUsedAt: 1,
        },
      ]),
    );
    renderLogin();
    await act(async () => {
      vi.advanceTimersByTime(600);
    });
    fireEvent.click(screen.getByRole('button', { name: 'Continue as jun@x.co' }));
    await screen.findByText(/That passkey is for another account/);
    expect(mocks.messages).toEqual([]);
  });
});

describe('Google and Apple', () => {
  const idToken = (email: string) =>
    `${b64url({ alg: 'none' })}.${b64url({ email, email_verified: true })}.sig`;

  it('only give the email: on to its code, with no lookup and no /v2/login/provider', async () => {
    renderLogin();
    await act(async () => {
      await mocks.oauthSuccess!(idToken('jun@x.co'));
    });
    await enterCode();
    await signedInAs('sub-jun');
    expect(lines().slice(0, 3)).toEqual([
      `POST ${ACCOUNTS}/api/v2/email-codes`,
      `POST ${ACCOUNTS}/api/v2/email-codes/verify`,
      `POST ${ACCOUNTS}/api/v2/login/email`,
    ]);
    expect(lines().join('\n')).not.toContain('/login/provider');
  });

  it('a new email from Google signs up after its code, without looping back', async () => {
    renderLogin();
    await act(async () => {
      await mocks.oauthSuccess!(idToken('new@x.co'));
    });
    await enterCode();
    fireEvent.click(await screen.findByRole('button', { name: 'Create passkey' }));
    await signedInAs('sub-new');
    expect(lines().filter((line) => line.endsWith('/v2/email-codes'))).toHaveLength(1);
  });
});
