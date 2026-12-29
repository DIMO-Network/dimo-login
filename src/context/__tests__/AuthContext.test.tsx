import type { Mock } from 'vitest';
import React from 'react';
import { act, render, renderHook } from '@testing-library/react';
import { captureException } from '@sentry/react';

import { AuthProvider, useAuthContext } from '../AuthContext';
import { useDevCredentials } from '../DevCredentialsContext';
import { useUIManager } from '../UIManagerContext';
import {
  loadSignInSteps,
  signInStepsWithSigner,
  type SignInSteps,
} from '../../services/walletLoader';
import { NoAccountForEmailError, v2CodeSession } from '../../services/v2/codeSignIn';
import { PasskeyOffer, PhoneFinish } from '../../screens';
import { shouldOfferPasskey } from '../../services/passkeyOffer';
import { phoneCodeSession } from '../../services/v2/phoneCode';
import type { PhoneCodeProof } from '@dimo-network/transactions/accounts';
import { usePhoneProof } from '../../hooks/usePhoneProof';
import { sendSignInNotice } from '../../services/signInNotice';
import { UiStates } from '../../enums';

vi.mock('@sentry/react', () => ({ captureException: vi.fn() }));
vi.mock('../DevCredentialsContext', () => ({ useDevCredentials: vi.fn() }));
vi.mock('../UIManagerContext', () => ({ useUIManager: vi.fn() }));
vi.mock('../../services/walletLoader', () => ({
  signInStepsWithSigner: vi.fn(),
  loadSignInSteps: vi.fn(),
}));
// The passkey offer's screen, which a code sign-in loads before showing it.
vi.mock('../../screens', () => ({
  PasskeyOffer: { preload: vi.fn() },
  PhoneFinish: { preload: vi.fn() },
}));
vi.mock('../../services/passkeyOffer', () => ({ shouldOfferPasskey: vi.fn() }));
vi.mock('../../services/signInNotice', () => ({ sendSignInNotice: vi.fn() }));
// The v2 code sign-in, whose sealing and signing these fake steps can't do
// (AuthContext.signer.test runs it for real).
vi.mock('../../services/v2/codeSignIn', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/v2/codeSignIn')>()),
  v2CodeSession: vi.fn(),
}));
vi.mock('../../services/v2/phoneCode', () => ({ phoneCodeSession: vi.fn() }));
// AuthContext.signer.test decides on the phone offer for real.
const mockDecidePhone = vi.hoisted(() => vi.fn());
vi.mock('../../hooks/usePasskeyOfferGate', async (importOriginal) => {
  const { usePasskeyOfferGate } =
    await importOriginal<typeof import('../../hooks/usePasskeyOfferGate')>();
  return {
    usePasskeyOfferGate: (setUiState: Parameters<typeof usePasskeyOfferGate>[0]) => {
      const gate = usePasskeyOfferGate(setUiState);
      return { ...gate, decidePhone: (account: never) => mockDecidePhone(account) };
    },
  };
});

const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((settle) => {
    resolve = settle;
  });
  return { promise, resolve };
};

/** Sentry got one fixed error: nothing of the rejected error's message (a stored key). */
const expectFixedReport = () => {
  expect(captureException).toHaveBeenCalledTimes(1);
  const reported = (captureException as Mock).mock.calls[0][0] as Error;
  expect(reported).toBeInstanceOf(Error);
  expect(reported.message).toBe('Stored wallet session could not be used');
  expect(reported.message).not.toContain('deadbeef-secret');
};

/** The number held, as any screen sees it. */
const phoneProof = () => renderHook(() => usePhoneProof()).result.current;
let auth: ReturnType<typeof useAuthContext>;
const Probe = () => {
  auth = useAuthContext();
  return null;
};

const renderProvider = () =>
  render(
    <AuthProvider>
      <Probe />
    </AuthProvider>,
  );

const signInAs = (subOrganizationId: string) =>
  act(() => auth.setUser({ ...auth.user, subOrganizationId }));

const b64 = (value: object) => btoa(JSON.stringify(value));
const JWT = `${b64({ alg: 'none' })}.${b64({ exp: Math.floor(Date.now() / 1000) + 7200 })}.sig`;

/** GET /v2/me's answer for an account, deployed unless it says otherwise. */
const meFor = (subOrganizationId: string, extra: Record<string, unknown> = {}) => ({
  did: null,
  email: `${subOrganizationId}@x.co`,
  emailVerified: true,
  subOrganizationId,
  walletAddress: '0x0000000000000000000000000000000000000001',
  smartAccount: {
    address: '0x0000000000000000000000000000000000000002',
    chain: 'POLYGON' as const,
  } as { address: string; chain: 'POLYGON' } | null,
  hasPasskey: true,
  credentialIds: ['cred-1'],
  hasPhone: false,
  phone: null,
  ...extra,
});
/** A passkey session STAMP_LOGIN opened: its key, which only this page holds, and its JWT. */
const PASSKEY_SESSION = {
  key: { privateKey: 'passkey-priv', publicKey: 'passkey-pub' },
  session: 'passkey-jwt',
};

/** Fake sign-in steps; the kernel signer is the given object over sensible defaults. */
const stepsWith = (
  kernelSigner: Record<string, unknown> = {},
  overrides: Record<string, unknown> = {},
) =>
  ({
    getKernelSigner: () => ({
      resetClient: vi.fn(),
      hasActiveSession: () => false,
      openSessionWithApiStamper: vi.fn().mockResolvedValue(undefined),
      passkeySessionClient: { expires: Date.now() + 60_000 },
      ...kernelSigner,
    }),
    getApiKeyStamper: vi.fn(() => ({ stamp: 'api' })),
    getSessionKeyStamper: vi.fn(() => ({ stamp: 'api' })),
    initializePasskey: vi.fn().mockResolvedValue(undefined),
    passkeySessionEndsSoon: () => false,
    authenticateUser: vi.fn().mockResolvedValue({
      accessToken: JWT,
      walletAddress: '0xw',
      smartContractAddress: '0xs',
      turnkeySessionExpiration: Date.now() + 60_000,
    }),
    passkeyStamper: { stamp: 'passkey' },
    // accounts v2 and Turnkey (accountSession), answering for the expected account.
    readAccount: vi.fn(async () => meFor('sub-a')),
    ensureDeployed: vi.fn().mockResolvedValue(undefined),
    startPasskeySession: vi.fn(() => ({
      picked: Promise.resolve(),
      session: Promise.resolve(PASSKEY_SESSION),
    })),
    passkeyAccount: vi.fn(
      async (_session: string, expected: { subOrganizationId?: string } = {}) =>
        meFor(expected.subOrganizationId ?? 'sub-a'),
    ),
    getKeyPairStamper: vi.fn(() => ({ stamp: 'passkey-key' })),
    ...overrides,
  }) as unknown as SignInSteps;

let setUiState: Mock;
let setError: Mock;
let setComponentData: Mock;
let signer: ReturnType<typeof deferred<SignInSteps>>;

/** What a code sign-in's v2 session gives, for the account it was asked for. */
const CODE_SESSION = {
  sessionType: 'otp_session',
  privateKey: 'v2-priv',
  publicKey: 'v2-pub',
  session: 'session-jwt',
} as const;
const CODE = { otpId: 'code-1', otpCode: '123456', encryptionTarget: 'target-1' };

beforeEach(() => {
  // The Vitest config (mockReset) resets mock implementations before each test.
  vi.mocked(v2CodeSession).mockImplementation(async (user) => ({
    account: { ...user },
    stamper: { stamp: 'v2-key' } as never,
    session: CODE_SESSION,
  }));
  localStorage.clear();
  setUiState = vi.fn();
  setError = vi.fn();
  setComponentData = vi.fn();
  signer = deferred<SignInSteps>();
  (useDevCredentials as Mock).mockReturnValue({
    clientId: '0xc',
    redirectUri: 'https://app.example/cb',
    utm: '',
  });
  (useUIManager as Mock).mockReturnValue({
    setUiState,
    setError,
    setComponentData,
    entryState: 'EMAIL_INPUT',
  });
  (signInStepsWithSigner as Mock).mockReturnValue(signer.promise);
});

