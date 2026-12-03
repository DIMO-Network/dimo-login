/* eslint-disable import/first -- vi.mock calls must precede the imports they mock */
/**
 * useCarSession, the check every car action runs first, over the real
 * AuthProvider (validateSession), sign-in steps, cars service and
 * turnkeyService (its session stamper included), as
 * AuthContext.validateSession.test runs them. The KernelSigner underneath is a
 * stand-in that keeps session state as 0.6.0 does, and the passkey is a
 * stand-in that counts its stamps. A car call meets the real ensureV2Session,
 * which is no_session while the session stamper has less than SEND_MARGIN_MS
 * left; given no wallet, it stops at its next check (address_mismatch) once
 * the session is long enough, before any request.
 */
import React from 'react';
import { act, render } from '@testing-library/react';
import type { Mock } from 'vitest';

const wallet = vi.hoisted(() => {
  const SESSION_MS = 675_000; // 75% of the 900 s session, as KernelSigner keeps it
  const state = {
    webauthnStamps: 0,
    opens: [] as string[],
    failOpen: false,
  };
  class FakeKernelSigner {
    config = {
      turnkeyApiBaseUrl: 'https://api.turnkey.example',
      sessionTimeoutSeconds: '900',
    };
    subOrganizationId?: string;
    apiSessionClient = { expires: 0 };
    passkeySessionClient = { expires: 0 };
    passkeyClient = { valid: false };
    resetClient() {
      this.subOrganizationId = undefined;
      this.apiSessionClient = { expires: 0 };
      this.passkeySessionClient = { expires: 0 };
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
    async openSessionWithApiStamper(sub: string) {
      if (state.failOpen) throw new Error('credential expired: key 0xsecret');
      state.opens.push(sub);
      this.subOrganizationId = sub;
      this.apiSessionClient = { expires: Date.now() + SESSION_MS };
    }
  }
  return { state, FakeKernelSigner, SESSION_MS };
});

vi.mock('@dimo-network/transactions', () => ({
  KernelSigner: wallet.FakeKernelSigner,
  newKernelConfig: (config: unknown) => config,
}));
vi.mock('@dimo-network/transactions/dist/core/types/args', () => ({}));
vi.mock('@turnkey/webauthn-stamper', () => ({
  WebauthnStamper: class {
    stamp = async () => {
      wallet.state.webauthnStamps += 1;
      return { stampHeaderName: 'X-Stamp-Webauthn', stampHeaderValue: 'stamp' };
    };
  },
}));
vi.mock('@turnkey/http', () => ({
  getWebAuthnAttestation: vi.fn(),
  TurnkeyClient: class {
    constructor(
      public config: unknown,
      public stamper: { stamp: (payload: string) => Promise<unknown> },
    ) {}
    // A passkey sign-in's session (STAMP_LOGIN): its token outlasts the signer's count.
    async stampLogin() {
      await this.stamper.stamp('payload');
      const claims = { exp: Math.floor(Date.now() / 1000) + 900 };
      return {
        activity: {
          result: {
            stampLoginResult: {
              session: `${btoa('{}')}.${btoa(JSON.stringify(claims))}.sig`,
            },
          },
        },
      };
    }
  },
}));
vi.mock('@turnkey/crypto', () => ({
  generateP256KeyPair: () => ({
    publicKeyUncompressed: 'ephemeral-pub',
    privateKey: 'ephemeral-priv',
  }),
  decryptCredentialBundle: (bundle: string, key: string) =>
    `session-key(${bundle},${key})`,
  getPublicKey: () => new Uint8Array([1, 2, 3]),
}));
vi.mock('@turnkey/encoding', () => ({ uint8ArrayToHexString: () => '010203' }));
vi.mock('@sentry/react', () => ({ captureException: vi.fn() }));
vi.mock('../../../../context/DevCredentialsContext', () => ({
  useDevCredentials: vi.fn(),
}));
vi.mock('../../../../context/UIManagerContext', () => ({ useUIManager: vi.fn() }));
vi.mock('../../../../services/walletLoader', () => ({
  signInStepsWithSigner: vi.fn(),
  loadSignInSteps: vi.fn(),
}));
vi.mock('../../../../utils/messageHandler', () => ({
  backToThirdParty: vi.fn(),
  sendMessageToReferrer: vi.fn(),
}));
vi.mock('../../../../services/authService', () => ({
  generateChallenge: vi.fn(),
  submitWeb3Challenge: vi.fn(),
}));

import { captureException } from '@sentry/react';

import { AuthProvider, useAuthContext } from '../../../../context/AuthContext';
import { useDevCredentials } from '../../../../context/DevCredentialsContext';
import { useUIManager } from '../../../../context/UIManagerContext';
import { UiStates } from '../../../../enums';
import type { UserObject } from '../../../../models/user';
import { getWalletSession, setWalletSession } from '../../../../services/accountStore';
import {
  clearSessionStamper,
  getSessionStamper,
  getSessionStamperExpiry,
} from '../../../../services/sessionStamper';
import * as signInSteps from '../../../../services/signInSteps';
import {
  createKernelSigner,
  getApiKeyStamper,
  getKernelSigner,
  initializePasskey,
} from '../../../../services/turnkeyService';
import { ensureV2Session, type V2Unavailable } from '../../../../services/v2/accountsV2';
import { signInStepsWithSigner } from '../../../../services/walletLoader';
import { useCarSession } from '../useCarSession';

const SUB = 'sub-alice';
const ALICE: UserObject = {
  email: 'alice@x.co',
  subOrganizationId: SUB,
  hasPasskey: true,
  walletAddress: null,
  smartContractAddress: null,
  emailVerified: true,
};
const ENV = {
  REACT_APP_ACCOUNTS_V2_SENDS: 'true',
  REACT_APP_DIMO_ACCOUNTS_URL: 'https://accounts.dev.dimo.org/api',
  REACT_APP_DAUTH_URL: 'https://dauth.dev.dimo.zone',
  REACT_APP_DID_DIRECTORY_URL: 'https://did.dev.dimo.zone',
  REACT_APP_TURNKEY_PARENT_ORG_ID: 'parent-org',
  REACT_APP_POLYGON_RPC_URL: 'https://rpc.example/amoy',
};

let auth: ReturnType<typeof useAuthContext>;
let carSession: ReturnType<typeof useCarSession>;
const Probe = () => {
  auth = useAuthContext();
  carSession = useCarSession();
  return null;
};
let setUiState: Mock;

const check = async () => {
  let ready: boolean | undefined;
  await act(async () => {
    ready = await carSession();
  });
  return ready;
};

/** How far a car call's v2 sign-in gets: no_session, or past the session check. */
const v2SessionCheck = async () =>
  ((await ensureV2Session({ subOrganizationId: SUB })) as V2Unavailable).reason;

/** Signs Alice in by passkey, then moves the clock to `left` ms before the session ends. */
const signInByPasskey = async (left: number) => {
  const expiresAt = await initializePasskey(SUB);
  setWalletSession(SUB, { sessionType: 'passkey', expiresAt });
  vi.setSystemTime(expiresAt - left);
};

/**
 * Signs Alice in with an email code, then moves the clock to `left` ms before
 * the open session ends; the stored credential has `storedLeft` ms left then.
 */
const signInByCode = async (left: number, storedLeft = left) => {
  await getKernelSigner().openSessionWithApiStamper(
    SUB,
    getApiKeyStamper({ credentialBundle: 'b', embeddedKey: 'k' }),
  );
  vi.setSystemTime(getSessionStamperExpiry()! - left);
  setWalletSession(SUB, {
    sessionType: 'api_key',
    embeddedKey: 'k',
    credentialBundle: 'b',
    expiresAt: Date.now() + storedLeft,
  });
};

beforeEach(() => {
  Object.assign(process.env, ENV);
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-11-30T12:00:00Z') });
  localStorage.clear();
  wallet.state.webauthnStamps = 0;
  wallet.state.opens = [];
  wallet.state.failOpen = false;
  clearSessionStamper();
  createKernelSigner('0xc', 'https://app.example', 'https://app.example/cb');
  setUiState = vi.fn();
  (useDevCredentials as Mock).mockReturnValue({
    clientId: 'did:dimo:appappappappappappappapp',
    redirectUri: 'https://app.example/cb',
    utm: '',
  });
  (useUIManager as Mock).mockReturnValue({
    setUiState,
    setError: vi.fn(),
    entryState: 'VEHICLE_MANAGER',
  });
  (signInStepsWithSigner as Mock).mockResolvedValue(signInSteps);
  render(
    <AuthProvider>
      <Probe />
    </AuthProvider>,
  );
  act(() => auth.setUser(ALICE));
});
afterEach(() => {
  vi.useRealTimers();
  Object.keys(ENV).forEach((key) => delete process.env[key]);
});

describe('a passkey session', () => {
  it('near its end is renewed, with one prompt, before the car call', async () => {
    await signInByPasskey(100_000);
    expect(await v2SessionCheck()).toBe('no_session');

    expect(await check()).toBe(true);

    expect(wallet.state.webauthnStamps).toBe(2);
    expect(await v2SessionCheck()).toBe('address_mismatch');
    expect(setUiState).not.toHaveBeenCalled();
  });

  it('with 300 s left is used as it is', async () => {
    await signInByPasskey(300_000);

    expect(await check()).toBe(true);

    expect(wallet.state.webauthnStamps).toBe(1);
    expect(await v2SessionCheck()).toBe('address_mismatch');
  });
});

describe('an email-code session', () => {
  it('near its end goes to the code step, not to a car call that is no_session', async () => {
    await signInByCode(100_000);
    // The sends' check lets it through: they fall back to v1.
    expect(await act(() => auth.validateSession())).toBe(true);

    expect(await check()).toBe(false);

    expect(setUiState).toHaveBeenCalledWith(UiStates.OTP_INPUT);
    expect(wallet.state.opens).toEqual([SUB]);
    // Still good for what doesn't need the margin until the new code replaces it.
    expect(getWalletSession(SUB)).not.toBeNull();
  });

  it('near its end is opened again from a stored credential that outlasts the margin', async () => {
    await signInByCode(100_000, 400_000);
    expect(await v2SessionCheck()).toBe('no_session');

    expect(await check()).toBe(true);

    expect(wallet.state.opens).toEqual([SUB, SUB]);
    expect(await v2SessionCheck()).toBe('address_mismatch');
    expect(setUiState).not.toHaveBeenCalled();
  });

  it('goes to the code step when its stored credential cannot be opened again', async () => {
    await signInByCode(100_000, 400_000);
    wallet.state.failOpen = true;

    expect(await check()).toBe(false);

    expect(setUiState).toHaveBeenCalledWith(UiStates.OTP_INPUT);
    expect(getWalletSession(SUB)).toBeNull();
    // Fixed text: the caught error quotes the key.
    expect(captureException).toHaveBeenCalledWith(
      new Error('Stored wallet session could not be used'),
    );
  });

  // Opened again after a reload, KernelSigner counts a whole session from then,
  // but the credential it was opened from ends when it did.
  it('goes to the code step when its stored credential ends within the margin, whatever the open one claims', async () => {
    await signInByCode(400_000, 100_000);

    expect(await check()).toBe(false);

    expect(setUiState).toHaveBeenCalledWith(UiStates.OTP_INPUT);
  });

  it('with 300 s left is used as it is', async () => {
    await signInByCode(300_000);

    expect(await check()).toBe(true);

    expect(wallet.state.opens).toEqual([SUB]);
    expect(setUiState).not.toHaveBeenCalled();
  });
});

describe('a v2 code session', () => {
  it('near its end is opened again with its own stored key when that outlasts the margin', async () => {
    await signInByCode(100_000, 400_000);
    setWalletSession(SUB, {
      sessionType: 'otp_session',
      privateKey: 'v2-priv',
      publicKey: 'v2-pub',
      session: 'session-jwt',
      expiresAt: Date.now() + 400_000,
    });

    expect(await check()).toBe(true);

    expect(wallet.state.opens).toEqual([SUB, SUB]);
    expect(getSessionStamper()).toMatchObject({
      apiPublicKey: 'v2-pub',
      apiPrivateKey: 'v2-priv',
    });
    expect(await v2SessionCheck()).toBe('address_mismatch');
  });

  it('goes to the code step when its stored key ends within the margin', async () => {
    await signInByCode(400_000, 100_000);
    setWalletSession(SUB, {
      sessionType: 'otp_session',
      privateKey: 'v2-priv',
      publicKey: 'v2-pub',
      session: 'session-jwt',
      expiresAt: Date.now() + 100_000,
    });

    expect(await check()).toBe(false);

    expect(setUiState).toHaveBeenCalledWith(UiStates.OTP_INPUT);
  });
});

it('is false, and asks nothing more, when validateSession sends the person to sign in', async () => {
  // No stored session: validateSession opens the email screen and returns null.
  expect(await check()).toBe(false);

  expect(setUiState).toHaveBeenCalledTimes(1);
  expect(setUiState).toHaveBeenCalledWith(UiStates.EMAIL_INPUT);
  expect(wallet.state.opens).toEqual([]);
});
