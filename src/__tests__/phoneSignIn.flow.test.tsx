/* eslint-disable import/first -- vi.mock calls must precede the imports they mock */
/**
 * Signing in with a phone number end to end, and adding it to the account the
 * person's email finds or makes. The real App, screens, UIManager,
 * AuthProvider, phone calls and transactions SDK (0.11.0) run against a fake
 * accounts v2, Turnkey and app backend that this file answers and records line
 * by line. Faked: Turnkey's enclave sealing (the code is "sealed" by naming the
 * key it's for), the wallet signer and DIMO's challenge server.
 */
import React from 'react';
import {
  act,
  cleanup,
  configure,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
  within,
} from '@testing-library/react';

const mocks = vi.hoisted(() => {
  const TOKEN_EXP = Math.floor(Date.now() / 1000) + 7200;
  const b64 = (value: object) => btoa(JSON.stringify(value));
  return {
    signer: {
      subOrganizationId: undefined as string | undefined,
      apiSessionClient: { expires: 0 },
      config: { turnkeyApiBaseUrl: 'https://turnkey.test' },
      resetClient: () => {},
      hasActiveSession: (): boolean => false,
    },
    tokenFor: (address: string) =>
      `${b64({ alg: 'none' })}.${b64({ sub: address, exp: TOKEN_EXP })}.sig`,
    /** What accounts allows for phone numbers: GET /phone-codes, asked once per page load. */
    status: { signIn: 'on', offers: false, country: 'US' },
    sentry: [] as unknown[][],
    /** What the app is told. */
    messages: [] as unknown[][],
    /** Passkey prompts opened; each waits for approve(). `ended`: by the page. */
    prompts: [] as { approve: () => void; ended: boolean }[],
    /** While set, DIMO's challenge server is slow: it waits before it answers this. */
    challenging: {} as { generate?: Promise<void>; submit?: Promise<void> },
    /** What it was asked. */
    challenges: [] as string[],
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
vi.mock('../services/v2/phoneStatus', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/v2/phoneStatus')>()),
  phoneStatus: async () => mocks.status,
}));
vi.mock('../services/authService', () => ({
  generateChallenge: async ({ address }: { address: string }) => {
    mocks.challenges.push('generate');
    await mocks.challenging.generate;
    return {
      success: true,
      data: { challenge: `challenge-for:${address}`, state: address },
    };
  },
  submitWeb3Challenge: async ({ state }: { state: string }) => {
    mocks.challenges.push('submit');
    await mocks.challenging.submit;
    return { success: true, data: { access_token: mocks.tokenFor(state) } };
  },
  submitCodeExchange: vi.fn(),
}));
vi.mock('@turnkey/crypto', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@turnkey/crypto')>()),
  encryptOtpCodeToBundle: async (_code: string, target: string, publicKey: string) =>
    `sealed-to:${target}:for:${publicKey}`,
}));
vi.mock('@turnkey/http', async (importOriginal) =>
  (await import('../services/v2/__tests__/codeFixtures')).turnkeyOverFetch(
    await importOriginal(),
  ),
);
// The wallet stack: the signer is a stand-in; the keys, and where the session
// is kept, are real.
vi.mock('../services/turnkeyService', async () => {
  const { ApiKeyStamper, SignatureFormat } = await import('@turnkey/api-key-stamper');
  const { clearSessionStamper, setSessionStamper } =
    await import('../services/sessionStamper');
  const { signer } = mocks;
  signer.resetClient = clearSessionStamper;
  type Key = { privateKey: string; publicKey: string };
  const overKey = (key: Key) =>
    new ApiKeyStamper({ apiPublicKey: key.publicKey, apiPrivateKey: key.privateKey });
  return {
    getKernelSigner: () => signer,
    getSmartContractAddress: () => `0x${signer.subOrganizationId}-sca`,
    getWalletAddress: () => `0x${signer.subOrganizationId}-eoa`,
    openApiKeySession: async (
      sub: string,
      stamper: InstanceType<typeof ApiKeyStamper>,
      passkeySub: string | null,
      jwt: string | null,
    ) => {
      signer.subOrganizationId = sub;
      const expires = Date.now() + 11 * 60_000;
      signer.apiSessionClient = { expires };
      setSessionStamper(stamper, expires, passkeySub, jwt);
    },
    signChallenge: async (challenge: string) => `${challenge}|signed`,
    getKeyPairStamper: overKey,
    getSessionKeyStamper: overKey,
    sealOtpCode: async (_code: string, target: string, publicKey: string) =>
      `sealed-to:${target}:for:${publicKey}`,
    signRaw: (key: Key, message: string) =>
      overKey(key).sign(message, SignatureFormat.Raw),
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

// The offered passkey is ready to add; nobody adds it here.
vi.mock('../services/passkeyEnrollment', () => ({
  prepareEnrollment: async () => ({}),
  enrollPasskey: vi.fn(),
}));

// The passkey's prompt, which waits for the person; what follows it is real.
vi.mock('../services/signInSteps', async (importOriginal) => {
  const { generateP256KeyPair } = await import('@turnkey/crypto');
  return {
    ...(await importOriginal<typeof import('../services/signInSteps')>()),
    conditionalMediationAvailable: async () => false,
    startPasskeySession: ({ signal }: { signal?: AbortSignal } = {}) => {
      const key = generateP256KeyPair();
      let approve!: () => void;
      let refuse!: (reason: DOMException) => void;
      const picked = new Promise<void>((resolve, reject) => {
        approve = resolve;
        refuse = reject;
      });
      const prompt = { approve, ended: false };
      // As a browser does.
      signal?.addEventListener('abort', () => {
        prompt.ended = true;
        refuse(new DOMException('The prompt was ended', 'AbortError'));
      });
      mocks.prompts.push(prompt);
      const session = picked.then(() => ({ key, session: 'passkey-jwt' }));
      session.catch(() => {});
      return { picked, session };
    },
  };
});

import App from '../App';
import { AuthProvider, useAuthContext } from '../context/AuthContext';
import { UIManagerProvider, useUIManager } from '../context/UIManagerContext';
import { UiStates } from '../enums';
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
import { clearSessionStamper, getSessionJwt } from '../services/sessionStamper';
import { resetReportOnce } from '../utils/reportOnce';

// As accountsV2Flows: whole sign-ins, on a machine that may be busy.
vi.setConfig({ testTimeout: 30_000 });
beforeAll(() => configure({ asyncUtilTimeout: 10_000 }));
afterAll(() => configure({ asyncUtilTimeout: 1_000 }));

/** The number held, as any screen sees it. */
const phoneProof = () => renderHook(() => usePhoneProof()).result.current;
const API = 'https://accounts.dev.dimo.org/api/v2';
const WHOAMI = 'POST https://turnkey.test/public/v1/query/whoami';
const CONSENT = 'https://api.dev.dimo.co/sms-consent';
const CODE = '481234';
/** The account with the number, one without, and one still to be made. */
const JUN = { email: 'jun@x.co', sub: 'sub-jun', phone: '+12125550123' };
const KIM = { email: 'kim@x.co', sub: 'sub-kim' };
const NEW = { email: 'new@x.co', sub: 'sub-new' };
/** On no account, as it's typed. */
const UNKNOWN = '212 555 0199';

type Body = Record<string, any>;
type Answer = (body: Body, sub: string) => Response;
let requests: { line: string; body: Body; session: string | null }[];
/** The number each account has, by sub-organization. */
let phones: Record<string, string>;
/** What PUT /me/phone answers first, in turn, before it adds the number. */
let phoneRefusals: [status: number, code: string, more?: object][];
/** What the app backend says of texts; a status alone is a refusal. */
let consent: { state: string; canAsk: boolean } | number;
/** Statuses /login/phone and /me/deploy answer first, before they work. */
let loginFailures: number[];
let deployFailures: number[];
let deployed: boolean;
let hasPasskey: boolean;
/** While set, texts are slow: POST /phone-codes waits for it. */
let texting: Promise<void> | undefined;
/** While set, reading the passkey's account is slow: its GET /me waits for it. */
let reading: Promise<void> | undefined;

const passkeys = () => ({ hasPasskey, credentialIds: hasPasskey ? ['cred-1'] : [] });
const me = (sub: string) =>
  meAnswer({
    email: [JUN, KIM, NEW].find((person) => person.sub === sub)!.email,
    subOrganizationId: sub,
    smartAccount: deployed ? { address: ADDRESS(2), chain: 'POLYGON' } : null,
    ...passkeys(),
    hasPhone: sub in phones,
    phone: phones[sub]
      ? { number: phones[sub], verifiedAt: '2026-12-24T12:00:00Z' }
      : null,
  });
const refuse = (status: number, code: string, more: object = {}) =>
  json(status, { error: { code, message: 'no', ...more } });
/** Whose session a request carries: a passkey here is always Jun's. */
const subOf = (session: string | null) => {
  const [, claims] = (session ?? '').split('.');
  return claims
    ? JSON.parse(Buffer.from(claims, 'base64url').toString()).organization_id
    : JUN.sub;
};

const answers: Record<string, Answer> = {
  'DELETE /me/phone': (_, sub) => {
    delete phones[sub];
    return json(200, me(sub));
  },
  'POST /phone-codes': () => json(202, { codeId: 'code-1', encryptionTarget: 'target' }),
  'POST /email-codes': () => json(202, { codeId: 'email-1', encryptionTarget: 'target' }),
  // A passkey's sign-in tells accounts itself; a texted code's never does.
  'POST /me/sign-ins': () => json(202, {}),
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
  'POST /email-codes/verify': ({ encryptedOtpBundle }) =>
    json(200, { verificationToken: tokenFor(sealedFor(encryptedOtpBundle)) }),
  'POST /login/email': ({ email, sessionPublicKey }) =>
    email === KIM.email
      ? json(200, {
          subOrganizationId: KIM.sub,
          walletAddress: ADDRESS(1),
          did: null,
          session: sessionJwt(KIM.sub, sessionPublicKey),
          emailVerified: true,
          otherCredentials: false,
          ...passkeys(),
        })
      : refuse(404, 'not_found'),
  'POST /accounts': ({ sessionPublicKey }) =>
    json(201, {
      account: me(NEW.sub),
      session: sessionJwt(NEW.sub, sessionPublicKey),
    }),
  'GET /me': (_, sub) => json(200, me(sub)),
  'PUT /me/phone': ({ signedPhoneUpdate }, sub) => {
    const refusal = phoneRefusals.shift();
    if (refusal) return refuse(...refusal);
    phones[sub] = JSON.parse(signedPhoneUpdate.body).parameters.userPhoneNumber;
    return json(200, me(sub));
  },
  [WHOAMI]: ({ organizationId }) =>
    json(200, { organizationId, userId: `user-of-${organizationId}` }),
  [`GET ${CONSENT}`]: () =>
    typeof consent === 'number' ? json(consent, {}) : json(200, consent),
  [`PUT ${CONSENT}`]: ({ on }) =>
    typeof consent === 'number'
      ? json(consent, {})
      : json(200, { ...consent, state: on ? 'on' : 'off' }),
  'POST /me/deploy': (_, sub) => {
    const failure = deployFailures.shift();
    if (failure) return refuse(failure, 'unavailable');
    deployed = true;
    return json(200, me(sub));
  },
};
/** Each request of a kind, with what it carried. */
const calls = (line: string) => requests.filter((request) => request.line === line);

const consoleCalls: unknown[][] = [];
beforeEach(() => {
  document.cookie = `${COOKIE}=; Max-Age=0`;
  localStorage.clear();
  sessionStorage.clear();
  phoneProof().drop();
  clearSessionStamper();
  resetReportOnce();
  phones = { [JUN.sub]: JUN.phone };
  phoneRefusals = [];
  consent = { state: 'off', canAsk: true };
  mocks.status = { signIn: 'on', offers: false, country: 'US' };
  mocks.sentry = [];
  mocks.messages = [];
  mocks.prompts = [];
  mocks.challenging = {};
  mocks.challenges = [];
  consoleCalls.length = 0;
  requests = [];
  loginFailures = [];
  deployFailures = [];
  deployed = true;
  hasPasskey = true;
  texting = undefined;
  reading = undefined;
  // Passkey sign-in is set up.
  vi.stubEnv('REACT_APP_TURNKEY_PARENT_ORG_ID', 'parent-org');
  setEmailRequest('none');
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
      const line = `${init.method ?? 'GET'} ${String(input).replace(API, '')}`;
      const body = JSON.parse(String(init.body ?? '{}'));
      const session = new Headers(init.headers).get('authorization');
      requests.push({ line, body, session });
      if (line === 'POST /phone-codes') await texting;
      if (line === 'GET /me' && session === 'Bearer passkey-jwt') await reading;
      return (
        answers[line]?.(body, subOf(session)) ??
        json(599, { error: `unexpected ${line}` })
      );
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
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const lines = () => requests.map(({ line }) => line);
const button = (name: string) => screen.findByRole('button', { name });

const typeNumber = async (number: string) => {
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
};
const enterNumber = async (number: string) => {
  await typeNumber(number);
  fireEvent.click(await button('Text me a code'));
  await screen.findByRole('heading', { name: 'Enter the code we texted you' });
};
const enterCode = async () => {
  const [first] = screen.getAllByRole('textbox');
  fireEvent.paste(first, { clipboardData: { getData: () => CODE } });
  fireEvent.click(await button('Verify'));
};

/** Goes on with a number no account has, to the email's form. */
const proveNumber = async () => {
  await enterNumber(UNKNOWN);
  await enterCode();
  await screen.findByRole('heading', { name: 'What’s your email?' });
};
const COOKIE = 'auth_token_0x2222222222222222222222222222222222222222';
/** As a screen that signs does: it asks for a code once the session has ended. */
const Renew = () => {
  const { user, validateSession } = useAuthContext();
  return user.email ? (
    <button onClick={() => void validateSession()}>sign something</button>
  ) : null;
};
/** Types the email and its code. */
const enterEmail = async (email: string) => {
  fireEvent.change(await screen.findByLabelText('Email'), { target: { value: email } });
  fireEvent.click(await button('Continue'));
  await screen.findByRole('heading', { name: 'Enter the code we emailed you' });
  await waitFor(() => expect(lines().at(-1)).toBe('POST /email-codes'));
  await enterCode();
};
const added = () => screen.findByRole('heading', { name: 'Phone number added' });

/** The app was handed the account's token, and nothing else. */
const signedIn = (sub = JUN.sub) =>
  waitFor(() =>
    expect(mocks.messages).toContainEqual([
      'post',
      {
        eventType: 'authResponse',
        token: mocks.tokenFor(`0x${sub}-sca`),
        walletAddress: `0x${sub}-sca`,
        email: undefined,
        authType: 'embed',
      },
      'https://acme.example/callback',
    ]),
  );

/** The app was told of a sign-in this many times. */
const signIns = () =>
  mocks.messages.filter(
    ([, message]) => (message as { eventType?: string }).eventType === 'authResponse',
  ).length;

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
      'We sent a 6-digit code to (212) 555\u20110123. It expires in 5 minutes.',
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
  await proveNumber();
  expect(phoneProof().held()).toMatchObject({
    phone: '+12125550199',
    codeId: 'code-1',
    sessionKey: { privateKey: expect.any(String) },
  });
  expect(mocks.messages).toEqual([]);
  // In memory only.
  const { verificationToken, sessionKey } = phoneProof().held()!;
  expect(keptOrTold()).not.toContain(verificationToken);
  expect(keptOrTold()).not.toContain(sessionKey.privateKey);
  expectNoNumberOrCode();

  // Back leads to the number, not to a code already used.
  fireEvent.click(await button('Back'));
  expect(await screen.findByLabelText('Phone number')).toHaveValue('212 555 0199');
});

describe('a passkey and a text never sign in at once', () => {
  const codeScreen = () =>
    screen.queryByRole('heading', { name: 'Enter the code we texted you' });

  it('while a text is on its way, the passkey waits', async () => {
    let sent = () => {};
    texting = new Promise((resolve) => {
      sent = resolve;
    });
    await typeNumber('212 555 0199');
    fireEvent.click(await button('Text me a code'));
    const passkey = await button('Sign in with a passkey');
    expect(passkey).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(passkey);
    expect(mocks.prompts).toEqual([]);
    sent();
    await waitFor(() => expect(codeScreen()).toBeInTheDocument());
  });

  it('while the passkey’s prompt is open, no text is sent, and the passkey signs in alone', async () => {
    await typeNumber('212 555 0199');
    fireEvent.click(await button('Sign in with a passkey'));
    await waitFor(() => expect(mocks.prompts).toHaveLength(1));

    const send = await button('Text me a code');
    expect(send).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(send);
    fireEvent.keyDown(screen.getByLabelText('Phone number'), { key: 'Enter' });
    expect(lines()).toEqual([]);
    expect(requests.filter(({ line }) => line === 'POST /phone-codes')).toEqual([]);

    mocks.prompts[0].approve();
    await signedIn();
    expect(codeScreen()).toBeNull();
    expect(phoneProof().held()).toBeNull();
  });
});

describe('a passkey never outlives the form it was asked on', () => {
  const gate = () => {
    let open = () => {};
    const promise = new Promise<void>((resolve) => {
      open = resolve;
    });
    return { promise, open };
  };
  /** Everything already under way has settled. */
  const settled = () => act(() => new Promise((resolve) => setTimeout(resolve, 100)));
  const openPrompt = async (name = 'Sign in with a passkey') => {
    fireEvent.click(await button(name));
    await waitFor(() => expect(mocks.prompts).toHaveLength(1));
    return mocks.prompts[0];
  };
  /** Text, code, signed in, from the number's form. */
  const signInByText = async () => {
    fireEvent.change(await screen.findByLabelText('Phone number'), {
      target: { value: '2125550123' },
    });
    const send = await button('Text me a code');
    expect(send).not.toHaveAttribute('aria-disabled');
    fireEvent.click(send);
    await screen.findByRole('heading', { name: 'Enter the code we texted you' });
    await enterCode();
    await signedIn();
  };
  /** Nothing of the abandoned passkey shows or is reported. */
  const expectNoTrace = () => {
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByText(/passkey couldn|use your passkey/)).toBeNull();
    expect(mocks.sentry).toEqual([]);
  };
  const typeEmail = async () => {
    fireEvent.change(await screen.findByLabelText('Email'), {
      target: { value: 'kim@x.co' },
    });
    fireEvent.click(await button('Continue'));
    await screen.findByRole('heading', { name: 'Enter the code we emailed you' });
  };
  const open = () =>
    render(
      <UIManagerProvider>
        <AuthProvider>
          <App />
        </AuthProvider>
      </UIManagerProvider>,
    );

  it('asked on the email form, then an email typed: the prompt ends, and a text after it signs in alone', async () => {
    open();
    const prompt = await openPrompt();
    await typeEmail();
    expect(prompt.ended).toBe(true);
    expectNoTrace();
    fireEvent.click(await button('Use another account'));
    fireEvent.click(await button('Use phone number'));
    await signInByText();
    prompt.approve();
    await settled();
    expect(signIns()).toBe(1);
  });

  it('approved just as the person leaves, it signs nobody in', async () => {
    open();
    await typeEmail();
    const prompt = await openPrompt('Use a passkey instead');
    const leave = await button('Use another account');
    prompt.approve();
    fireEvent.click(leave);
    await screen.findByLabelText('Email');
    await settled();
    // Nor does its loader cover the form the person is on now.
    expect(screen.getByLabelText('Email')).toBeInTheDocument();
    expect(lines()).not.toContain('GET /me');
    expect(signIns()).toBe(0);
    expectNoTrace();
  });

  it('asked on the code screen, then “Use another account”: the prompt ends', async () => {
    open();
    await typeEmail();
    const prompt = await openPrompt('Use a passkey instead');
    fireEvent.click(await button('Use another account'));
    fireEvent.click(await button('Use phone number'));
    expect(prompt.ended).toBe(true);
    expectNoTrace();
    await signInByText();
    prompt.approve();
    await settled();
    expect(signIns()).toBe(1);
  });

  it('approved on the code screen, and left while its account is read: only the text signs in', async () => {
    const me = gate();
    reading = me.promise;
    open();
    await typeEmail();
    const prompt = await openPrompt('Use a passkey instead');
    prompt.approve();
    await waitFor(() => expect(lines()).toContain('GET /me'));
    fireEvent.click(await button('Use another account'));
    fireEvent.click(await button('Use phone number'));
    await signInByText();
    me.open();
    await settled();
    expect(signIns()).toBe(1);
    expectNoTrace();
  });

  it('“Back to accounts” ends it too, though the screen stays', async () => {
    localStorage.setItem(
      'dimo_accounts',
      JSON.stringify([
        { email: 'kim@x.co', subOrganizationId: 'sub-kim', lastUsedAt: 1 },
      ]),
    );
    open();
    fireEvent.click(await button('Use another account'));
    const prompt = await openPrompt();
    fireEvent.click(await button('Back to accounts'));
    await screen.findByRole('heading', { name: 'Choose an account' });
    expect(prompt.ended).toBe(true);
    prompt.approve();
    await settled();
    expect(signIns()).toBe(0);
    expectNoTrace();
    // The form can ask again.
    fireEvent.click(await button('Use another account'));
    fireEvent.click(await button('Sign in with a passkey'));
    await waitFor(() => expect(mocks.prompts).toHaveLength(2));
  });

  it('its own loader, which hides the form, doesn’t end it', async () => {
    const me = gate();
    reading = me.promise;
    open();
    const prompt = await openPrompt();
    prompt.approve();
    await waitFor(() => expect(lines()).toContain('GET /me'));
    expect(screen.queryByLabelText('Email')).toBeNull();
    expect(prompt.ended).toBe(false);
    me.open();
    await signedIn();
    expect(signIns()).toBe(1);
  });
});

describe('a number proven and then left is never held for the next sign-in', () => {
  const REMEMBERED = KIM.email;
  /**
   * The sign-in screen again, by Back from the email's form, where the number
   * was held; with accounts remembered, past the chooser.
   */
  const proven = async ({ remembered = false } = {}) => {
    if (remembered) {
      localStorage.setItem(
        'dimo_accounts',
        JSON.stringify([
          { email: REMEMBERED, subOrganizationId: 'sub-kim', lastUsedAt: 1 },
        ]),
      );
    }
    const typed = typeNumber(UNKNOWN);
    if (remembered) fireEvent.click(await button('Use another account'));
    await typed;
    fireEvent.click(await button('Text me a code'));
    await screen.findByRole('heading', { name: 'Enter the code we texted you' });
    await enterCode();
    await screen.findByRole('heading', { name: 'What’s your email?' });
    expect(phoneProof().held()).toMatchObject({ phone: '+12125550199' });
    fireEvent.click(await button('Back'));
    await screen.findByLabelText('Phone number');
  };
  /** Kim signs in with an emailed code; no number of anybody's is added. */
  const kimSignsIn = async () => {
    fireEvent.click(await button('Use email'));
    await enterEmail(KIM.email);
    // This device has none of Kim's passkeys, so one is offered, as ever.
    await screen.findByRole('heading', { name: 'Sign in faster next time' });
    fireEvent.click(await button('Not now'));
    await signedIn(KIM.sub);
    expect(calls('PUT /me/phone')).toEqual([]);
  };
  const forgotten = () => waitFor(() => expect(phoneProof().held()).toBeNull());

  it('a passkey', async () => {
    await proven();
    fireEvent.click(await button('Sign in with a passkey'));
    await waitFor(() => expect(mocks.prompts).toHaveLength(1));
    mocks.prompts[0].approve();
    await signedIn();
    await forgotten();
    expect(calls('PUT /me/phone')).toEqual([]);
  });

  it('another email, from the start', async () => {
    await proven();
    await kimSignsIn();
  });

  it.each(['Continue with Google', 'Continue with Apple'])('%s', async (name) => {
    await proven();
    fireEvent.click(await button(name));
    expect(phoneProof().held()).toBeNull();
  });

  it('Cancel', async () => {
    await proven();
    fireEvent.click(await button('Cancel'));
    expect(phoneProof().held()).toBeNull();
  });

  it('Back to the start, which keeps the number typed, to correct it', async () => {
    await proven();
    expect(await screen.findByLabelText('Phone number')).toHaveValue(UNKNOWN);
    await forgotten();
  });

  it('a remembered account', async () => {
    await proven({ remembered: true });
    fireEvent.click(await button('Back to accounts'));
    // The chooser takes no click in its first half second.
    await new Promise((resolve) => setTimeout(resolve, 600));
    fireEvent.click(await button(`Continue as ${REMEMBERED}`));
    await forgotten();
  });

  it('“Back to accounts”', async () => {
    await proven({ remembered: true });
    fireEvent.click(await button('Back to accounts'));
    await screen.findByRole('heading', { name: 'Choose an account' });
    await forgotten();
  });
});

describe('a number on no account, then the email', () => {
  it('existing: number, code, email, code, “Number added”, signed in', async () => {
    await proveNumber();
    await enterEmail(KIM.email);
    await added();
    expect(
      screen.getByText('You can now sign in with (212) 555\u20110199.'),
    ).toBeInTheDocument();
    // Signed in already; the app hears once the person goes on.
    expect(localStorage.getItem(`turnkey_session_${KIM.sub}`)).not.toBeNull();
    expect(mocks.messages).toEqual([]);

    const [put] = calls('PUT /me/phone');
    expect(put.session).toBe(`Bearer ${getSessionJwt()}`);
    expect(subOf(put.session)).toBe(KIM.sub);
    expect(put.body).toMatchObject({ codeId: 'code-1' });
    expect(put.body).not.toHaveProperty('replace');
    expect(put.body).not.toHaveProperty('move');

    fireEvent.click(await button('Continue'));
    await signedIn(KIM.sub);
    expect(signIns()).toBe(1);
    expect(phoneProof().held()).toBeNull();
    expect(calls('PUT /me/phone')).toHaveLength(1);
    expect(mocks.sentry).toEqual([]);
    expectNoNumberOrCode();
  });

  it('the email code is sealed with the key of the phone proof', async () => {
    await proveNumber();
    const { publicKey } = phoneProof().held()!.sessionKey;
    await enterEmail(KIM.email);
    await added();
    const [{ body }] = calls('POST /email-codes/verify');
    expect(sealedFor(body.encryptedOtpBundle)).toBe(publicKey);
    expect(calls('POST /login/email')[0].body.sessionPublicKey).toBe(publicKey);
  });

  it('fresh: number, code, email, code, passkey, account created, “Number added”, signed in', async () => {
    await proveNumber();
    await enterEmail(NEW.email);
    fireEvent.click(await button('Create passkey'));
    await added();
    // A sign-up's session token used to be dropped.
    const [put] = calls('PUT /me/phone');
    expect(subOf(put.session)).toBe(NEW.sub);
    expect(phones[NEW.sub]).toBe('+12125550199');
    fireEvent.click(await button('Continue'));
    await signedIn(NEW.sub);
    expect(signIns()).toBe(1);
    expectNoNumberOrCode();
  });

  it('a sign-up whose code accounts no longer takes asks for a new one, and Back leads to the email', async () => {
    const create = answers['POST /accounts'];
    answers['POST /accounts'] = () => refuse(401, 'unauthenticated');
    await proveNumber();
    await enterEmail(NEW.email);
    fireEvent.click(await button('Create passkey'));
    await screen.findByRole('heading', { name: 'Enter the code we emailed you' });
    answers['POST /accounts'] = create;
    fireEvent.click(await button('Back'));
    expect(await screen.findByLabelText('Email')).toHaveValue(NEW.email);
    // Still the same person's number.
    await enterEmail(NEW.email);
    fireEvent.click(await button('Create passkey'));
    await added();
  });

  it('“Use another email” on the email’s code goes back to the email and keeps the number', async () => {
    await proveNumber();
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: NEW.email } });
    fireEvent.click(await button('Continue'));
    await screen.findByRole('heading', { name: 'Enter the code we emailed you' });
    fireEvent.click(await button('Use another email'));
    await screen.findByRole('heading', { name: 'What’s your email?' });
    expect(
      screen.getByText(/\(212\) 555\u20110199 isn’t on a DIMO account/),
    ).toBeInTheDocument();
    await enterEmail(KIM.email);
    await added();
    expect(phones[KIM.sub]).toBe('+12125550199');
  });

  it('an email’s code that never gets an answer can be left, and its late answer signs nobody in', async () => {
    let answer = (_: Response) => {};
    const login = answers['POST /login/email'];
    let slow: Response | undefined;
    answers['POST /login/email'] = (body, sub) => {
      answers['POST /login/email'] = login;
      slow = login(body, sub);
      return new Promise<Response>((resolve) => (answer = resolve)) as never;
    };
    await proveNumber();
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      await enterEmail(KIM.email);
      await waitFor(() => expect(slow).toBeDefined());
      expect(screen.queryByRole('button', { name: 'Back' })).toBeNull();
      await act(async () => void (await vi.advanceTimersByTimeAsync(15_000)));
      fireEvent.click(await button('Back'));
      await screen.findByRole('heading', { name: 'What’s your email?' });
      await act(async () => answer(slow!));
    } finally {
      vi.useRealTimers();
    }
    await enterEmail(KIM.email);
    await added();
    fireEvent.click(await button('Continue'));
    await signedIn(KIM.sub);
    expect(signIns()).toBe(1);
    expect(calls('PUT /me/phone')).toHaveLength(1);
  });

  it('the email step always asks for the email code, even for a remembered passkey account', async () => {
    localStorage.setItem(
      'dimo_accounts',
      JSON.stringify([
        {
          email: KIM.email,
          subOrganizationId: KIM.sub,
          hasPasskey: true,
          credentialIds: ['cred-1'],
          lastUsedAt: 1,
        },
      ]),
    );
    const typed = typeNumber(UNKNOWN);
    fireEvent.click(await button('Use another account'));
    await typed;
    fireEvent.click(await button('Text me a code'));
    await screen.findByRole('heading', { name: 'Enter the code we texted you' });
    await enterCode();
    await screen.findByRole('heading', { name: 'What’s your email?' });
    expect(screen.queryByRole('button', { name: /passkey/ })).toBeNull();
    await enterEmail(KIM.email);
    expect(screen.queryByRole('button', { name: /passkey/ })).toBeNull();
    await added();
    expect(mocks.prompts).toEqual([]);
  });

  it('shows one screen between sign-in and the app: no passkey offer after “Number added”', async () => {
    hasPasskey = false;
    await proveNumber();
    await enterEmail(KIM.email);
    await added();
    fireEvent.click(await button('Continue'));
    await signedIn(KIM.sub);
    expect(
      screen.queryByRole('heading', { name: 'Sign in faster next time' }),
    ).toBeNull();
  });

  it('other: asks to replace 42; “Keep” signs in and sends no replace', async () => {
    phoneRefusals = [[409, 'has_other_phone', { last2: '42' }]];
    await proveNumber();
    await enterEmail(KIM.email);
    fireEvent.click(await button('Keep the number ending in 42'));
    await signedIn(KIM.sub);
    expect(calls('PUT /me/phone')).toHaveLength(1);
    expect(phoneProof().held()).toBeNull();
    expectNoNumberOrCode();
  });

  it('other: “Use” sends replace: true, then the number is added', async () => {
    phoneRefusals = [[409, 'has_other_phone', { last2: '42' }]];
    await proveNumber();
    await enterEmail(KIM.email);
    fireEvent.click(await button('Use (212)\u00a0555\u20110199'));
    await added();
    expect(calls('PUT /me/phone')[1].body).toMatchObject({ replace: true });
  });

  it('cannot_hold_phone: signed in, no screen, no second try', async () => {
    phoneRefusals = [[409, 'cannot_hold_phone']];
    await proveNumber();
    await enterEmail(KIM.email);
    await signedIn(KIM.sub);
    expect(calls('PUT /me/phone')).toHaveLength(1);
    expect(screen.queryByRole('heading', { name: /number/ })).toBeNull();
    expect(phoneProof().held()).toBeNull();
    expect(mocks.sentry).toEqual([]);
  });

  it.each([
    ['phone_code_expired', 410, 'Confirm your number again'],
    // A lost answer is asked again once by itself.
    ['unavailable', 503, 'We couldn’t add your number'],
  ] as const)(
    '%s: signed in, and offers a new text, whose code adds the number',
    async (code, status, title) => {
      phoneRefusals = [
        [status, code],
        [status, code],
      ];
      await proveNumber();
      await enterEmail(KIM.email);
      await screen.findByRole('heading', { name: title });
      expect(calls('PUT /me/phone')).toHaveLength(status === 503 ? 2 : 1);
      phoneRefusals = [];
      expect(localStorage.getItem(`turnkey_session_${KIM.sub}`)).not.toBeNull();

      fireEvent.click(await button('Text me a code'));
      await screen.findByRole('heading', { name: 'Enter the code we texted you' });
      await waitFor(() => expect(calls('POST /phone-codes')).toHaveLength(2));
      const [first, second] = calls('POST /phone-codes');
      expect(second.body.phone).toBe('+12125550199');
      // Signed in now, so accounts knows who asks.
      expect(first.session).toBeNull();
      expect(subOf(second.session)).toBe(KIM.sub);
      await enterCode();
      await added();
      fireEvent.click(await button('Continue'));
      await signedIn(KIM.sub);
      expectNoNumberOrCode();
    },
  );

  it('whatever fails, “Not now” leads on to the app', async () => {
    phoneRefusals = [
      [503, 'unavailable'],
      [503, 'unavailable'],
    ];
    consent = 503;
    await proveNumber();
    await enterEmail(KIM.email);
    await screen.findByRole('heading', { name: 'We couldn’t add your number' });
    fireEvent.click(await button('Not now'));
    await signedIn(KIM.sub);
    expect(signIns()).toBe(1);
    expectNoNumberOrCode();
  });

  it('asks about texts, and saves only a ticked box, with the login’s own token', async () => {
    await proveNumber();
    await enterEmail(KIM.email);
    fireEvent.click(await screen.findByRole('checkbox'));
    fireEvent.click(await button('Continue'));
    await signedIn(KIM.sub);
    expect(calls(`PUT ${CONSENT}`)).toEqual([
      {
        line: `PUT ${CONSENT}`,
        body: { on: true, wordingVersion: '2026-09', language: 'en' },
        session: `Bearer ${mocks.tokenFor(`0x${KIM.sub}-sca`)}`,
      },
    ]);
  });

  it.each([
    ['canAsk is false', { state: 'off', canAsk: false }],
    ['the backend is down', 503],
  ])('hides the consent box when %s', async (_, answer) => {
    consent = answer;
    await proveNumber();
    await enterEmail(KIM.email);
    await added();
    expect(screen.queryByRole('checkbox')).toBeNull();
    fireEvent.click(await button('Continue'));
    await signedIn(KIM.sub);
    expect(calls(`PUT ${CONSENT}`)).toEqual([]);
  });

  it('a code sign-in and an attach each update hasPhone, so “Text me a code instead” shows', async () => {
    const stored = () =>
      JSON.parse(
        localStorage.getItem('user_data_0x2222222222222222222222222222222222222222')!,
      ).hasPhone;
    let atAttach: unknown;
    const attach = answers['PUT /me/phone'];
    answers['PUT /me/phone'] = (...args) => {
      // As the sign-in, just before, left it.
      atAttach = stored();
      return attach(...args);
    };
    await proveNumber();
    await enterEmail(KIM.email);
    await added();
    answers['PUT /me/phone'] = attach;
    expect(atAttach).toBe(false);
    expect(stored()).toBe(true);
    fireEvent.click(await button('Continue'));
    await signedIn(KIM.sub);

    // Later the page is opened again, and the email session has ended.
    cleanup();
    const wallet = `turnkey_session_${KIM.sub}`;
    const session = JSON.parse(localStorage.getItem(wallet)!);
    localStorage.setItem(wallet, JSON.stringify({ ...session, expiresAt: 1 }));
    // The page's own cookie is Secure, which jsdom, on http, doesn't keep.
    const token = mocks.tokenFor(`0x${KIM.sub}-sca`).replaceAll('=', '');
    document.cookie = `${COOKIE}=${token}`;
    render(
      <UIManagerProvider>
        <AuthProvider>
          <App />
          <Renew />
        </AuthProvider>
      </UIManagerProvider>,
    );
    fireEvent.click(await button('sign something'));
    const instead = await button('Text me a code instead');
    await waitFor(() => expect(lines().at(-1)).toBe('POST /email-codes'));
    fireEvent.click(instead);
    await waitFor(() =>
      expect(calls('POST /email-codes').at(-1)!.body.channel).toBe('sms'),
    );
    await enterCode();
    // The passkey's offer, as after any code of an account's own.
    fireEvent.click(await button('Not now'));
    await waitFor(() => expect(signIns()).toBe(2));
    // accounts emails the account about a texted code itself, by this browser's key.
    const deviceKey = localStorage.getItem('dimo_device_key');
    expect(deviceKey).toBeTruthy();
    const [emailed, texted] = calls('POST /login/email').map(({ body }) => body);
    expect(emailed).not.toHaveProperty('deviceKey');
    expect(texted.deviceKey).toBe(deviceKey);
  });
});