describe('AuthContext validateSession', () => {
  it('validateSession waits for the kernel signer before checking the session', async () => {
    localStorage.setItem(
      'turnkey_session_sub',
      JSON.stringify({ sessionType: 'passkey', expiresAt: Date.now() + 60_000 }),
    );
    renderProvider();
    signInAs('sub');
    const getKernelSigner = vi.fn(() => ({
      subOrganizationId: 'sub',
      hasActiveSession: () => true,
    }));

    let settled = false;
    const validated = auth.validateSession().finally(() => {
      settled = true;
    });
    await Promise.resolve();
    expect(getKernelSigner).not.toHaveBeenCalled();
    expect(settled).toBe(false);

    signer.resolve({
      getKernelSigner,
      passkeySessionEndsSoon: () => false,
    } as unknown as SignInSteps);

    await expect(validated).resolves.toBe(true);
    expect(getKernelSigner).toHaveBeenCalled();
  });

  it('validateSession sends a user with no session to the email screen without loading the wallet', async () => {
    renderProvider();
    signInAs('sub');

    await expect(auth.validateSession()).resolves.toBeNull();

    expect(setUiState).toHaveBeenCalledWith(UiStates.EMAIL_INPUT);
    expect(signInStepsWithSigner).not.toHaveBeenCalled();
  });

  it('validateSession tells every caller waiting on it before it leaves for sign-in', async () => {
    localStorage.setItem(
      'turnkey_session_sub',
      JSON.stringify({ sessionType: 'api_key', expiresAt: Date.now() - 1 }),
    );
    renderProvider();
    signInAs('sub');
    const told: string[] = [];
    setUiState.mockImplementation(() => told.push('left'));
    const checks = ['first', 'second'].map((who) =>
      auth.validateSession(() => told.push(who)),
    );
    signer.resolve({
      getKernelSigner: () => ({
        subOrganizationId: 'sub',
        hasActiveSession: () => false,
      }),
      passkeySessionEndsSoon: () => false,
    } as unknown as SignInSteps);

    await expect(Promise.all(checks)).resolves.toEqual([null, null]);
    expect(told).toEqual(['first', 'second', 'left']);
  });

  it('validateSession sends a user without a subOrganizationId to the email screen, without throwing', async () => {
    renderProvider();
    signInAs(undefined as unknown as string);

    await expect(auth.validateSession()).resolves.toBeNull();

    expect(setUiState).toHaveBeenCalledWith(UiStates.EMAIL_INPUT);
    expect(signInStepsWithSigner).not.toHaveBeenCalled();
  });
});

