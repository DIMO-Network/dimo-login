/* eslint-disable import/first -- vi.mock calls must precede the imports they mock */
/**
 * The page has one wallet signer, and the transactions SDK's KernelSigner keeps
 * the last account's sessions. These tests run the real sign-in steps
 * (signInSteps: authenticateUser, the code sign-in and accountSession) against
 * a stand-in signer that keeps state the way KernelSigner 0.4.1 does, so a
 * sign-in that reuses another account's session shows up as the wrong wallet
 * or a rejected challenge. accounts v2 and Turnkey are a fake network; the
 * browser's passkey is the account being signed in's.
 */
import type { Mock } from 'vitest';
import React from 'react';
import { act, render } from '@testing-library/react';

const wallet = vi.hoisted(() => {
  const SESSION_MS = 11 * 60_000;
  const b64 = (value: object) => btoa(JSON.stringify(value));

  /** Each account's own wallet: its signing key's address and its smart account. */
  const addressesOf = (sub: string) => ({
    walletAddress: `0x${sub}-eoa` as `0x${string}`,
    kernelAddress: `0x${sub}-sca` as `0x${string}`,
  });

  type Session = { account?: string; expires: number };
  const noSession = (): Session => ({ account: undefined, expires: 0 });

  /** KernelSigner as far as sign-in uses it, state included. */
  class FakeKernelSigner {
    subOrganizationId?: string;
    walletAddress?: `0x${string}`;
    kernelAddress?: `0x${string}`;
    apiSessionClient = noSession();
    passkeySessionClient = noSession();
    passkeyClient = { valid: false };
    /** The account each passkey prompt was shown for, in order. */
    passkeyPrompts: string[] = [];

    resetClient() {
      this.subOrganizationId = undefined;
      this.walletAddress = undefined;
      this.kernelAddress = undefined;
      this.apiSessionClient = noSession();
      this.passkeySessionClient = noSession();
      this.passkeyClient = { valid: false };
      return true;
    }

    hasActiveSession() {
      const now = Date.now();
      return (
        this.apiSessionClient.expires > now ||
        this.passkeySessionClient.expires > now ||
        this.passkeyClient.valid
      );
    }

    private open(sub: string): Session {
      this.subOrganizationId = sub;
      Object.assign(this, addressesOf(sub));
      return { account: sub, expires: Date.now() + SESSION_MS };
    }

    /** A passkey sign-in that opens an API-key session, as the login's does. */
    passkeyAsApiSession = false;
    /** The expiry the last passkey sign-in opened, as initializePasskey returns it. */
    lastPasskeyExpiry = 0;

    async passkeyToSession(sub: string) {
      if (this.passkeyAsApiSession) {
        this.passkeyPrompts.push(sub);
        this.apiSessionClient = this.open(sub);
        this.lastPasskeyExpiry = this.apiSessionClient.expires;
        return;
      }
      // The SDK returns at once while any passkey session is live.
      if (this.passkeySessionClient.expires > Date.now()) return;
      this.passkeyPrompts.push(sub);
      this.passkeyClient = { valid: true };
      this.passkeySessionClient = this.open(sub);
      this.lastPasskeyExpiry = this.passkeySessionClient.expires;
    }

    async openSessionWithApiStamper(sub: string) {
      this.apiSessionClient = this.open(sub);
    }

    /** The account getActiveClient signs with: the API-key session first. */
    activeAccount() {
      const now = Date.now();
      if (this.apiSessionClient.expires > now) return this.apiSessionClient.account!;
      if (this.passkeySessionClient.expires > now) {
        return this.passkeySessionClient.account!;
      }
      throw new Error('No active client');
    }

    async signChallenge(challenge: string) {
      return `${challenge}|signed-by:${addressesOf(this.activeAccount()).kernelAddress}`;
    }
  }

  /** The token the auth server issues for a smart account. */
  const tokenFor = (address: string) =>
    `${b64({ alg: 'none' })}.${b64({ sub: address, exp: Math.floor(Date.now() / 1000) + 7200 })}.sig`;

  return { signer: new FakeKernelSigner(), FakeKernelSigner, addressesOf, tokenFor };
});

