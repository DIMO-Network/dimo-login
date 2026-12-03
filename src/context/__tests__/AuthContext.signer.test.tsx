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

    /** ACCOUNTS_V2_SENDS on: a passkey sign-in opens an API-key session instead. */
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
vi.mock('../../services/accountsService', () => ({
  verifyOtp: async () => ({ credentialBundle: 'bundle' }),
}));
// The offers' screens, which a code sign-in loads before showing one.
vi.mock('../../screens', () => ({
  PasskeyOffer: { preload: vi.fn() },
  PhoneAdd: { preload: vi.fn() },
}));
vi.mock('../../services/v2/phone', () => ({ accountPhone: vi.fn() }));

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
  const { ApiKeyStamper } = await import('@turnkey/api-key-stamper');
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

const signInByCode = async (user: UserObject) => {
  act(() => auth.setUser(user));
  await act(() => auth.completeOTPLogin({ otpId: 'otp', otpCode: '123456' }));
};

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

describe('the stored wallet session after a passkey sign-in with ACCOUNTS_V2_SENDS on', () => {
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
  // accounts v2's code login answers for Bob's sub-org.
  const v2Login = vi.fn(
    async () =>
      new Response(
        JSON.stringify({
          subOrganizationId: 'sub-bob',
          walletAddress: '0xb0b',
          did: 'did:dimo:bob',
          credentialBundle: 'bundle',
          emailVerified: true,
        }),
        { status: 200 },
      ),
  );
  beforeEach(() => vi.stubGlobal('fetch', v2Login));
  afterEach(() => vi.unstubAllGlobals());

  it('opens the session on the sub-org accounts v2 answered and keeps the account', async () => {
    act(() =>
      auth.setUser({
        ...BOB,
        subOrganizationId: '',
        hasPasskey: true,
        walletAddress: null,
      }),
    );
    await act(() =>
      auth.completeOTPLogin({ otpId: 'code-1', otpCode: '123456', v2: true }),
    );
    const [url, init] = v2Login.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toMatch(/\/v2\/login\/email$/);
    const body = JSON.parse(String(init.body));
    expect(body).toMatchObject({ email: 'bob@x.co', codeId: 'code-1', code: '123456' });
    // The session key is this page's new one, uncompressed P-256.
    expect(body.sessionPublicKey).toMatch(/^04[0-9a-f]{128}$/);
    expect(storedUser()).toMatchObject({
      email: 'bob@x.co',
      subOrganizationId: 'sub-bob',
      hasPasskey: false,
    });
    expect(auth.jwt).not.toBe('');
  });
});

describe('the offers after a moved account’s code sign-in', () => {
  const FLAGS = [
    'REACT_APP_PASSKEY_OFFER',
    'REACT_APP_SMS_SIGN_IN',
    'REACT_APP_ACCOUNTS_V2_SENDS',
  ] as const;
  /** accounts v2's code login for Bob, with what it says of his passkeys. */
  const answers = (passkeys: Record<string, unknown>) =>
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              subOrganizationId: 'sub-bob',
              walletAddress: '0xb0b',
              did: 'did:dimo:bob',
              credentialBundle: 'bundle',
              emailVerified: true,
              ...passkeys,
            }),
            { status: 200 },
          ),
      ),
    );
  const states = () =>
    (
      vi.mocked(useUIManager).mock.results.at(-1)!.value.setUiState as Mock
    ).mock.calls.map(([state]) => state);
  const signInMoved = async () => {
    act(() => auth.setUser({ ...BOB, subOrganizationId: '', walletAddress: null }));
    await act(() =>
      auth.completeOTPLogin({ otpId: 'code-1', otpCode: '123456', v2: true }),
    );
  };

  beforeEach(() => {
    process.env.REACT_APP_PASSKEY_OFFER = 'true';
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
    FLAGS.forEach((flag) => delete process.env[flag]);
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
    answers({});
    await signInMoved();
    expect(states()).not.toContain(UiStates.PASSKEY_OFFER);
    expect(states().at(-1)).toBe('VEHICLE_MANAGER');
  });

  it('with the passkey offer shown, doesn’t offer a phone', async () => {
    process.env.REACT_APP_SMS_SIGN_IN = 'true';
    process.env.REACT_APP_ACCOUNTS_V2_SENDS = 'true';
    answers({ hasPasskey: false, credentialIds: [] });
    await signInMoved();
    expect(states().at(-1)).toBe(UiStates.PASSKEY_OFFER);
    expect(states()).not.toContain(UiStates.PHONE_ADD);
    expect(accountPhone).not.toHaveBeenCalled();
  });

  it('without a passkey offer, still offers a phone', async () => {
    process.env.REACT_APP_SMS_SIGN_IN = 'true';
    process.env.REACT_APP_ACCOUNTS_V2_SENDS = 'true';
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
    process.env.REACT_APP_PASSKEY_OFFER = 'true';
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
    delete process.env.REACT_APP_PASSKEY_OFFER;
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
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              subOrganizationId: 'sub-bob',
              walletAddress: '0xb0b',
              did: 'did:dimo:bob',
              credentialBundle: 'bundle',
              emailVerified: true,
              hasPasskey: true,
              credentialIds: ['cred-1'],
            }),
            { status: 200 },
          ),
      ),
    );
    // The passkey step had its sub-org; v1 refused the code, so it went to v2.
    act(() => auth.setUser(BOB));
    act(() => auth.markPasskeyRecovery());
    await act(() =>
      auth.completeOTPLogin({ otpId: 'code-1', otpCode: '123456', v2: true }),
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