describe('AuthContext per-account wallet sessions', () => {
  const apiKeySession = (expiresAt = Date.now() + 60_000) =>
    JSON.stringify({
      sessionType: 'api_key',
      embeddedKey: 'k',
      credentialBundle: 'b',
      expiresAt,
    });

  it('validateSession uses the signed-in account’s wallet session, not another account’s', async () => {
    localStorage.setItem(
      'turnkey_session_sub-b',
      JSON.stringify({ sessionType: 'passkey', expiresAt: Date.now() + 60_000 }),
    );
    renderProvider();
    signInAs('sub-a');
    signer.resolve(stepsWith({ hasActiveSession: () => false }));
    await expect(auth.validateSession()).resolves.toBeNull();
    expect(setUiState).toHaveBeenCalledWith(UiStates.EMAIL_INPUT);
  });

  it('asks for a code again when the stored key was revoked elsewhere', async () => {
    localStorage.setItem('turnkey_session_sub-a', apiKeySession());
    renderProvider();
    signInAs('sub-a');
    signer.resolve(
      stepsWith({
        hasActiveSession: () => false,
        openSessionWithApiStamper: vi
          .fn()
          .mockRejectedValue(new Error('invalid hex string: "deadbeef-secret"')),
      }),
    );
    await expect(auth.validateSession()).resolves.toBeNull();
    expect(setUiState).toHaveBeenCalledWith(UiStates.OTP_INPUT);
    expect(localStorage.getItem('turnkey_session_sub-a')).toBeNull();
    expectFixedReport();
  });

  it('asks for a code again when the stored key can’t be decrypted', async () => {
    localStorage.setItem('turnkey_session_sub-a', apiKeySession());
    renderProvider();
    signInAs('sub-a');
    const undecryptable = new Error('invalid hex string: "deadbeef-secret"');
    signer.resolve(
      stepsWith(
        {},
        {
          getSessionKeyStamper: vi.fn(() => {
            throw undecryptable;
          }),
        },
      ),
    );
    await expect(auth.validateSession()).resolves.toBeNull();
    expect(setUiState).toHaveBeenCalledWith(UiStates.OTP_INPUT);
    expect(localStorage.getItem('turnkey_session_sub-a')).toBeNull();
    expectFixedReport();
  });

  it('resumeAccount falls back when the stored key can’t be decrypted', async () => {
    localStorage.setItem('turnkey_session_sub-a', apiKeySession());
    renderProvider();
    signer.resolve(
      stepsWith(
        {},
        {
          getSessionKeyStamper: vi.fn(() => {
            throw new Error('bad bundle');
          }),
        },
      ),
    );
    await expect(
      auth.resumeAccount({
        email: 'alice@x.co',
        subOrganizationId: 'sub-a',
        lastUsedAt: 1,
      }),
    ).resolves.toBe(false);
    expect(localStorage.getItem('turnkey_session_sub-a')).toBeNull();
  });

  it('validateSession with the wallet session gone sends the user to sign in without loading the wallet', async () => {
    renderProvider();
    signInAs('sub-a');
    await expect(auth.validateSession()).resolves.toBeNull();
    expect(setUiState).toHaveBeenCalledWith(UiStates.EMAIL_INPUT);
    expect(signInStepsWithSigner).not.toHaveBeenCalled();
  });

  it('resumeAccount signs in as the clicked account, not the one signed in before', async () => {
    localStorage.setItem('turnkey_session_sub-a', apiKeySession());
    renderProvider();
    signInAs('sub-b');
    signer.resolve(stepsWith());
    await act(async () => {
      await auth.resumeAccount({
        email: 'alice@x.co',
        subOrganizationId: 'sub-a',
        lastUsedAt: 1,
      });
    });
    expect(auth.user.subOrganizationId).toBe('sub-a');
    expect(JSON.parse(localStorage.getItem('user_data_0xc') ?? '{}').email).toBe(
      'alice@x.co',
    );
    expect(JSON.parse(localStorage.getItem('dimo_accounts') ?? '[]')[0].email).toBe(
      'alice@x.co',
    );
  });

  it('resumeAccount keeps the wallet session when a step after sign-in throws', async () => {
    localStorage.setItem('turnkey_session_sub-a', apiKeySession());
    renderProvider();
    signer.resolve(stepsWith());
    setUiState.mockImplementation(() => {
      throw new Error('ui broke');
    });
    // The entry state is EMAIL_INPUT with no consent screen needed, so sending to the app
    // ends in setUiState(SUCCESS).
    await expect(
      act(() =>
        auth.resumeAccount({
          email: 'alice@x.co',
          subOrganizationId: 'sub-a',
          lastUsedAt: 1,
        }),
      ),
    ).rejects.toThrow();
    expect(localStorage.getItem('turnkey_session_sub-a')).not.toBeNull();
  });

  it('a cancelled passkey prompt still propagates', async () => {
    localStorage.setItem(
      'turnkey_session_sub-a',
      JSON.stringify({ sessionType: 'passkey', expiresAt: Date.now() + 60_000 }),
    );
    renderProvider();
    signInAs('sub-a');
    signer.resolve(
      stepsWith(
        {},
        { initializePasskey: vi.fn().mockRejectedValue(new Error('cancelled')) },
      ),
    );
    await expect(auth.validateSession()).rejects.toThrow('cancelled');
    expect(localStorage.getItem('turnkey_session_sub-a')).not.toBeNull();
  });

  it('prompt=login never resumes silently', async () => {
    (useDevCredentials as Mock).mockReturnValue({
      clientId: '0xc',
      redirectUri: 'https://app.example/cb',
      utm: '',
      prompt: 'login',
    });
    localStorage.setItem('turnkey_session_sub-a', apiKeySession());
    renderProvider();
    const authenticateUser = vi.fn();
    signer.resolve(stepsWith({}, { authenticateUser }));
    await expect(
      auth.resumeAccount({
        email: 'alice@x.co',
        subOrganizationId: 'sub-a',
        lastUsedAt: 1,
      }),
    ).resolves.toBe(false);
    expect(authenticateUser).not.toHaveBeenCalled();
    expect(localStorage.getItem('turnkey_session_sub-a')).not.toBeNull();
  });

  it('holds what the app asked for until someone signs in on the page', () => {
    (useDevCredentials as Mock).mockReturnValue({
      clientId: '0xc',
      redirectUri: 'https://app.example/cb',
      utm: '',
      prompt: 'select_account',
      loginHint: 'bob@x.co',
    });
    renderProvider();
    expect(auth.accountRequest).toEqual({
      prompt: 'select_account',
      loginHint: 'bob@x.co',
    });

    // A cached session used at the start is a sign-in on this page too.
    act(() => auth.setJwt(JWT));
    expect(auth.accountRequest).toEqual({});
  });

  it('after a sign-in on the page, prompt=login no longer stops a silent resume, even after switchAccount', async () => {
    (useDevCredentials as Mock).mockReturnValue({
      clientId: '0xc',
      redirectUri: 'https://app.example/cb',
      utm: '',
      prompt: 'login',
      loginHint: 'bob@x.co',
    });
    const alice = { email: 'alice@x.co', subOrganizationId: 'sub-a', lastUsedAt: 1 };
    // Remembered, so Bob's sign-in keeps her wallet session.
    localStorage.setItem('dimo_accounts', JSON.stringify([alice]));
    localStorage.setItem('turnkey_session_sub-a', apiKeySession());
    renderProvider();
    const authenticateUser = vi.fn().mockResolvedValue({
      accessToken: JWT,
      walletAddress: '0xw',
      smartContractAddress: '0xs',
      turnkeySessionExpiration: Date.now() + 60_000,
    });
    signer.resolve(stepsWith({}, { authenticateUser }));
    await expect(auth.resumeAccount(alice)).resolves.toBe(false);

    // Bob signs in with his passkey, then picks "Use another account".
    act(() =>
      auth.setUser({ ...auth.user, email: 'bob@x.co', subOrganizationId: 'sub-b' }),
    );
    await act(() => auth.completePasskeyLogin());
    act(() => auth.switchAccount());
    expect(auth.jwt).toBe('');
    expect(auth.accountRequest).toEqual({});

    let resumed: boolean | undefined;
    await act(async () => {
      resumed = await auth.resumeAccount(alice);
    });
    expect(resumed).toBe(true);
    expect(authenticateUser).toHaveBeenLastCalledWith(
      '0xc',
      'https://app.example/cb',
      'sub-a',
      expect.anything(),
      {},
    );
    // Bob's was a passkey session's key, which his passkey renews.
    expect(authenticateUser).toHaveBeenCalledWith(
      '0xc',
      'https://app.example/cb',
      'sub-b',
      { stamp: 'passkey-key' },
      { passkeySub: 'sub-b', jwt: 'passkey-jwt' },
    );
  });

  it('resumeAccount signs in silently with a live email-code session', async () => {
    localStorage.setItem('turnkey_session_sub-a', apiKeySession());
    renderProvider();
    const authenticateUser = vi.fn().mockResolvedValue({
      accessToken: JWT,
      walletAddress: '0xw',
      smartContractAddress: '0xs',
      turnkeySessionExpiration: Date.now() + 60_000,
    });
    signer.resolve(stepsWith({}, { authenticateUser }));
    let resumed: boolean | undefined;
    await act(async () => {
      resumed = await auth.resumeAccount({
        email: 'alice@x.co',
        subOrganizationId: 'sub-a',
        lastUsedAt: 1,
      });
    });
    expect(resumed).toBe(true);
    expect(authenticateUser).toHaveBeenCalledWith(
      '0xc',
      'https://app.example/cb',
      'sub-a',
      expect.anything(),
      {},
    );
    expect(auth.user.email).toBe('alice@x.co');
    expect(auth.user.subOrganizationId).toBe('sub-a');
    expect(auth.jwt).toBe(JWT);
    expect(JSON.parse(localStorage.getItem('user_data_0xc') ?? '{}').email).toBe(
      'alice@x.co',
    );
    expect(JSON.parse(localStorage.getItem('dimo_accounts') ?? '[]')[0].email).toBe(
      'alice@x.co',
    );
  });

  it('resumeAccount signs in silently with a live v2 code session, with its own key', async () => {
    // Turnkey's session token ends before the signer would count it ending.
    const tokenEnds = Math.floor(Date.now() / 1000) + 30;
    const session = `${b64({ alg: 'ES256' })}.${b64({ exp: tokenEnds })}.sig`;
    const stored = {
      sessionType: 'otp_session',
      privateKey: 'v2-priv',
      publicKey: 'v2-pub',
      session,
      expiresAt: Date.now() + 60_000,
    };
    localStorage.setItem('turnkey_session_sub-a', JSON.stringify(stored));
    renderProvider();
    const getSessionKeyStamper = vi.fn(() => ({ stamp: 'v2-key' }));
    const authenticateUser = vi.fn().mockResolvedValue({
      accessToken: JWT,
      walletAddress: '0xw',
      smartContractAddress: '0xs',
      turnkeySessionExpiration: Date.now() + 60_000,
    });
    signer.resolve(stepsWith({}, { authenticateUser, getSessionKeyStamper }));
    let resumed: boolean | undefined;
    await act(async () => {
      resumed = await auth.resumeAccount({
        email: 'alice@x.co',
        subOrganizationId: 'sub-a',
        lastUsedAt: 1,
      });
    });
    expect(resumed).toBe(true);
    expect(getSessionKeyStamper).toHaveBeenCalledWith(
      expect.objectContaining({
        sessionType: 'otp_session',
        privateKey: 'v2-priv',
        publicKey: 'v2-pub',
      }),
    );
    expect(authenticateUser).toHaveBeenCalledWith(
      '0xc',
      'https://app.example/cb',
      'sub-a',
      { stamp: 'v2-key' },
      { jwt: session },
    );
    expect(auth.jwt).toBe(JWT);
    // Still the v2 session, now ending when its token does.
    expect(JSON.parse(localStorage.getItem('turnkey_session_sub-a')!)).toEqual({
      ...stored,
      expiresAt: tokenEnds * 1000,
    });
  });

  it('resumeAccount clears the session and returns false when sign-in throws', async () => {
    localStorage.setItem('turnkey_session_sub-a', apiKeySession());
    renderProvider();
    signer.resolve(
      stepsWith(
        {},
        {
          authenticateUser: vi
            .fn()
            .mockRejectedValue(new Error('invalid hex string: "deadbeef-secret"')),
        },
      ),
    );
    await expect(
      auth.resumeAccount({
        email: 'alice@x.co',
        subOrganizationId: 'sub-a',
        lastUsedAt: 1,
      }),
    ).resolves.toBe(false);
    expect(localStorage.getItem('turnkey_session_sub-a')).toBeNull();
    expectFixedReport();
  });

  it.each([
    ['a passkey session', { sessionType: 'passkey', expiresAt: Date.now() + 60_000 }],
    [
      'an expired key',
      {
        sessionType: 'api_key',
        embeddedKey: 'k',
        credentialBundle: 'b',
        expiresAt: Date.now() - 1,
      },
    ],
    [
      'an expired v2 key',
      {
        sessionType: 'otp_session',
        privateKey: 'v2-priv',
        publicKey: 'v2-pub',
        session: 'session-jwt',
        expiresAt: Date.now() - 1,
      },
    ],
    ['no session', null],
  ])('resumeAccount leaves %s to the passkey or code step', async (_, session) => {
    if (session) localStorage.setItem('turnkey_session_sub-a', JSON.stringify(session));
    renderProvider();
    await expect(
      auth.resumeAccount({
        email: 'alice@x.co',
        subOrganizationId: 'sub-a',
        lastUsedAt: 1,
      }),
    ).resolves.toBe(false);
    expect(signInStepsWithSigner).not.toHaveBeenCalled();
  });

  it('switchAccount signs this app out and opens sign-in, keeping the wallet session', () => {
    localStorage.setItem(
      'turnkey_session_sub-a',
      JSON.stringify({ sessionType: 'passkey', expiresAt: 9 }),
    );
    localStorage.setItem('user_data_0xc', JSON.stringify({ email: 'alice@x.co' }));
    renderProvider();
    signInAs('sub-a');
    act(() => auth.switchAccount());
    expect(localStorage.getItem('user_data_0xc')).toBeNull();
    expect(localStorage.getItem('turnkey_session_sub-a')).not.toBeNull();
    expect(auth.user.subOrganizationId).toBe('');
    expect(setUiState).toHaveBeenCalledWith(UiStates.EMAIL_INPUT);
    expect(setError).toHaveBeenCalledWith(null);
  });

  it('after switchAccount, signing in as another account returns to the requested screen as that account', async () => {
    (useUIManager as Mock).mockReturnValue({
      setUiState,
      setError,
      setComponentData,
      entryState: 'VEHICLE_MANAGER',
    });
    localStorage.setItem('turnkey_session_sub-b', apiKeySession());
    renderProvider();
    signInAs('sub-a');
    act(() => auth.switchAccount());
    expect(setUiState).toHaveBeenLastCalledWith(UiStates.EMAIL_INPUT);

    signer.resolve(
      stepsWith(
        {},
        {
          authenticateUser: vi.fn().mockResolvedValue({
            accessToken: JWT,
            walletAddress: '0xbob',
            smartContractAddress: '0xbobsc',
            turnkeySessionExpiration: Date.now() + 60_000,
          }),
        },
      ),
    );
    await act(async () => {
      await auth.resumeAccount({
        email: 'bob@x.co',
        subOrganizationId: 'sub-b',
        lastUsedAt: 1,
      });
    });

    expect(setUiState).toHaveBeenLastCalledWith(UiStates.VEHICLE_MANAGER);
    expect(auth.user.email).toBe('bob@x.co');
    expect(auth.user.smartContractAddress).toBe('0xbobsc');
    expect(auth.jwt).toBe(JWT);
  });
});