vi.mock('@sentry/react', () => ({ captureException: vi.fn() }));
vi.mock('../DevCredentialsContext', () => ({ useDevCredentials: vi.fn() }));
vi.mock('../UIManagerContext', () => ({ useUIManager: vi.fn() }));
vi.mock('../../services/walletLoader', () => ({
  signInStepsWithSigner: vi.fn(),
  loadSignInSteps: vi.fn(),
}));
vi.mock('../../utils/messageHandler', () => ({
  backToThirdParty: vi.fn(),
  sendMessageToReferrer: vi.fn(),
}));
// The offers' screens, which a code sign-in loads before showing one.
vi.mock('../../screens', () => ({
  PasskeyOffer: { preload: vi.fn() },
  PhoneAdd: { preload: vi.fn() },
  PhoneFinish: { preload: vi.fn() },
}));
// A first sign-in on this browser tells the accounts API; not from these tests.
let phoneOffers = false;
vi.mock('../../services/v2/phoneStatus', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/v2/phoneStatus')>()),
  phoneStatus: async () => ({ signIn: 'on', offers: phoneOffers, country: 'US' }),
}));
vi.mock('../../services/signInNotice', () => ({ sendSignInNotice: vi.fn() }));

// The auth server issues a challenge for an address and accepts it only when
// that address signed it.
vi.mock('../../services/authService', () => ({
  generateChallenge: async ({ address }: { address: string }) => ({
    success: true,
    data: { challenge: `challenge-for:${address}`, state: address },
  }),
  submitWeb3Challenge: async ({
    state,
    signature,
  }: {
    state: string;
    signature: string;
  }) =>
    signature === `challenge-for:${state}|signed-by:${state}`
      ? { success: true, data: { access_token: wallet.tokenFor(state) } }
      : { success: false, error: 'signed by another wallet' },
}));
// turnkeyService, wired to the stand-in signer the way the real one wraps KernelSigner.
vi.mock('../../services/turnkeyService', async () => {
  const { ApiKeyStamper, SignatureFormat } = await import('@turnkey/api-key-stamper');
  const overKey = ({
    privateKey,
    publicKey,
  }: {
    privateKey: string;
    publicKey: string;
  }) => new ApiKeyStamper({ apiPublicKey: publicKey, apiPrivateKey: privateKey });
  return {
    getKernelSigner: () => wallet.signer,
    openApiKeySession: (sub: string) => wallet.signer.openSessionWithApiStamper(sub),
    getSmartContractAddress: () => wallet.signer.kernelAddress,
    getWalletAddress: () => wallet.signer.walletAddress,
    initializePasskey: async (sub: string) => {
      await wallet.signer.passkeyToSession(sub);
      return wallet.signer.lastPasskeyExpiry;
    },
    signChallenge: (challenge: string) => wallet.signer.signChallenge(challenge),
    getApiKeyStamper: ({ embeddedKey }: { embeddedKey: string }) =>
      new ApiKeyStamper({ apiPublicKey: 'public', apiPrivateKey: embeddedKey }),
    getKeyPairStamper: overKey,
    // Turnkey's enclave sealing, a stand-in: it names the key, never the code.
    sealOtpCode: async (_code: string, target: string, publicKey: string) =>
      `sealed-to:${target}:for:${publicKey}`,
    signRaw: (key: { privateKey: string; publicKey: string }, message: string) =>
      overKey(key).sign(message, SignatureFormat.Raw),
    passkeyStamper: { stamp: 'passkey' },
    createKernelSigner: () => wallet.signer,
    createPasskey: vi.fn(),
  };
});

import { AuthProvider, useAuthContext } from '../AuthContext';
import { useDevCredentials } from '../DevCredentialsContext';
import { useUIManager } from '../UIManagerContext';
import * as signInSteps from '../../services/signInSteps';
import { signInStepsWithSigner } from '../../services/walletLoader';
import { logout } from '../../utils/authUtils';
import { PasskeyOffer, PhoneAdd } from '../../screens';
import { snoozePasskeyOffer } from '../../services/accountStore';
import { UiStates } from '../../enums';
import type { UserObject } from '../../models/user';

