/* eslint-disable import/first -- vi.mock calls must precede the imports they mock */
/**
 * A second account's sign-in inside a flow (a move). The code flow and the
 * accounts v2 session are stand-ins; the session stamper and storage are real,
 * to show the signed-in account's session is left alone.
 */
vi.mock('../codeSignIn', () => ({
  requestV2Code: vi.fn(),
  v2CodeSession: vi.fn(),
}));
vi.mock('../accountsV2', () => ({
  openV2SessionFor: vi.fn(),
  ensureV2Session: vi.fn(),
  forgetV2Session: vi.fn(),
}));

import type { Session } from '@dimo-network/transactions/accounts';
import type { ApiKeyStamper } from '@turnkey/api-key-stamper';
import type { Hex } from 'viem';

import type { SignInSteps } from '../../walletLoader';
import {
  clearSessionStamper,
  getSessionStamper,
  setSessionStamper,
} from '../../sessionStamper';
import { ensureV2Session, forgetV2Session, openV2SessionFor } from '../accountsV2';
import { requestV2Code, v2CodeSession } from '../codeSignIn';
import {
  OtherAccountError,
  requestOtherAccountCode,
  signInOtherAccount,
} from '../otherAccount';

const OTHER_WALLET: Hex = '0x2222222222222222222222222222222222222222';
const OTHER_PERSON = 'did:dimo:otherotherotherotherot';
const steps = {} as SignInSteps;
const code = { otpId: 'c-1', otpCode: '123456', encryptionTarget: 'target' };
const otherStamper = { stamp: vi.fn() } as unknown as ApiKeyStamper;
const primaryStamper = { stamp: vi.fn() } as unknown as ApiKeyStamper;
const dpopKey = { keyPair: {} } as unknown as Session['dpopKey'];

const opened = (expiresAt = Date.now() + 1_800_000) => {
  vi.mocked(v2CodeSession).mockResolvedValue({
    account: {
      email: 'b@x.co',
      subOrganizationId: 'sub-other',
      walletAddress: OTHER_WALLET,
    } as never,
    stamper: otherStamper,
    session: {
      sessionType: 'otp_session',
      privateKey: 'k',
      publicKey: 'p',
      session: [
        'e30',
        Buffer.from(JSON.stringify({ exp: Math.floor(expiresAt / 1000) })).toString(
          'base64url',
        ),
        'c2ln',
      ].join('.'),
    },
  });
};

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  setSessionStamper(primaryStamper, Date.now() + 3_600_000);
  opened();
  vi.mocked(openV2SessionFor).mockResolvedValue({
    kind: 'ready',
    session: {
      did: OTHER_PERSON,
      token: 't',
      expiresAt: new Date(Date.now() + 900_000),
      dpopKey,
      scopes: ['read', 'write'],
    },
    walletAccount: {} as never,
    chainId: 80002,
  });
});
afterEach(() => {
  clearSessionStamper();
  vi.clearAllMocks();
});

describe('signInOtherAccount', () => {
  it("returns the other account's stamper, v2 session, person, wallet and sub-org", async () => {
    const other = await signInOtherAccount('b@x.co', code, steps);

    expect(v2CodeSession).toHaveBeenCalledWith({ email: 'b@x.co' }, code, steps);
    expect(openV2SessionFor).toHaveBeenCalledWith(
      otherStamper,
      { subOrganizationId: 'sub-other', walletAddress: OTHER_WALLET },
      expect.objectContaining({ signInBudgetMs: expect.any(Number) }),
    );
    expect(other).toMatchObject({
      stamper: otherStamper,
      person: OTHER_PERSON,
      user: { subOrganizationId: 'sub-other', walletAddress: OTHER_WALLET },
    });
    expect(other.session.dpopKey).toBe(dpopKey);
    expect(other.expiresAt).toBeGreaterThan(Date.now() + 1_700_000);
  });

  it("leaves the signed-in account's session, the cached v2 session and storage alone", async () => {
    await signInOtherAccount('b@x.co', code, steps);

    expect(getSessionStamper()).toBe(primaryStamper);
    expect(forgetV2Session).not.toHaveBeenCalled();
    expect(ensureV2Session).not.toHaveBeenCalled();
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });

  it('throws OtherAccountError with the reason when v2 cannot serve the account', async () => {
    vi.mocked(openV2SessionFor).mockResolvedValue({
      kind: 'unavailable',
      reason: 'address_mismatch',
    });
    await expect(signInOtherAccount('b@x.co', code, steps)).rejects.toMatchObject({
      name: 'OtherAccountError',
      reason: 'address_mismatch',
    });
    await expect(signInOtherAccount('b@x.co', code, steps)).rejects.toBeInstanceOf(
      OtherAccountError,
    );
    expect(getSessionStamper()).toBe(primaryStamper);
  });

  it("passes the code flow's own errors through", async () => {
    const failure = new Error('wrong code');
    vi.mocked(v2CodeSession).mockRejectedValue(failure);
    await expect(signInOtherAccount('b@x.co', code, steps)).rejects.toBe(failure);
  });
});

describe('requestOtherAccountCode', () => {
  it('asks for a code by email', async () => {
    vi.mocked(requestV2Code).mockResolvedValue({ codeId: 'c', encryptionTarget: 't' });
    await expect(requestOtherAccountCode('b@x.co')).resolves.toEqual({
      codeId: 'c',
      encryptionTarget: 't',
    });
    expect(requestV2Code).toHaveBeenCalledWith('b@x.co', 'email');
  });
});