describe('AuthContext sign-up', () => {
  it('a proven code for an email with no account goes on to sign-up, signing nothing in', async () => {
    renderProvider();
    act(() => auth.setUser({ ...auth.user, email: 'new@x.co' }));
    const steps = stepsWith();
    signer.resolve(steps);
    vi.mocked(v2CodeSession).mockRejectedValue(new NoAccountForEmailError());

    await act(() => auth.completeOTPLogin(CODE));

    expect(auth.signUpDraft).toEqual({ email: 'new@x.co', codeId: 'code-1' });
    expect(setUiState).toHaveBeenCalledWith(UiStates.PASSKEY_GENERATOR, {
      setBack: true,
    });
    expect(steps.authenticateUser).not.toHaveBeenCalled();
    expect(steps.readAccount).not.toHaveBeenCalled();
    expect(auth.jwt).toBe('');
  });

  it('a sign-up signs in with the new account’s session: deployed first, its key kept in memory', async () => {
    const created = {
      account: { ...meFor('sub-new'), email: 'new@x.co', smartAccount: null },
      key: { privateKey: 'new-priv', publicKey: 'new-pub' },
      session: 'new-jwt',
    };
    const steps = stepsWith(
      {},
      {
        createPasskey: vi.fn().mockResolvedValue([{ credentialId: 'c' }, 'ch']),
        signUpWithProvenCode: vi.fn().mockResolvedValue(created),
      },
    );
    vi.mocked(loadSignInSteps).mockResolvedValue(steps);
    (useUIManager as Mock).mockReturnValue({
      setUiState,
      setError,
      setComponentData,
      entryState: 'VEHICLE_MANAGER',
    });
    renderProvider();
    signer.resolve(steps);
    act(() => auth.signUp.begin('new@x.co', 'code-1'));

    await act(() => auth.signUp.finish());

    expect(steps.ensureDeployed).toHaveBeenCalledWith('new-jwt', created.account);
    expect(vi.mocked(steps.ensureDeployed).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(steps.authenticateUser).mock.invocationCallOrder[0],
    );
    expect(steps.getKeyPairStamper).toHaveBeenCalledWith(created.key);
    expect(steps.authenticateUser).toHaveBeenCalledWith(
      '0xc',
      'https://app.example/cb',
      'sub-new',
      { stamp: 'passkey-key' },
      { passkeySub: 'sub-new', jwt: 'new-jwt' },
    );
    expect(auth.user).toMatchObject({ email: 'new@x.co', hasPasskey: true });
    // Stored as the passkey marker: the sign-up's key never reaches storage.
    expect(JSON.parse(localStorage.getItem('turnkey_session_sub-new')!)).toEqual({
      sessionType: 'passkey',
      expiresAt: expect.any(Number),
    });
    expect(JSON.stringify({ ...localStorage })).not.toContain('new-priv');
    expect(sendSignInNotice).toHaveBeenCalledWith('new-jwt');
    expect(setUiState).toHaveBeenLastCalledWith(UiStates.VEHICLE_MANAGER);
    expect(auth.signUpDraft).toBeNull();
  });

  it('resetUser also drops the sign-up in progress', () => {
    renderProvider();
    act(() => auth.signUp.begin('a@b.co', 'code-1'));
    act(() => auth.resetUser());
    expect(auth.signUpDraft).toBeNull();
  });

  it('openEmailForm drops the relay sign-up and opens the email form once', () => {
    renderProvider();
    act(() => auth.signUp.begin('x7k2@privaterelay.appleid.com', 'code-1'));
    expect(auth.emailFormIntent).toBe(false);
    act(() => auth.openEmailForm());
    expect(auth.signUpDraft).toBeNull();
    expect(auth.user.email).toBe('');
    expect(setError).toHaveBeenCalledWith(null);
    expect(setUiState).toHaveBeenLastCalledWith(UiStates.EMAIL_INPUT);
    expect(auth.emailFormIntent).toBe(true);
    act(() => auth.clearEmailFormIntent());
    expect(auth.emailFormIntent).toBe(false);
  });
});