const account = (name: string): UserObject => ({
  email: `${name}@x.co`,
  subOrganizationId: `sub-${name}`,
  hasPasskey: true,
  walletAddress: null,
  smartContractAddress: null,
  emailVerified: true,
});
const ALICE = account('alice');
const BOB = account('bob');

let auth: ReturnType<typeof useAuthContext>;
const Probe = () => {
  auth = useAuthContext();
  return null;
};

const storedUser = () => JSON.parse(localStorage.getItem('user_data_0xc') ?? 'null');

const ADDRESS = '0x0000000000000000000000000000000000000001';
/** GET /v2/me for an account: deployed, as every account here is. */
const meAnswer = (sub: string, email: string) =>
  new Response(
    JSON.stringify({
      did: null,
      email,
      emailVerified: true,
      subOrganizationId: sub,
      walletAddress: ADDRESS,
      smartAccount: { address: ADDRESS, chain: 'POLYGON' },
      hasPasskey: true,
      credentialIds: [],
      hasPhone,
    }),
    { status: 200 },
  );
/** Whether the accounts can sign in by text already: then no phone offer. */
let hasPhone = true;
/** Each account's email, by sub-organization, as accounts and Turnkey know them. */
const known = new Map<string, string>();
/** The person at the browser: whose passkey the prompt gives. */
let person = '';

/**
 * accounts v2 and Turnkey: the code check and login (for Bob, unless `login`
 * says otherwise), GET /v2/me for whoever's session it is, and STAMP_LOGIN
 * for the passkey the browser gave.
 */
const v2CodeAnswers = (login: Record<string, unknown> = {}) =>
  vi.fn(async (url: string, init: RequestInit = {}) => {
    if (url.endsWith('/v2/email-codes/verify')) {
      return new Response(
        JSON.stringify({
          verificationToken: `${btoa('{}')}.${btoa(JSON.stringify({ id: 'tok-1', public_key: 'k' }))}.sig`,
        }),
        { status: 200 },
      );
    }
    if (url.endsWith('/v2/me')) {
      const sub = new Headers(init.headers).get('authorization')!.split(':')[1];
      return meAnswer(sub, known.get(sub) ?? `${sub}@x.co`);
    }
    if (url.endsWith('/submit/stamp_login')) {
      const { credentialId } = JSON.parse(
        new Headers(init.headers).get('X-Stamp-Webauthn')!,
      );
      return new Response(
        JSON.stringify({
          activity: {
            result: { stampLoginResult: { session: `passkey:${credentialId}` } },
          },
        }),
        { status: 200 },
      );
    }
    const answer = {
      subOrganizationId: 'sub-bob',
      walletAddress: '0xb0b',
      did: 'did:dimo:bob',
      session: 'session-jwt',
      emailVerified: true,
      ...login,
    };
    // The code session's JWT names its account, for GET /v2/me.
    return new Response(
      JSON.stringify({
        ...answer,
        session: `${answer.session}:${answer.subOrganizationId}`,
      }),
      { status: 200 },
    );
  });

/** Signs in with the browser's passkey, which is the account's own. */
const signInByPasskey = async (user: UserObject) => {
  known.set(user.subOrganizationId, user.email);
  person = user.subOrganizationId;
  act(() => auth.setUser(user));
  await act(() => auth.completePasskeyLogin());
};

/**
 * Signs the account in with a code, as every code sign-in goes: accounts v2
 * answers for its sub-org with the passkeys it has on record for it.
 */
const signInByCode = async (user: UserObject) => {
  known.set(user.subOrganizationId, user.email);
  vi.stubGlobal(
    'fetch',
    v2CodeAnswers({
      subOrganizationId: user.subOrganizationId,
      did: null,
      hasPasskey: user.hasPasskey,
      credentialIds: user.credentialIds ?? [],
    }),
  );
  act(() => auth.setUser(user));
  await act(() =>
    auth.completeOTPLogin({
      otpId: 'code-1',
      otpCode: '123456',
      encryptionTarget: 'target-1',
    }),
  );
};

