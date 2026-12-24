/* eslint-disable import/first -- vi.mock calls must precede the imports they mock */
/**
 * Signing in with a phone number end to end. The real App, screens,
 * UIManager, AuthProvider, phone calls and transactions SDK (0.11.0) run
 * against a fake accounts v2 that this file answers and records line by line.
 * Faked: Turnkey's enclave sealing (the code is "sealed" by naming the key
 * it's for), the wallet signer and DIMO's challenge server.
 */
import React from 'react';
import {
  act,
  configure,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from '@testing-library/react';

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
    /** Passkey prompts opened; each waits for approve(). `ended`: by the page. */
    prompts: [] as { approve: () => void; ended: boolean }[],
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

/** The number held, as any screen sees it. */
const phoneProof = () => renderHook(() => usePhoneProof()).result.current;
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
/** While set, texts are slow: POST /phone-codes waits for it. */
let texting: Promise<void> | undefined;
/** While set, reading the passkey's account is slow: its GET /me waits for it. */
let reading: Promise<void> | undefined;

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
  phoneProof().drop();
  mocks.sentry = [];
  mocks.messages = [];
  mocks.prompts = [];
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
      requests.push({ line, body });
      if (line === 'POST /phone-codes') await texting;
      const session = new Headers(init.headers).get('authorization');
      if (line === 'GET /me' && session === 'Bearer passkey-jwt') await reading;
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
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const lines = () =>
  requests.map(({ line }) => line).filter((l) => l !== 'GET /phone-codes');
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
  /** The app was told of a sign-in this many times. */
  const signIns = () =>
    mocks.messages.filter(
      ([, message]) => (message as { eventType?: string }).eventType === 'authResponse',
    ).length;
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
  const atEmailStep = async () => {
    await enterNumber('212 555 0199');
    await enterCode();
    await screen.findByLabelText('Email');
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

  it('asked at the email step, then Back: the prompt ends, and the text signs in alone', async () => {
    await atEmailStep();
    const prompt = await openPrompt();
    fireEvent.click(await button('Back'));
    await screen.findByLabelText('Phone number');
    expect(prompt.ended).toBe(true);
    expectNoTrace();
    await signInByText();
    prompt.approve();
    await settled();
    expect(signIns()).toBe(1);
  });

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
    await atEmailStep();
    const prompt = await openPrompt();
    const back = await button('Back');
    prompt.approve();
    fireEvent.click(back);
    await screen.findByLabelText('Phone number');
    await settled();
    // Nor does its loader cover the form the person is on now.
    expect(screen.getByLabelText('Phone number')).toBeInTheDocument();
    expect(lines()).not.toContain('GET /me');
    expect(signIns()).toBe(0);
    expectNoTrace();
  });

  it('approved, and left while its account is read: the form is back at once, and only the text signs in', async () => {
    const me = gate();
    reading = me.promise;
    await atEmailStep();
    const prompt = await openPrompt();
    prompt.approve();
    await waitFor(() => expect(lines()).toContain('GET /me'));
    fireEvent.click(await button('Back'));
    await signInByText();
    me.open();
    await settled();
    expect(signIns()).toBe(1);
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
  const REMEMBERED = 'kim@x.co';
  /** PHONE_EMAIL, a number on no account held; with accounts remembered, past the chooser. */
  const proven = async ({ remembered = false } = {}) => {
    if (remembered) {
      localStorage.setItem(
        'dimo_accounts',
        JSON.stringify([
          { email: REMEMBERED, subOrganizationId: 'sub-kim', lastUsedAt: 1 },
        ]),
      );
    }
    const typed = typeNumber('212 555 0199');
    if (remembered) fireEvent.click(await button('Use another account'));
    await typed;
    fireEvent.click(await button('Text me a code'));
    await screen.findByRole('heading', { name: 'Enter the code we texted you' });
    await enterCode();
    if (remembered) await button('Use another account');
    else await screen.findByLabelText('Email');
    expect(phoneProof().held()).toMatchObject({ phone: '+12125550199' });
  };
  const forgotten = () => waitFor(() => expect(phoneProof().held()).toBeNull());

  it('a passkey', async () => {
    await proven();
    fireEvent.click(await button('Sign in with a passkey'));
    await waitFor(() => expect(mocks.prompts).toHaveLength(1));
    mocks.prompts[0].approve();
    await signedIn();
    await forgotten();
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
    fireEvent.click(await button('Back'));
    expect(await screen.findByLabelText('Phone number')).toHaveValue('212 555 0199');
    await forgotten();
  });

  it('a remembered account', async () => {
    await proven({ remembered: true });
    // The chooser takes no click in its first half second.
    await new Promise((resolve) => setTimeout(resolve, 600));
    fireEvent.click(await button(`Continue as ${REMEMBERED}`));
    await forgotten();
  });

  it('“Back to accounts”', async () => {
    await proven({ remembered: true });
    fireEvent.click(await button('Use another account'));
    fireEvent.click(await button('Back to accounts'));
    await screen.findByRole('heading', { name: 'Choose an account' });
    await forgotten();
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