describe('AuthContext passkey offer', () => {
  const ALICE = {
    email: 'alice@x.co',
    subOrganizationId: 'sub-a',
    hasPasskey: true,
    walletAddress: null,
    smartContractAddress: null,
    emailVerified: true,
    credentialIds: ['cred-1'],
  };
  const offerSteps = (offer: boolean) => {
    vi.mocked(shouldOfferPasskey).mockResolvedValue(offer);
    return stepsWith(
      {},
      {
        generateP256KeyPair: () => ({ publicKeyUncompressed: 'pub', privateKey: 'priv' }),
      },
    );
  };

  beforeEach(() => {
    (useUIManager as Mock).mockReturnValue({
      setUiState,
      setError,
      setComponentData,
      entryState: 'VEHICLE_MANAGER',
    });
    vi.mocked(PasskeyOffer.preload).mockResolvedValue({} as never);
  });

  const signInByCode = async (steps: SignInSteps) => {
    renderProvider();
    act(() => auth.setUser(ALICE));
    signer.resolve(steps);
    await act(() => auth.completeOTPLogin(CODE));
  };

  it('signs in with a v2 code and its target, then reads the account with that session, and nothing of v1', async () => {
    const steps = offerSteps(false);
    await signInByCode(steps);

    expect(v2CodeSession).toHaveBeenCalledWith(
      expect.objectContaining({ email: 'alice@x.co', subOrganizationId: 'sub-a' }),
      CODE,
      steps,
      undefined,
    );
    expect(steps.readAccount).toHaveBeenCalledWith('session-jwt', undefined);
    expect(steps.ensureDeployed).toHaveBeenCalledWith(
      'session-jwt',
      meFor('sub-a'),
      undefined,
    );
    expect(steps.authenticateUser).toHaveBeenCalledWith(
      '0xc',
      'https://app.example/cb',
      'sub-a',
      { stamp: 'v2-key' },
      { jwt: 'session-jwt' },
    );
    expect(JSON.parse(localStorage.getItem('turnkey_session_sub-a')!)).toMatchObject(
      CODE_SESSION,
    );
  });

  it('an account that isn’t deployed is deployed before the wallet signs anything', async () => {
    const steps = offerSteps(false);
    vi.mocked(steps.readAccount).mockResolvedValue(
      meFor('sub-a', { smartAccount: null }),
    );
    await signInByCode(steps);
    expect(steps.ensureDeployed).toHaveBeenCalledWith(
      'session-jwt',
      meFor('sub-a', { smartAccount: null }),
      undefined,
    );
    expect(vi.mocked(steps.ensureDeployed).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(steps.authenticateUser).mock.invocationCallOrder[0],
    );
  });

  it('a failed deploy signs nothing in; Verify again retries with the same session, no second code check', async () => {
    const steps = offerSteps(false);
    vi.mocked(steps.ensureDeployed).mockRejectedValueOnce(
      Object.assign(new Error('x'), { name: 'AccountNotDeployedError' }),
    );
    renderProvider();
    act(() => auth.setUser(ALICE));
    signer.resolve(steps);
    await act(async () => {
      await expect(auth.completeOTPLogin(CODE)).rejects.toMatchObject({
        name: 'AccountNotDeployedError',
      });
    });
    expect(steps.authenticateUser).not.toHaveBeenCalled();
    expect(localStorage.getItem('turnkey_session_sub-a')).toBeNull();
    expect(auth.jwt).toBe('');

    await act(() => auth.completeOTPLogin(CODE));
    expect(v2CodeSession).toHaveBeenCalledTimes(1);
    expect(steps.ensureDeployed).toHaveBeenCalledTimes(2);
    expect(auth.jwt).toBe(JWT);

    // Done: the next code is checked again.
    await act(() => auth.completeOTPLogin(CODE));
    expect(v2CodeSession).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['the code is checked', () => vi.mocked(v2CodeSession)],
    ['the account is read', (steps: SignInSteps) => vi.mocked(steps.readAccount)],
    ['it is deployed', (steps: SignInSteps) => vi.mocked(steps.ensureDeployed)],
    ['the wallet opens', (steps: SignInSteps) => vi.mocked(steps.authenticateUser)],
    ['the offer is decided', () => vi.mocked(shouldOfferPasskey)],
  ] as [string, (steps: SignInSteps) => Mock][])(
    'a code left while %s signs nobody in, however it turns out',
    async (_, slowStep) => {
      const steps = offerSteps(false);
      const slow = slowStep(steps);
      const works = slow.getMockImplementation() ?? (() => undefined);
      let answer = () => {};
      slow.mockImplementationOnce(async (...args: unknown[]) => {
        await new Promise<void>((resolve) => (answer = resolve));
        return works(...args);
      });
      renderProvider();
      act(() => auth.setUser(ALICE));
      signer.resolve(steps);
      const leaving = new AbortController();
      let outcome: unknown;
      await act(async () => {
        auth.completeOTPLogin(CODE, leaving.signal).catch((error) => (outcome = error));
      });
      await vi.waitFor(() => expect(slow).toHaveBeenCalled());

      leaving.abort();
      act(() => auth.resetUser());
      await act(async () => answer());
      await vi.waitFor(() => expect(outcome).toMatchObject({ name: 'AbortError' }));
      expect(auth.jwt).toBe('');
      expect(auth.user.email).toBe('');
      expect(setUiState).not.toHaveBeenCalled();
      expect(localStorage.getItem('user_data_0xc')).toBeNull();
      expect(sendSignInNotice).not.toHaveBeenCalled();
    },
  );

  it('a code for no account, left meanwhile, starts no sign-up', async () => {
    const leaving = new AbortController();
    renderProvider();
    act(() => auth.setUser(ALICE));
    signer.resolve(offerSteps(false));
    vi.mocked(v2CodeSession).mockImplementationOnce(async () => {
      leaving.abort();
      throw new NoAccountForEmailError();
    });
    await act(async () => {
      await expect(auth.completeOTPLogin(CODE, leaving.signal)).rejects.toMatchObject({
        name: 'AbortError',
      });
    });
    expect(auth.signUpDraft).toBeNull();
    expect(setUiState).not.toHaveBeenCalled();
  });

  it('after a code texted instead of emailed, accounts tells the account itself', async () => {
    renderProvider();
    act(() => auth.setUser(ALICE));
    signer.resolve(offerSteps(false));
    await act(() => auth.completeOTPLogin({ ...CODE, texted: true }));
    expect(auth.jwt).toBe(JWT);
    expect(v2CodeSession).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ texted: true }),
      expect.anything(),
      undefined,
    );
    expect(sendSignInNotice).not.toHaveBeenCalled();
  });

  it('after a code sign-in, offers a passkey before going on, and goes on once', async () => {
    await signInByCode(offerSteps(true));

    // An ordinary code sign-in: "Not now" holds.
    expect(shouldOfferPasskey).toHaveBeenCalledWith(
      expect.objectContaining({ email: 'alice@x.co', subOrganizationId: 'sub-a' }),
      { ignoreSnooze: false },
    );
    expect(setUiState).toHaveBeenLastCalledWith(UiStates.PASSKEY_OFFER);
    expect(setUiState).not.toHaveBeenCalledWith(UiStates.VEHICLE_MANAGER);
    // Signed in already: the session is made before the offer.
    expect(auth.jwt).toBe(JWT);
    expect(localStorage.getItem('user_data_0xc')).not.toBeNull();

    act(() => auth.continueAfterSignIn());
    expect(setUiState).toHaveBeenLastCalledWith(UiStates.VEHICLE_MANAGER);
    act(() => auth.continueAfterSignIn());
    expect(
      setUiState.mock.calls.filter(([state]) => state === UiStates.VEHICLE_MANAGER),
    ).toHaveLength(1);
  });

  it('goes straight on when there is nothing to offer', async () => {
    await signInByCode(offerSteps(false));
    expect(setUiState).toHaveBeenLastCalledWith(UiStates.VEHICLE_MANAGER);
    expect(setUiState).not.toHaveBeenCalledWith(UiStates.PASSKEY_OFFER);
  });

  it('goes straight on when the offer’s screen can’t load', async () => {
    vi.mocked(PasskeyOffer.preload).mockRejectedValue(new Error('chunk'));
    await signInByCode(offerSteps(true));
    expect(setUiState).toHaveBeenLastCalledWith(UiStates.VEHICLE_MANAGER);
    expect(setUiState).not.toHaveBeenCalledWith(UiStates.PASSKEY_OFFER);
  });

  it.each([
    [
      'the check',
      () => vi.mocked(shouldOfferPasskey).mockReturnValue(new Promise(() => {})),
    ],
    [
      'the screen’s load',
      () => vi.mocked(PasskeyOffer.preload).mockReturnValue(new Promise(() => {})),
    ],
  ])('goes straight on when %s never answers, after 1.5 s', async (_, hang) => {
    const steps = offerSteps(true);
    hang();
    vi.useFakeTimers();
    try {
      renderProvider();
      act(() => auth.setUser(ALICE));
      signer.resolve(steps);
      let signedIn = false;
      act(() => {
        void auth.completeOTPLogin(CODE).then(() => {
          signedIn = true;
        });
      });
      await act(() => vi.advanceTimersByTimeAsync(1_499));
      expect(signedIn).toBe(false);
      await act(() => vi.advanceTimersByTimeAsync(1));
      expect(signedIn).toBe(true);
      expect(setUiState).toHaveBeenLastCalledWith(UiStates.VEHICLE_MANAGER);
      expect(setUiState).not.toHaveBeenCalledWith(UiStates.PASSKEY_OFFER);
    } finally {
      vi.useRealTimers();
    }
  });

  it('goes straight on when deciding fails', async () => {
    const steps = offerSteps(true);
    vi.mocked(shouldOfferPasskey).mockRejectedValue(new Error('boom'));
    await signInByCode(steps);
    expect(setUiState).toHaveBeenLastCalledWith(UiStates.VEHICLE_MANAGER);
  });

  it('never offers after a passkey sign-in', async () => {
    const steps = offerSteps(true);
    renderProvider();
    act(() => auth.setUser(ALICE));
    signer.resolve(steps);
    await act(() => auth.completePasskeyLogin());
    expect(shouldOfferPasskey).not.toHaveBeenCalled();
    expect(setUiState).toHaveBeenLastCalledWith(UiStates.VEHICLE_MANAGER);
  });

  it('never offers on a silent resume', async () => {
    const steps = offerSteps(true);
    localStorage.setItem(
      'turnkey_session_sub-a',
      JSON.stringify({
        sessionType: 'api_key',
        embeddedKey: 'k',
        credentialBundle: 'b',
        expiresAt: Date.now() + 60_000,
      }),
    );
    renderProvider();
    signer.resolve(steps);
    await act(async () => {
      await auth.resumeAccount({
        email: 'alice@x.co',
        subOrganizationId: 'sub-a',
        lastUsedAt: 1,
      });
    });
    expect(shouldOfferPasskey).not.toHaveBeenCalled();
    expect(setUiState).toHaveBeenLastCalledWith(UiStates.VEHICLE_MANAGER);
  });

  it('continueAfterSignIn does nothing when nothing is waiting', () => {
    renderProvider();
    act(() => auth.continueAfterSignIn());
    expect(setUiState).not.toHaveBeenCalled();
  });

  it('a new sign-in drops a continuation left waiting by an earlier one', async () => {
    await signInByCode(offerSteps(true));
    // "Use another account" from the offer would be a new sign-in: the first
    // sign-in's continuation must never run for the second.
    act(() => auth.switchAccount());
    act(() => auth.continueAfterSignIn());
    expect(setUiState).not.toHaveBeenCalledWith(UiStates.VEHICLE_MANAGER);
  });

  it('keeps the account’s credential IDs out of storage', async () => {
    await signInByCode(offerSteps(false));
    expect(JSON.parse(localStorage.getItem('user_data_0xc')!)).not.toHaveProperty(
      'credentialIds',
    );
    expect(localStorage.getItem('dimo_accounts')).not.toContain('cred-1');
  });
});