/** The v2 config the phone offer needs (prod has no dauth or directory). */
const withV2Config = () => {
  process.env.REACT_APP_DAUTH_URL = 'https://dauth.example';
  process.env.REACT_APP_DID_DIRECTORY_URL = 'https://directory.example';
  process.env.REACT_APP_POLYGON_RPC_URL = 'https://rpc.example';
  process.env.REACT_APP_DIMO_ACCOUNTS_URL = 'https://accounts.example/api';
};

// signInByCode stubs fetch with accounts v2's answers.
afterEach(() => {
  phoneOffers = false;
  delete process.env.REACT_APP_DAUTH_URL;
  delete process.env.REACT_APP_DID_DIRECTORY_URL;
  delete process.env.REACT_APP_POLYGON_RPC_URL;
  delete process.env.REACT_APP_DIMO_ACCOUNTS_URL;
  vi.unstubAllGlobals();
  delete process.env.REACT_APP_TURNKEY_PARENT_ORG_ID;
  Reflect.deleteProperty(navigator, 'credentials');
});

beforeEach(() => {
  localStorage.clear();
  wallet.signer = new wallet.FakeKernelSigner();
  known.clear();
  hasPhone = true;
  person = '';
  process.env.REACT_APP_TURNKEY_PARENT_ORG_ID = 'parent-org';
  vi.stubGlobal('fetch', v2CodeAnswers());
  // The browser's passkey prompt: the person's own passkey, its ID their sub-org.
  Object.defineProperty(navigator, 'credentials', {
    configurable: true,
    value: {
      get: async () => {
        wallet.signer.passkeyPrompts.push(person);
        return {
          id: person,
          response: {
            clientDataJSON: new Uint8Array([1]).buffer,
            authenticatorData: new Uint8Array([2]).buffer,
            signature: new Uint8Array([3]).buffer,
          },
        };
      },
    },
  });
  (useDevCredentials as Mock).mockReturnValue({
    clientId: '0xc',
    redirectUri: 'https://app.example/cb',
    utm: '',
  });
  (useUIManager as Mock).mockReturnValue({
    setUiState: vi.fn(),
    setError: vi.fn(),
    setComponentData: vi.fn(),
    entryState: 'VEHICLE_MANAGER',
  });
  (signInStepsWithSigner as Mock).mockResolvedValue(signInSteps);
  render(
    <AuthProvider>
      <Probe />
    </AuthProvider>,
  );
});

describe('every sign-in starts from a clean wallet signer', () => {
  it('Alice by passkey, then Bob by passkey: Bob is prompted and gets his own wallet', async () => {
    await signInByPasskey(ALICE);
    await signInByPasskey(BOB);

    expect(wallet.signer.passkeyPrompts).toEqual(['sub-alice', 'sub-bob']);
    const bob = wallet.addressesOf('sub-bob');
    expect(storedUser()).toMatchObject({
      email: 'bob@x.co',
      subOrganizationId: 'sub-bob',
      walletAddress: bob.walletAddress,
      smartContractAddress: bob.kernelAddress,
    });
    expect(auth.jwt).toBe(wallet.tokenFor(bob.kernelAddress));
  });

  it('Alice by email code, then Bob by passkey: Bob’s challenge is signed by Bob’s wallet', async () => {
    await signInByCode(ALICE);
    expect(wallet.signer.activeAccount()).toBe('sub-alice');

    await signInByPasskey(BOB);

    expect(wallet.signer.activeAccount()).toBe('sub-bob');
    expect(storedUser()).toMatchObject({
      subOrganizationId: 'sub-bob',
      smartContractAddress: wallet.addressesOf('sub-bob').kernelAddress,
    });
  });

  it('after a switch, validateSession for Bob never takes Alice’s live client', async () => {
    await signInByCode(ALICE);
    act(() => auth.switchAccount());
    // Bob, signed in to this app before, with a passkey wallet session.
    localStorage.setItem(
      'turnkey_session_sub-bob',
      JSON.stringify({ sessionType: 'passkey', expiresAt: Date.now() + 60_000 }),
    );
    act(() => auth.setUser(BOB));

    let valid: boolean | null = null;
    await act(async () => {
      valid = await auth.validateSession();
    });

    expect(valid).toBe(true);
    expect(wallet.signer.passkeyPrompts).toEqual(['sub-bob']);
    expect(wallet.signer.activeAccount()).toBe('sub-bob');
  });

  it('logging out and signing in again as the same passkey account prompts again', async () => {
    await signInByPasskey(ALICE);
    logout('0xc', 'https://app.example/cb', '', vi.fn());
    await signInByPasskey(ALICE);

    expect(wallet.signer.passkeyPrompts).toEqual(['sub-alice', 'sub-alice']);
  });
});