describe('the number typed', () => {
  const again = async () => {
    fireEvent.click(await button('Use phone number'));
    return screen.findByLabelText('Phone number');
  };

  it('is kept for “Use another number”', async () => {
    await enterNumber('212 555 0199');
    fireEvent.click(await button('Use another number'));
    expect(await screen.findByLabelText('Phone number')).toHaveValue('212 555 0199');
  });

  it('is gone for whoever comes after “Use email instead”', async () => {
    await enterNumber('212 555 0199');
    fireEvent.click(await button('Use email instead'));
    await screen.findByLabelText('Email');
    expect(await again()).toHaveValue('');
  });

  it('is gone after “Back to accounts” and “Use another account”', async () => {
    localStorage.setItem(
      'dimo_accounts',
      JSON.stringify([
        { email: 'kim@x.co', subOrganizationId: 'sub-kim', lastUsedAt: 1 },
      ]),
    );
    const typed = typeNumber('212 555 0199');
    fireEvent.click(await button('Use another account'));
    await typed;
    fireEvent.click(await button('Text me a code'));
    await screen.findByRole('heading', { name: 'Enter the code we texted you' });
    fireEvent.click(await button('Back'));
    fireEvent.click(await button('Back to accounts'));
    fireEvent.click(await button('Use another account'));
    expect(await again()).toHaveValue('');
  });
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

describe('a texted code whose check doesn’t end', () => {
  /** Makes one step slow. `reached` once it's asked; `answer` lets it go on. */
  const stall = (step: string) => {
    let answer = () => {};
    let reached = () => lines().includes(step);
    const slow = new Promise<void>((resolve) => (answer = resolve));
    if (step === 'generate' || step === 'submit') {
      mocks.challenging[step] = slow;
      reached = () => mocks.challenges.includes(step);
    } else {
      const answers_ = answers[step];
      answers[step] = (body, sub) => {
        answers[step] = answers_;
        return slow.then(() => answers_(body, sub)) as never;
      };
    }
    return { answer, reached: () => waitFor(() => expect(reached()).toBe(true)) };
  };
  /** To 15 s into the check, with `step` slow. */
  const waitOn = async (step: string, number = '2125550123') => {
    await enterNumber(number);
    const { answer, reached } = stall(step);
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await enterCode();
    await reached();
    expect(screen.queryByRole('button', { name: 'Back' })).toBeNull();
    expect(await button('Use another number')).toHaveAttribute('aria-disabled', 'true');
    await act(async () => void (await vi.advanceTimersByTimeAsync(15_000)));
    return answer;
  };
  afterEach(() => vi.useRealTimers());

  it.each([
    ['the code is checked', 'POST /phone-codes/verify'],
    ['the session opens', 'POST /login/phone'],
    ['the account is read', 'GET /me'],
    ['it is deployed', 'POST /me/deploy'],
    ['DIMO’s challenge is asked for', 'generate'],
    ['the signed challenge is answered', 'submit'],
  ])(
    'left while %s: a late answer signs nobody in, leaves no session and sends nothing',
    async (_, step) => {
      deployed = false;
      const answer = await waitOn(step);
      fireEvent.click(await button('Use another number'));
      expect(await screen.findByLabelText('Phone number')).toHaveValue('2125550123');
      expect(getSessionJwt()).toBeNull();
      const before = [...lines(), ...mocks.challenges];

      await act(async () => answer());
      await act(async () => void (await vi.advanceTimersByTimeAsync(10_000)));
      expect([...lines(), ...mocks.challenges]).toEqual(before);
      expect(getSessionJwt()).toBeNull();
      expect(phoneProof().held()).toBeNull();
      expect(screen.getByLabelText('Phone number')).toBeInTheDocument();
      expect(mocks.messages).toEqual([]);
      expect(mocks.sentry).toEqual([]);
      expect(localStorage.getItem('dimo_accounts')).toBeNull();
    },
  );

  it('Back leaves it too, and nothing of a number no account has is kept', async () => {
    const answer = await waitOn('POST /login/phone', UNKNOWN);
    fireEvent.click(await button('Back'));
    await screen.findByLabelText('Phone number');
    await act(async () => answer());
    await act(async () => void (await vi.advanceTimersByTimeAsync(1_000)));
    expect(screen.queryByRole('heading', { name: 'What’s your email?' })).toBeNull();
    expect(phoneProof().held()).toBeNull();
  });

  it('left for the email, only the email’s sign-in counts, though the text’s answer comes after it', async () => {
    localStorage.setItem(`dimo_passkey_offer_${KIM.sub}`, String(Date.now()));
    const answer = await waitOn('GET /me');
    fireEvent.click(await button('Use email instead'));
    vi.useRealTimers();
    await enterEmail(KIM.email);
    await signedIn(KIM.sub);
    const session = getSessionJwt();
    await act(async () => answer());
    await act(async () => void (await new Promise((resolve) => setTimeout(resolve, 50))));
    expect(signIns()).toBe(1);
    expect(getSessionJwt()).toBe(session);
  });
});

/** Signs in with the emailed code, from the first screen. */
const emailSignIn = async (entryState?: UiStates) => {
  // No passkey offer: the phone's never shares a sign-in with it.
  localStorage.setItem(`dimo_passkey_offer_${KIM.sub}`, String(Date.now()));
  const Enter = () => {
    const { setEntryState } = useUIManager();
    React.useEffect(() => {
      if (entryState) setEntryState(entryState);
      // Once, as the app's settings arrive.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    return null;
  };
  render(
    <UIManagerProvider>
      <AuthProvider>
        <Enter />
        <App />
      </AuthProvider>
    </UIManagerProvider>,
  );
  await enterEmail(KIM.email);
};
const addNumber = async (number: string) => {
  fireEvent.change(await screen.findByLabelText('Phone number'), {
    target: { value: number },
  });
  fireEvent.click(await button('Text me a code'));
  await screen.findByRole('heading', { name: 'Enter the code we texted you' });
  await enterCode();
};

describe('the offer to add a number, after an email-code sign-in', () => {
  beforeEach(() => {
    mocks.status.offers = true;
  });

  it('adds it, then signs in to the app, which hears nothing of the number', async () => {
    await emailSignIn();
    await screen.findByRole('heading', { name: 'Add a phone number' });
    await addNumber(UNKNOWN);
    await added();
    expect(phones[KIM.sub]).toBe('+12125550199');
    expect(signIns()).toBe(0);
    fireEvent.click(await button('Continue'));
    await signedIn(KIM.sub);
    expect(signIns()).toBe(1);
    expectNoNumberOrCode();
  });

  it('asks before it moves the number from another account, then sends move: true', async () => {
    phoneRefusals = [[409, 'on_another_account']];
    await emailSignIn();
    await addNumber('212 555 0123');
    await screen.findByRole('heading', { name: 'This number is on another account' });
    expect(calls('PUT /me/phone')[0].body).not.toHaveProperty('move');
    fireEvent.click(await button('Move it here'));
    await added();
    expect(calls('PUT /me/phone')[1].body).toMatchObject({ move: true });
  });

  it('a number moved in the last day can’t move again', async () => {
    phoneRefusals = [[409, 'moved_recently']];
    await emailSignIn();
    await addNumber('212 555 0123');
    await screen.findByRole('heading', { name: 'This number was already moved today' });
    fireEvent.click(await button('Not now'));
    await signedIn(KIM.sub);
  });

  it('on an account that can’t have one, says to contact support', async () => {
    phoneRefusals = [[409, 'cannot_hold_phone']];
    await emailSignIn();
    await addNumber(UNKNOWN);
    expect(await screen.findByRole('link', { name: 'Contact support' })).toBeVisible();
    fireEvent.click(await button('Not now'));
    await signedIn(KIM.sub);
  });

  it('“Not now” signs in at once', async () => {
    await emailSignIn();
    fireEvent.click(await button('Not now'));
    await signedIn(KIM.sub);
    expect(calls('POST /phone-codes')).toEqual([]);
  });

  it.each([
    ['offers is false', { signIn: 'on', offers: false, country: 'US' }],
    ['phone sign-in is off', { signIn: 'off', offers: true, country: 'US' }],
  ])('isn’t made while %s', async (_, status) => {
    mocks.status = status;
    await emailSignIn();
    await signedIn(KIM.sub);
    expect(screen.queryByRole('heading', { name: 'Add a phone number' })).toBeNull();
  });
});

describe('PHONE_NUMBER', () => {
  it('after a sign-in: add, change and remove, each seen on the page, and the app told nothing', async () => {
    // The page itself has the button: no offer comes before it.
    mocks.status.offers = true;
    await emailSignIn(UiStates.PHONE_NUMBER);
    vi.spyOn(mocks.signer, 'hasActiveSession').mockReturnValue(true);
    await screen.findByRole('heading', { name: 'Phone number' });

    fireEvent.click(await button('Add a phone number'));
    await addNumber(UNKNOWN);
    await added();
    fireEvent.click(await button('Continue'));
    expect(await screen.findByText('(212) 555\u20110199')).toBeInTheDocument();
    expect(calls('PUT /me/phone')[0].body).not.toHaveProperty('replace');

    fireEvent.click(await button('Change number'));
    await addNumber('212 555 0177');
    await added();
    fireEvent.click(await button('Continue'));
    expect(await screen.findByText('(212) 555\u20110177')).toBeInTheDocument();
    expect(calls('PUT /me/phone')[1].body).toMatchObject({ replace: true });

    fireEvent.click(await button('Remove number'));
    const dialog = within(await screen.findByRole('alertdialog'));
    fireEvent.click(dialog.getByRole('button', { name: 'Remove number' }));
    await button('Add a phone number');
    expect(phones).not.toHaveProperty(KIM.sub);
    expect(calls('DELETE /me/phone')).toHaveLength(1);

    expect(screen.getByText('Signed in as kim@x.co')).toBeInTheDocument();
    expect(mocks.messages).toEqual([]);
    expect(keptOrTold()).not.toMatch(/212.{0,2}555.?01/);
    fireEvent.click(await button('Back to Acme'));
    expect(mocks.messages).toEqual([['back', {}, 'https://acme.example/callback', '']]);
  });
});