describe('AuthContext passkey sign-in', () => {
  const ALICE = {
    email: 'sub-a@x.co',
    subOrganizationId: 'sub-a',
    hasPasskey: true,
    walletAddress: null,
    smartContractAddress: null,
    emailVerified: true,
  };

  beforeEach(() => {
    (useUIManager as Mock).mockReturnValue({
      setUiState,
      setError,
      setComponentData,
      entryState: 'VEHICLE_MANAGER',
    });
  });

  it('STAMP_LOGIN with the passkey, then the account it found, checked, deployed and signed in', async () => {
    const steps = stepsWith();
    renderProvider();
    act(() => auth.setUser(ALICE));
    signer.resolve(steps);
    await act(() => auth.completePasskeyLogin());

    // The account's passkeys aren't known here: the browser offers them all.
    expect(steps.startPasskeySession).toHaveBeenCalledWith({ allowCredentials: [] });
    expect(steps.passkeyAccount).toHaveBeenCalledWith('passkey-jwt', {
      subOrganizationId: 'sub-a',
      email: 'sub-a@x.co',
    });
    expect(steps.ensureDeployed).toHaveBeenCalledWith('passkey-jwt', meFor('sub-a'));
    expect(steps.getKeyPairStamper).toHaveBeenCalledWith(PASSKEY_SESSION.key);
    expect(steps.authenticateUser).toHaveBeenCalledWith(
      '0xc',
      'https://app.example/cb',
      'sub-a',
      { stamp: 'passkey-key' },
      { passkeySub: 'sub-a', jwt: 'passkey-jwt' },
    );
    expect(auth.jwt).toBe(JWT);
    expect(auth.user).toMatchObject({
      subOrganizationId: 'sub-a',
      credentialIds: ['cred-1'],
    });
    // Its key stays in memory.
    expect(JSON.parse(localStorage.getItem('turnkey_session_sub-a')!)).toEqual({
      sessionType: 'passkey',
      expiresAt: expect.any(Number),
    });
    expect(JSON.stringify({ ...localStorage })).not.toContain('passkey-priv');
    expect(setUiState).toHaveBeenLastCalledWith(UiStates.VEHICLE_MANAGER);
  });

  it('pins the prompt to the account’s passkeys when they are known', async () => {
    const steps = stepsWith();
    renderProvider();
    act(() => auth.setUser({ ...ALICE, credentialIds: ['cred-1'] }));
    signer.resolve(steps);
    await act(() => auth.completePasskeyLogin());
    expect(steps.startPasskeySession).toHaveBeenCalledWith({
      allowCredentials: ['cred-1'],
    });
  });

  it.each([
    ['another account’s passkey', 'PasskeyOtherAccountError', 'passkeyAccount'],
    ['an account that can’t be deployed', 'AccountNotDeployedError', 'ensureDeployed'],
  ] as const)('%s signs nothing in', async (_, name, step) => {
    const steps = stepsWith();
    vi.mocked(steps[step]).mockRejectedValue(Object.assign(new Error(name), { name }));
    renderProvider();
    act(() => auth.setUser(ALICE));
    signer.resolve(steps);
    await act(async () => {
      await expect(auth.completePasskeyLogin()).rejects.toMatchObject({ name });
    });
    expect(steps.authenticateUser).not.toHaveBeenCalled();
    expect(localStorage.getItem('turnkey_session_sub-a')).toBeNull();
    expect(auth.jwt).toBe('');
  });

  it('gives the prompt the signal that ends it', async () => {
    const steps = stepsWith();
    renderProvider();
    act(() => auth.setUser(ALICE));
    signer.resolve(steps);
    const { signal } = new AbortController();
    await act(() => auth.completePasskeyLogin(signal));
    expect(steps.startPasskeySession).toHaveBeenCalledWith({
      allowCredentials: [],
      signal,
    });
  });

  it.each([
    ['before its steps load', 'signInStepsWithSigner'],
    ['while the account is read', 'passkeyAccount'],
    ['while the account is deployed', 'ensureDeployed'],
    ['while the wallet signs in', 'authenticateUser'],
  ] as const)('left %s, signs nobody in', async (_, step) => {
    const left = new AbortController();
    const steps = stepsWith();
    if (step === 'signInStepsWithSigner') left.abort();
    else {
      const real = vi.mocked(steps[step]).getMockImplementation() as (
        ...args: unknown[]
      ) => unknown;
      vi.mocked(steps[step] as Mock).mockImplementation(async (...args: unknown[]) => {
        left.abort();
        return real(...args);
      });
    }
    renderProvider();
    act(() => auth.setUser(ALICE));
    signer.resolve(steps);
    await act(async () => {
      await expect(auth.completePasskeyLogin(left.signal)).rejects.toMatchObject({
        name: 'AbortError',
      });
    });
    if (step === 'signInStepsWithSigner') {
      expect(steps.startPasskeySession).not.toHaveBeenCalled();
    }
    // Nor is the account it read the one signing in now.
    if (step !== 'authenticateUser') expect(auth.user).toEqual(ALICE);
    expect(auth.jwt).toBe('');
    expect(setUiState).not.toHaveBeenCalled();
    expect(localStorage.getItem('dimo_accounts')).toBeNull();
  });

  it('one already left doesn’t drop the number of the sign-in after it', async () => {
    renderProvider();
    signer.resolve(stepsWith());
    const flow = phoneProof().start();
    await act(async () => {
      await expect(
        auth.signInWithPasskeySession(
          Promise.resolve(PASSKEY_SESSION),
          {},
          AbortSignal.abort(),
        ),
      ).rejects.toMatchObject({ name: 'AbortError' });
    });
    expect(phoneProof().isCurrent(flow)).toBe(true);
  });

  it('finishes a sign-in whose prompt opened elsewhere (the button, the autofill), for the account it found', async () => {
    const steps = stepsWith();
    vi.mocked(steps.passkeyAccount).mockResolvedValue(meFor('sub-z'));
    renderProvider();
    signer.resolve(steps);
    let account: Awaited<ReturnType<typeof auth.signInWithPasskeySession>> | undefined;
    await act(async () => {
      account = await auth.signInWithPasskeySession(Promise.resolve(PASSKEY_SESSION));
    });
    expect(steps.passkeyAccount).toHaveBeenCalledWith('passkey-jwt', {});
    expect(account).toMatchObject({ email: 'sub-z@x.co', subOrganizationId: 'sub-z' });
    expect(auth.user.subOrganizationId).toBe('sub-z');
  });
});