describe('the stored wallet session after a passkey sign-in', () => {
  const stored = () =>
    JSON.parse(localStorage.getItem('turnkey_session_sub-alice') ?? 'null');

  beforeEach(() => {
    wallet.signer.passkeyAsApiSession = true;
  });

  it('is the passkey marker and its expiry, with no key material', async () => {
    await signInByPasskey(ALICE);

    const expiresAt = wallet.signer.apiSessionClient.expires;
    expect(expiresAt).toBeGreaterThan(Date.now());
    expect(stored()).toEqual({ sessionType: 'passkey', expiresAt });
    expect(wallet.signer.passkeySessionClient.expires).toBe(0);
    // STAMP_LOGIN against the parent organization, then the account it found.
    const lines = vi
      .mocked(fetch)
      .mock.calls.map(([url, init]) => `${init?.method ?? 'GET'} ${String(url)}`);
    expect(lines).toEqual([
      'POST https://api.turnkey.com/public/v1/submit/stamp_login',
      'GET https://accounts.dev.dimo.org/api/v2/me',
    ]);
    expect(JSON.parse(String(vi.mocked(fetch).mock.calls[0][1]!.body))).toMatchObject({
      organizationId: 'parent-org',
    });
  });

  it('is rewritten the same way when a reload’s validateSession prompts again', async () => {
    localStorage.setItem(
      'turnkey_session_sub-alice',
      JSON.stringify({ sessionType: 'passkey', expiresAt: 1 }),
    );
    act(() => auth.setUser(ALICE));

    await act(async () => {
      await auth.validateSession();
    });

    expect(wallet.signer.passkeyPrompts).toEqual(['sub-alice']);
    expect(stored()).toEqual({
      sessionType: 'passkey',
      expiresAt: wallet.signer.apiSessionClient.expires,
    });
    expect(stored().expiresAt).toBeGreaterThan(Date.now());
  });
});

