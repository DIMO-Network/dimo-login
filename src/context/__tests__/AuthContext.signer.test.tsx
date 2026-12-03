/* eslint-disable import/first -- vi.mock calls must precede the imports they mock */
/**
 * The page has one wallet signer, and the transactions SDK's KernelSigner keeps
 * the last account's sessions. These tests run the real sign-in steps
 * (signInSteps.authenticateUser) against a stand-in signer that keeps state the
 * way KernelSigner 0.4.1 does, so a sign-in that reuses another account's
 * session shows up as the wrong wallet or a rejected challenge.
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
}));
vi.mock('../../services/v2/phone', () => ({ accountPhone: vi.fn() }));
// A first sign-in on this browser tells the accounts API; not from these tests.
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
import { accountPhone } from '../../services/v2/phone';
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

const signInByPasskey = async (user: UserObject) => {
  act(() => auth.setUser(user));
  await act(() => auth.completePasskeyLogin());
};

/** accounts v2's code check and login for Bob; `login` adds to the login's answer. */
const v2CodeAnswers = (login: Record<string, unknown> = {}) =>
  vi.fn(async (url: string) =>
    url.endsWith('/v2/email-codes/verify')
      ? new Response(
          JSON.stringify({
            verificationToken: `${btoa('{}')}.${btoa(JSON.stringify({ id: 'tok-1', public_key: 'k' }))}.sig`,
          }),
          { status: 200 },
        )
      : new Response(
          JSON.stringify({
            subOrganizationId: 'sub-bob',
            walletAddress: '0xb0b',
            did: 'did:dimo:bob',
            session: 'session-jwt',
            emailVerified: true,
            ...login,
          }),
          { status: 200 },
        ),
  );

/**
 * Signs the account in with a code, as every code sign-in goes: accounts v2
 * answers for its sub-org with the passkeys it has on record for it.
 */
const signInByCode = async (user: UserObject) => {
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

// signInByCode stubs fetch with accounts v2's answers.
afterEach(() => vi.unstubAllGlobals());

beforeEach(() => {
  localStorage.clear();
  wallet.signer = new wallet.FakeKernelSigner();
  (useDevCredentials as Mock).mockReturnValue({
    clientId: '0xc',
    redirectUri: 'https://app.example/cb',
    utm: '',
  });
  (useUIManager as Mock).mockReturnValue({
    setUiState: vi.fn(),
    setError: vi.fn(),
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

describe('an account that moved to v2 signs in with a v2 code', () => {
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
    const calls = v2.mock.calls.map(([url, init]) => ({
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

describe('an account that hasn’t moved', () => {
  const calls = () =>
    (vi.mocked(fetch).mock.calls as [string, RequestInit][]).map(([url, init]) => ({
      url: url.replace(/^.*\/api\//, '/'),
      body: String(init.body),
    }));
  afterEach(() => vi.unstubAllGlobals());

  it('signs in with a v2 code: sealed, verified and signed, never through /auth/otp', async () => {
    await signInByCode(ALICE);

    expect(calls().map(({ url }) => url)).toEqual([
      '/v2/email-codes/verify',
      '/v2/login/email',
    ]);
    calls().forEach(({ body }) => expect(body).not.toContain('123456'));
    expect(
      JSON.parse(localStorage.getItem('turnkey_session_sub-alice') ?? 'null'),
    ).toMatchObject({ sessionType: 'otp_session', session: 'session-jwt' });
    expect(wallet.signer.activeAccount()).toBe('sub-alice');
    expect(auth.jwt).toBe(wallet.tokenFor(wallet.addressesOf('sub-alice').kernelAddress));
  });

  it('is offered a phone when it has none, as a moved account is', async () => {
    vi.mocked(PhoneAdd.preload).mockResolvedValue({} as never);
    vi.mocked(accountPhone).mockResolvedValue(null);
    await signInByCode(ALICE);
    const states = (
      vi.mocked(useUIManager).mock.results.at(-1)!.value.setUiState as Mock
    ).mock.calls.map(([state]) => state);
    expect(states.at(-1)).toBe(UiStates.PHONE_ADD);
  });
});

describe('the offers after a moved account’s code sign-in', () => {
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
    vi.mocked(accountPhone).mockResolvedValue(null);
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
    vi.mocked(accountPhone).mockResolvedValue('+15551234567');
    answers({});
    await signInMoved();
    expect(states()).not.toContain(UiStates.PASSKEY_OFFER);
    expect(states().at(-1)).toBe('VEHICLE_MANAGER');
  });

  it('with the passkey offer shown, doesn’t offer a phone', async () => {
    answers({ hasPasskey: false, credentialIds: [] });
    await signInMoved();
    expect(states().at(-1)).toBe(UiStates.PASSKEY_OFFER);
    expect(states()).not.toContain(UiStates.PHONE_ADD);
    expect(accountPhone).not.toHaveBeenCalled();
  });

  it('without a passkey offer, still offers a phone', async () => {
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

  it('a v1 account is offered a new passkey despite “Not now”', async () => {
    act(() => auth.markPasskeyRecovery());
    await signInByCode(ALICE_RECORDED);
    expect(offered()).toBe(true);
  });

  it('a moved account is offered a new passkey despite “Not now”', async () => {
    vi.stubGlobal(
      'fetch',
      v2CodeAnswers({ hasPasskey: true, credentialIds: ['cred-1'] }),
    );
    // The passkey step had its sub-org; v1 refused the code, so it went to v2.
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