describe('AuthContext phone sign-in', () => {
  const TEXTED = {
    phone: '+12125550123',
    codeId: 'phone-code-1',
    code: '481234',
    encryptionTarget: 'target',
  };
  /** A code texted now, as the number's form starts one. */
  const texted = () => ({ ...TEXTED, flow: phoneProof().start() });
  const hold = () => phoneProof().hold(phoneProof().start(), PROOF);
  const PROOF = { phone: '+12125550199', codeId: 'phone-code-0' } as PhoneCodeProof;
  const opened = (hasPasskey: boolean) => ({
    account: {
      email: 'alice@x.co',
      subOrganizationId: 'sub-a',
      hasPasskey,
      credentialIds: hasPasskey ? ['cred-1'] : [],
      hasPhone: true,
      walletAddress: null,
      smartContractAddress: null,
      emailVerified: true,
    },
    stamper: { stamp: 'v2-key' } as never,
    session: CODE_SESSION as never,
  });
  const signInByText = async () => {
    renderProvider();
    signer.resolve(stepsWith());
    const code = texted();
    await act(() => auth.completePhoneLogin(code));
  };

  beforeEach(() => {
    vi.mocked(shouldOfferPasskey).mockResolvedValue(true);
    vi.mocked(PasskeyOffer.preload).mockResolvedValue({} as never);
    // The account would be offered a phone after an emailed code.
    mockDecidePhone.mockResolvedValue(true);
  });
  afterEach(() => phoneProof().drop());

  it('offers a passkey to an account with none', async () => {
    vi.mocked(phoneCodeSession).mockResolvedValue(opened(false));
    await signInByText();
    expect(setUiState).toHaveBeenLastCalledWith(UiStates.PASSKEY_OFFER);
  });

  it('never offers a phone number, nor tells accounts of the sign-in again', async () => {
    vi.mocked(phoneCodeSession).mockResolvedValue(opened(true));
    await signInByText();
    expect(auth.jwt).toBe(JWT);
    expect(setUiState).not.toHaveBeenCalledWith(UiStates.PASSKEY_OFFER);
    expect(setUiState).not.toHaveBeenCalledWith(UiStates.PHONE_ADD);
    expect(sendSignInNotice).not.toHaveBeenCalled();
  });

  /** Verify pressed, and accounts yet to answer. */
  const verifying = async () => {
    const answer = deferred<Awaited<ReturnType<typeof phoneCodeSession>>>();
    vi.mocked(phoneCodeSession).mockReturnValue(answer.promise);
    renderProvider();
    signer.resolve(stepsWith());
    const code = texted();
    let done!: Promise<void>;
    await act(async () => {
      done = auth.completePhoneLogin(code);
    });
    expect(phoneCodeSession).toHaveBeenCalledWith(TEXTED, expect.anything(), undefined);
    return async (result: Awaited<ReturnType<typeof phoneCodeSession>>) => {
      answer.resolve(result);
      await act(() => done);
    };
  };

  it('holds the number of an answer in time', async () => {
    const answer = await verifying();
    await answer({ proof: PROOF });
    expect(phoneProof().held()).toBe(PROOF);
    expect(setUiState).toHaveBeenLastCalledWith(UiStates.PHONE_EMAIL, expect.anything());
  });

  it.each([
    ['a number on no account', () => ({ proof: PROOF })],
    ['a number on an account', () => opened(true)],
  ])(
    'an answer for %s that comes after another sign-in started changes nothing',
    async (_, result) => {
      const answer = await verifying();
      // The same number asked again: accounts answers with the same code ID.
      phoneProof().drop();
      phoneProof().start();
      await answer(result());
      expect(phoneProof().held()).toBeNull();
      expect(setUiState).not.toHaveBeenCalled();
      expect(auth.jwt).toBe('');
      expect(auth.user.subOrganizationId).toBe('');
    },
  );

  it('a passkey’s sign-in drops the number held as it starts, before the prompt is answered', async () => {
    renderProvider();
    signer.resolve(stepsWith());
    hold();
    act(() => {
      void auth.signInWithPasskeySession(new Promise(() => {}));
    });
    expect(phoneProof().held()).toBeNull();
  });

  it.each([
    ['one that can’t sign in silently', 'sub-unknown'],
    ['one with no account ID', null],
  ])('picking a remembered account drops the number held: %s', async (_, sub) => {
    renderProvider();
    signer.resolve(stepsWith());
    hold();
    await act(() =>
      auth.resumeAccount({
        email: 'a@x.co',
        subOrganizationId: sub,
        lastUsedAt: 1,
      } as never),
    );
    expect(phoneProof().held()).toBeNull();
  });

  it('resetUser forgets the number typed too, and nothing else kept there', () => {
    renderProvider();
    hold();
    act(() => auth.resetUser());
    expect(phoneProof().held()).toBeNull();
    const [forget] = setComponentData.mock.lastCall!;
    expect(forget({ phoneCode: { typed: '212 555 0123' }, vehicle: 1 })).toEqual({
      vehicle: 1,
    });
    expect(forget(null)).toBeNull();
  });
});

describe('AuthContext, with a phone number proven on the way', () => {
  const KEY = { privateKey: 'phone-priv', publicKey: 'phone-pub' };
  const PROOF = { phone: '+12125550199', sessionKey: KEY } as PhoneCodeProof;
  const NEW = {
    account: { ...meFor('sub-new'), email: 'new@x.co' },
    key: { privateKey: 'new-priv', publicKey: 'new-pub' },
    session: 'new-jwt',
  };
  const provider = (steps: SignInSteps) => {
    (useUIManager as Mock).mockReturnValue({
      setUiState,
      setError,
      setComponentData,
      entryState: 'VEHICLE_MANAGER',
    });
    vi.mocked(loadSignInSteps).mockResolvedValue(steps);
    renderProvider();
    signer.resolve(steps);
    // The account the code finds.
    act(() =>
      auth.setUser({ ...auth.user, email: 'alice@x.co', subOrganizationId: 'sub-a' }),
    );
  };
  const hold = () => phoneProof().hold(phoneProof().start(), PROOF);

  beforeEach(() => {
    vi.mocked(PhoneFinish.preload).mockResolvedValue({} as never);
    vi.mocked(PasskeyOffer.preload).mockResolvedValue({} as never);
    // Both would be offered otherwise.
    vi.mocked(shouldOfferPasskey).mockResolvedValue(true);
    mockDecidePhone.mockResolvedValue(true);
  });
  afterEach(() => phoneProof().drop());

  it('an email’s code is sealed with the phone’s key, and the number’s screen comes next, alone', async () => {
    provider(stepsWith());
    hold();
    await act(() => auth.completeOTPLogin(CODE));

    expect(v2CodeSession).toHaveBeenCalledWith(
      expect.objectContaining({ email: 'alice@x.co' }),
      CODE,
      expect.anything(),
      KEY,
    );
    expect(setUiState.mock.calls).toEqual([[UiStates.PHONE_FINISH]]);
    expect(shouldOfferPasskey).not.toHaveBeenCalled();
    // Signed in already, and the number is still to be added.
    expect(auth.jwt).toBe(JWT);
    expect(phoneProof().held()).toBe(PROOF);

    act(() => auth.continueAfterSignIn());
    act(() => auth.continueAfterSignIn());
    expect(setUiState.mock.calls).toEqual([
      [UiStates.PHONE_FINISH],
      [UiStates.VEHICLE_MANAGER],
    ]);
  });

  it('a sign-up goes there too', async () => {
    provider(
      stepsWith(
        {},
        {
          createPasskey: vi.fn().mockResolvedValue([{ credentialId: 'c' }, 'ch']),
          signUpWithProvenCode: vi.fn().mockResolvedValue(NEW),
        },
      ),
    );
    hold();
    act(() => auth.signUp.begin('new@x.co', 'code-1'));
    await act(() => auth.signUp.finish());
    expect(setUiState).toHaveBeenLastCalledWith(UiStates.PHONE_FINISH);
    expect(auth.jwt).toBe(JWT);
    act(() => auth.continueAfterSignIn());
    expect(setUiState).toHaveBeenLastCalledWith(UiStates.VEHICLE_MANAGER);
  });

  it('a screen that can’t load doesn’t hold the sign-in: the number is let go', async () => {
    vi.mocked(PhoneFinish.preload).mockRejectedValue(new Error('chunk'));
    provider(stepsWith());
    hold();
    await act(() => auth.completeOTPLogin(CODE));
    expect(setUiState).not.toHaveBeenCalledWith(UiStates.PHONE_FINISH);
    expect(auth.jwt).toBe(JWT);
    expect(phoneProof().held()).toBeNull();
  });

  it('without one, an email’s code signs in as before, with a key of its own', async () => {
    vi.mocked(shouldOfferPasskey).mockResolvedValue(false);
    mockDecidePhone.mockResolvedValue(false);
    provider(stepsWith());
    await act(() => auth.completeOTPLogin(CODE));
    expect(vi.mocked(v2CodeSession).mock.lastCall![3]).toBeUndefined();
    expect(PhoneFinish.preload).not.toHaveBeenCalled();
    expect(setUiState.mock.calls).toEqual([[UiStates.VEHICLE_MANAGER]]);
  });
});