describe('a code sign-in, on accounts v2', () => {
  const storedSession = () =>
    JSON.parse(localStorage.getItem('turnkey_session_sub-bob') ?? 'null');
  // Turnkey's session token for the new session, ending in 30 minutes.
  const sessionEnds = Math.floor(Date.now() / 1000) + 1800;
  const SESSION_JWT = `${btoa(JSON.stringify({ alg: 'ES256' }))}.${btoa(
    JSON.stringify({ exp: sessionEnds }),
  )}.sig`;
  /** accounts v2 for Bob, as the contract has it; `login` adds to its login answer. */
  const answersFor = (login: Record<string, unknown> = {}) =>
    vi.fn(async (url: string, init: RequestInit) => {
      if (url.endsWith('/v2/me')) return meAnswer('sub-bob', 'bob@x.co');
      if (url.endsWith('/v2/me/sign-ins')) return new Response(null, { status: 204 });
      const body = JSON.parse(String(init.body));
      if (url.endsWith('/v2/email-codes/verify')) {
        // A token bound to the key the code was sealed for.
        const publicKey = String(body.encryptedOtpBundle).split(':for:')[1];
        const claims = btoa(JSON.stringify({ id: 'tok-1', public_key: publicKey }));
        return new Response(
          JSON.stringify({ verificationToken: `${btoa('{}')}.${claims}.sig` }),
          { status: 200 },
        );
      }
      return new Response(
        JSON.stringify({
          subOrganizationId: 'sub-bob',
          walletAddress: '0xb0b',
          did: 'did:dimo:bob',
          session: SESSION_JWT,
          emailVerified: true,
          ...login,
        }),
        { status: 200 },
      );
    });
  let v2: ReturnType<typeof answersFor>;
  beforeEach(() => {
    v2 = answersFor();
    vi.stubGlobal('fetch', v2);
  });
  afterEach(() => vi.unstubAllGlobals());

  const signInMoved = async () => {
    act(() =>
      auth.setUser({
        ...BOB,
        subOrganizationId: '',
        hasPasskey: true,
        walletAddress: null,
      }),
    );
    await act(() =>
      auth.completeOTPLogin({
        otpId: 'code-1',
        otpCode: '123456',
        v2: true,
        encryptionTarget: 'target-1',
      }),
    );
  };

  it('opens the session on the sub-org accounts v2 answered and keeps the account', async () => {
    await signInMoved();
    expect(storedUser()).toMatchObject({
      email: 'bob@x.co',
      subOrganizationId: 'sub-bob',
      hasPasskey: false,
    });
    expect(auth.jwt).not.toBe('');
  });

  it('never sends the code: it seals it, then signs the login with this page’s new key', async () => {
    await signInMoved();
    const calls = v2.mock.calls
      .filter(
        ([, init]) => init.method === 'POST' && !String(init.body).includes('deviceKey'),
      )
      .map(([url, init]) => ({
        url,
        body: JSON.parse(String(init.body)),
      }));
    expect(calls.map(({ url }) => url.replace(/^.*\/v2\//, '/v2/'))).toEqual([
      '/v2/email-codes/verify',
      '/v2/login/email',
    ]);
    calls.forEach(({ body }) => expect(JSON.stringify(body)).not.toContain('123456'));
    const [verify, login] = calls.map(({ body }) => body);
    // The session key is this page's new one, compressed P-256, as Turnkey's API keys are.
    expect(login.sessionPublicKey).toMatch(/^0[23][0-9a-f]{64}$/);
    expect(verify).toEqual({
      email: 'bob@x.co',
      codeId: 'code-1',
      encryptedOtpBundle: `sealed-to:target-1:for:${login.sessionPublicKey}`,
    });
    expect(login).toMatchObject({
      email: 'bob@x.co',
      codeId: 'code-1',
      clientSignature: {
        publicKey: login.sessionPublicKey,
        scheme: 'CLIENT_SIGNATURE_SCHEME_API_P256',
        message: `{"login":{"publicKey":"${login.sessionPublicKey}"},"tokenId":"tok-1","type":"USAGE_TYPE_LOGIN"}`,
        signature: expect.stringMatching(/^[0-9a-f]{128}$/),
      },
    });
  });

  it('keeps the session as an otp_session: the key itself, the token, and when it ends', async () => {
    await signInMoved();
    const login = JSON.parse(String(v2.mock.calls[1][1].body));
    expect(storedSession()).toEqual({
      sessionType: 'otp_session',
      privateKey: expect.stringMatching(/^[0-9a-f]{64}$/),
      publicKey: login.sessionPublicKey,
      session: SESSION_JWT,
      // The signer's count (11 minutes here) ends before the token's 30.
      expiresAt: wallet.signer.apiSessionClient.expires,
    });
    expect(storedSession().expiresAt).toBeLessThan(sessionEnds * 1000);
  });
});

describe('an account’s code sign-in', () => {
  const calls = () =>
    (vi.mocked(fetch).mock.calls as [string, RequestInit][]).map(([url, init]) => ({
      url: url.replace(/^.*\/api\//, '/'),
      body: String(init.body),
    }));
  afterEach(() => vi.unstubAllGlobals());

  it('signs in with a v2 code: sealed, verified and signed, then the account read; never through /auth/otp', async () => {
    await signInByCode(ALICE);

    expect(calls().map(({ url }) => url)).toEqual([
      '/v2/email-codes/verify',
      '/v2/login/email',
      '/v2/me',
    ]);
    calls().forEach(({ body }) => expect(body).not.toContain('123456'));
    expect(
      JSON.parse(localStorage.getItem('turnkey_session_sub-alice') ?? 'null'),
    ).toMatchObject({ sessionType: 'otp_session', session: 'session-jwt:sub-alice' });
    expect(wallet.signer.activeAccount()).toBe('sub-alice');
    expect(auth.jwt).toBe(wallet.tokenFor(wallet.addressesOf('sub-alice').kernelAddress));
  });

  const uiStates = () =>
    (
      vi.mocked(useUIManager).mock.results.at(-1)!.value.setUiState as Mock
    ).mock.calls.map(([state]) => state);

  it('is offered a phone when it has none and accounts offers them', async () => {
    phoneOffers = true;
    vi.mocked(PhoneAdd.preload).mockResolvedValue({} as never);
    hasPhone = false;
    await signInByCode(ALICE);
    expect(uiStates().at(-1)).toBe(UiStates.PHONE_ADD);
  });

  it('is never offered a phone while accounts doesn’t, v2 config or not: PHONE_ADD never shows', async () => {
    withV2Config();
    vi.mocked(PhoneAdd.preload).mockResolvedValue({} as never);
    hasPhone = false;
    await signInByCode(ALICE);
    expect(uiStates()).not.toContain(UiStates.PHONE_ADD);
  });
});

describe('the offers after a code sign-in of an email typed in', () => {
  /** accounts v2's code login for Bob, with what it says of his passkeys. */
  const answers = (passkeys: Record<string, unknown>) =>
    vi.stubGlobal('fetch', v2CodeAnswers(passkeys));
  const states = () =>
    (
      vi.mocked(useUIManager).mock.results.at(-1)!.value.setUiState as Mock
    ).mock.calls.map(([state]) => state);
  const signInMoved = async () => {
    act(() => auth.setUser({ ...BOB, subOrganizationId: '', walletAddress: null }));
    await act(() =>
      auth.completeOTPLogin({
        otpId: 'code-1',
        otpCode: '123456',
        v2: true,
        encryptionTarget: 'target-1',
      }),
    );
  };

  beforeEach(() => {
    // A device that can keep a passkey.
    Object.defineProperty(window, 'PublicKeyCredential', {
      configurable: true,
      value: Object.assign(function PublicKeyCredential() {}, {
        isUserVerifyingPlatformAuthenticatorAvailable: async () => true,
      }),
    });
    vi.mocked(PasskeyOffer.preload).mockResolvedValue({} as never);
    vi.mocked(PhoneAdd.preload).mockResolvedValue({} as never);
    // No phone on the account: the phone offer would show.
    hasPhone = false;
  });
  afterEach(() => {
    Reflect.deleteProperty(window, 'PublicKeyCredential');
    vi.unstubAllGlobals();
  });

  it('offers a passkey when accounts says the account has none recorded', async () => {
    answers({ hasPasskey: false, credentialIds: [] });
    await signInMoved();
    expect(states().at(-1)).toBe(UiStates.PASSKEY_OFFER);
    expect(auth.jwt).not.toBe('');
    // The passkeys stay in memory only.
    expect(storedUser()).not.toHaveProperty('credentialIds');
  });

  it('offers none when accounts doesn’t say (an older accounts)', async () => {
    // A phone on the account already: no phone offer either.
    phoneOffers = true;
    hasPhone = true;
    answers({});
    await signInMoved();
    expect(states()).not.toContain(UiStates.PASSKEY_OFFER);
    expect(states().at(-1)).toBe('VEHICLE_MANAGER');
  });

  it('with the passkey offer shown, doesn’t offer a phone', async () => {
    phoneOffers = true;
    answers({ hasPasskey: false, credentialIds: [] });
    await signInMoved();
    expect(states().at(-1)).toBe(UiStates.PASSKEY_OFFER);
    expect(states()).not.toContain(UiStates.PHONE_ADD);
  });

  it('without a passkey offer, still offers a phone', async () => {
    phoneOffers = true;
    answers({});
    await signInMoved();
    expect(states().at(-1)).toBe(UiStates.PHONE_ADD);
  });
});

describe('a code sign-in after a failed passkey (PASSKEY_LOGIN_FAIL → “Email me a code”)', () => {
  // Alice's passkeys are recorded, so another may be offered.
  const ALICE_RECORDED: UserObject = { ...ALICE, credentialIds: ['cred-1'] };
  const states = () =>
    (
      vi.mocked(useUIManager).mock.results.at(-1)!.value.setUiState as Mock
    ).mock.calls.map(([state]) => state);
  const offered = () => states().at(-1) === UiStates.PASSKEY_OFFER;
  const clearStates = () =>
    (vi.mocked(useUIManager).mock.results.at(-1)!.value.setUiState as Mock).mockClear();

  beforeEach(() => {
    Object.defineProperty(window, 'PublicKeyCredential', {
      configurable: true,
      value: Object.assign(function PublicKeyCredential() {}, {
        isUserVerifyingPlatformAuthenticatorAvailable: async () => true,
      }),
    });
    vi.mocked(PasskeyOffer.preload).mockResolvedValue({} as never);
    // "Not now", said within the last 30 days.
    snoozePasskeyOffer('sub-alice');
    snoozePasskeyOffer('sub-bob');
  });
  afterEach(() => {
    Reflect.deleteProperty(window, 'PublicKeyCredential');
    vi.unstubAllGlobals();
  });

  it('an account renewing its session is offered a new passkey despite “Not now”', async () => {
    act(() => auth.markPasskeyRecovery());
    await signInByCode(ALICE_RECORDED);
    expect(offered()).toBe(true);
  });

  it('a remembered passkey account is offered a new passkey despite “Not now”', async () => {
    vi.stubGlobal(
      'fetch',
      v2CodeAnswers({ hasPasskey: true, credentialIds: ['cred-1'] }),
    );
    // The passkey step had its sub-org; its prompt failed, so a code instead.
    act(() => auth.setUser(BOB));
    act(() => auth.markPasskeyRecovery());
    await act(() =>
      auth.completeOTPLogin({
        otpId: 'code-1',
        otpCode: '123456',
        v2: true,
        encryptionTarget: 'target-1',
      }),
    );
    expect(offered()).toBe(true);
  });

  it('an ordinary code sign-in within 30 days of “Not now” offers none', async () => {
    await signInByCode(ALICE_RECORDED);
    expect(states()).not.toContain(UiStates.PASSKEY_OFFER);
  });

  it('an account whose passkey was never recorded still gets no offer', async () => {
    act(() => auth.markPasskeyRecovery());
    await signInByCode({ ...ALICE, hasPasskey: true, credentialIds: [] });
    expect(states()).not.toContain(UiStates.PASSKEY_OFFER);
  });

  it('is used once: the next code sign-in is an ordinary one', async () => {
    act(() => auth.markPasskeyRecovery());
    await signInByCode(ALICE_RECORDED);
    expect(offered()).toBe(true);
    act(() => auth.continueAfterSignIn());
    clearStates();
    await signInByCode(ALICE_RECORDED);
    expect(states()).not.toContain(UiStates.PASSKEY_OFFER);
  });

  it('ends with a sign-in by passkey after all', async () => {
    act(() => auth.markPasskeyRecovery());
    await signInByPasskey(ALICE_RECORDED);
    clearStates();
    await signInByCode(ALICE_RECORDED);
    expect(states()).not.toContain(UiStates.PASSKEY_OFFER);
  });

  it.each([
    ['resetUser', () => auth.resetUser()],
    ['switchAccount', () => auth.switchAccount()],
  ])('is dropped by %s', async (_, drop) => {
    act(() => auth.markPasskeyRecovery());
    act(() => drop());
    await signInByCode(ALICE_RECORDED);
    expect(states()).not.toContain(UiStates.PASSKEY_OFFER);
  });
});