describe('AuthContext and what the code screen may offer', () => {
  it('a code sign-in learns whether the account can sign in by text, for the next time', async () => {
    renderProvider();
    act(() =>
      auth.setUser({ ...auth.user, email: 'alice@x.co', subOrganizationId: 'sub-a' }),
    );
    signer.resolve(
      stepsWith(
        {},
        { readAccount: vi.fn(async () => meFor('sub-a', { hasPhone: true })) },
      ),
    );
    await act(() => auth.completeOTPLogin(CODE));
    expect(auth.user.hasPhone).toBe(true);
    expect(JSON.parse(localStorage.getItem('user_data_0xc')!).hasPhone).toBe(true);
  });
});

describe('AuthContext and the session’s token', () => {
  it('a code’s session, new or resumed, opens with it', async () => {
    const steps = stepsWith();
    renderProvider();
    act(() =>
      auth.setUser({ ...auth.user, email: 'alice@x.co', subOrganizationId: 'sub-a' }),
    );
    signer.resolve(steps);
    await act(() => auth.completeOTPLogin(CODE));
    const opened = () => vi.mocked(steps.authenticateUser).mock.lastCall![4];
    expect(opened()).toEqual({ jwt: 'session-jwt' });

    await act(async () => {
      await auth.resumeAccount({
        email: 'alice@x.co',
        subOrganizationId: 'sub-a',
        lastUsedAt: 1,
      });
    });
    expect(vi.mocked(steps.authenticateUser)).toHaveBeenCalledTimes(2);
    expect(opened()).toEqual({ jwt: 'session-jwt' });
  });

  it('and so does one opened again from storage', async () => {
    localStorage.setItem(
      'turnkey_session_sub-a',
      JSON.stringify({ ...CODE_SESSION, expiresAt: Date.now() + 60_000 }),
    );
    const openSessionWithApiStamper = vi.fn().mockResolvedValue(undefined);
    renderProvider();
    signInAs('sub-a');
    signer.resolve(stepsWith({ openSessionWithApiStamper }));
    await expect(auth.validateSession()).resolves.toBe(true);
    expect(openSessionWithApiStamper).toHaveBeenCalledWith(
      'sub-a',
      expect.anything(),
      null,
      'session-jwt',
    );
  });
});

describe('AuthContext sign-in notice', () => {
  /** Lets anything the sign-in left queued run, so a call that shouldn't happen would have. */
  const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
  const ALICE = {
    email: 'Alice@x.co',
    subOrganizationId: 'sub-a',
    hasPasskey: true,
    walletAddress: null,
    smartContractAddress: null,
    emailVerified: true,
  };
  const codeSteps = () =>
    stepsWith(
      {},
      {
        generateP256KeyPair: () => ({ publicKeyUncompressed: 'pub', privateKey: 'priv' }),
        // accounts keeps Alice's email as she typed it.
        passkeyAccount: vi.fn(async () => meFor('sub-a', { email: 'Alice@x.co' })),
      },
    );
  const remember = (email: string) =>
    localStorage.setItem(
      'dimo_accounts',
      JSON.stringify([{ email, subOrganizationId: 'sub-a', lastUsedAt: 1 }]),
    );

  beforeEach(() => {
    vi.mocked(shouldOfferPasskey).mockResolvedValue(false);
  });

  const signInByPasskey = async () => {
    renderProvider();
    act(() => auth.setUser(ALICE));
    signer.resolve(codeSteps());
    await act(() => auth.completePasskeyLogin());
  };

  it('tells accounts v2 once about an account new to this browser, with the session the passkey opened', async () => {
    await signInByPasskey();
    await vi.waitFor(() => expect(sendSignInNotice).toHaveBeenCalledTimes(1));
    expect(sendSignInNotice).toHaveBeenCalledWith('passkey-jwt');
  });

  it('does so after an email-code sign-in too, with the code’s session', async () => {
    renderProvider();
    act(() => auth.setUser(ALICE));
    signer.resolve(codeSteps());
    await act(() => auth.completeOTPLogin(CODE));
    await vi.waitFor(() => expect(sendSignInNotice).toHaveBeenCalledTimes(1));
    expect(sendSignInNotice).toHaveBeenCalledWith('session-jwt');
  });

  it('says nothing for an account this browser already knows, whatever its case', async () => {
    remember('alice@x.co');
    await signInByPasskey();
    await flush();
    expect(sendSignInNotice).not.toHaveBeenCalled();
  });

  it('says nothing on the next sign-in, now the account is known', async () => {
    await signInByPasskey();
    await vi.waitFor(() => expect(sendSignInNotice).toHaveBeenCalledTimes(1));
    await act(() => auth.completePasskeyLogin());
    await flush();
    expect(sendSignInNotice).toHaveBeenCalledTimes(1);
  });

  it('never on a silent resume', async () => {
    // As the chooser offers it: a remembered account with a live code session.
    remember('alice@x.co');
    localStorage.setItem(
      'turnkey_session_sub-a',
      JSON.stringify({
        sessionType: 'api_key',
        embeddedKey: 'k',
        credentialBundle: 'b',
        expiresAt: Date.now() + 60_000,
      }),
    );
    renderProvider();
    signer.resolve(codeSteps());
    await act(async () => {
      await auth.resumeAccount({
        email: 'alice@x.co',
        subOrganizationId: 'sub-a',
        lastUsedAt: 1,
      });
    });
    await flush();
    expect(sendSignInNotice).not.toHaveBeenCalled();
  });
});

describe('a v2 share request from an app DID', () => {
  const APP = 'did:dimo:appappappappappappappapp';

  it('signs in with no token: nothing stored or sent with one, then on to the share', async () => {
    localStorage.setItem(
      'turnkey_session_sub-a',
      JSON.stringify({
        sessionType: 'api_key',
        embeddedKey: 'k',
        credentialBundle: 'b',
        expiresAt: Date.now() + 60_000,
      }),
    );
    (useDevCredentials as Mock).mockReturnValue({
      clientId: APP,
      redirectUri: 'https://app.example/cb',
      utm: '',
    });
    (useUIManager as Mock).mockReturnValue({
      setUiState,
      setError,
      setComponentData,
      entryState: 'VEHICLE_MANAGER',
    });
    renderProvider();
    signer.resolve(
      stepsWith(
        {},
        {
          authenticateUser: vi.fn().mockResolvedValue({
            accessToken: '',
            walletAddress: '0xw',
            smartContractAddress: '0xs',
            turnkeySessionExpiration: Date.now() + 60_000,
          }),
        },
      ),
    );

    await act(async () => {
      await auth.resumeAccount({
        email: 'alice@x.co',
        subOrganizationId: 'sub-a',
        lastUsedAt: 1,
      });
    });

    expect(auth.jwt).toBe('');
    expect(document.cookie).not.toContain(`auth_token_${APP}`);
    expect(sendSignInNotice).not.toHaveBeenCalled();
    expect(setUiState).toHaveBeenLastCalledWith(UiStates.VEHICLE_MANAGER);
  });
});
