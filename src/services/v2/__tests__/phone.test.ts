/* eslint-disable import/first -- vi.mock calls must precede the imports they mock */
import { captureException } from '@sentry/react';

const mockFetch = vi.fn();
const mockEnsure = vi.fn();
const mockPoll = vi.fn();
const mockWhoami = vi.fn();
const mockGetUser = vi.fn();
const mockSeal = vi.fn();
vi.mock('@sentry/react', () => ({ captureException: vi.fn() }));
vi.mock('@dimo-network/transactions/accounts', () => ({
  authedFetch: () => mockFetch,
}));
vi.mock('../accountsV2', () => ({
  ensureV2Session: (...a: unknown[]) => mockEnsure(...a),
  v2Config: () => ({ accountsUrl: 'https://accounts.test' }),
}));
// The session's stamper: the key savePhone stamps with.
const SESSION_KEY = `03${'5e'.repeat(32)}`;
vi.mock('../../sessionStamper', () => ({
  getSessionStamper: () => ({ stamp: 'x', apiPublicKey: SESSION_KEY }),
}));
vi.mock('../../turnkeyService', () => ({
  getKernelSigner: () => ({ config: { turnkeyApiBaseUrl: 'https://api.turnkey.test' } }),
  // Turnkey's enclave sealing, a stand-in: it names the key, never the code.
  sealOtpCode: (...a: unknown[]) => mockSeal(...a),
}));
vi.mock('@turnkey/http', () => ({
  TurnkeyClient: class {
    getWhoami = mockWhoami;
    getUser = mockGetUser;
    updateUserPhoneNumber = vi.fn();
  },
  createActivityPoller: () => mockPoll,
}));

import {
  accountPhone,
  PHONE_SEAL_KEY,
  PhoneError,
  savePhone,
  sendPhoneCode,
  verifyPhoneCode,
} from '../phone';

const USER = { subOrganizationId: 'sub-1', walletAddress: '0xa' as const };
const PHONE = '+15551234567';
const answer = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status });

beforeEach(() => {
  vi.clearAllMocks();
  mockEnsure.mockResolvedValue({ kind: 'ready', session: { token: 't' } });
  mockWhoami.mockResolvedValue({ userId: 'u-1', organizationId: 'sub-1' });
  mockSeal.mockImplementation(
    async (_code: string, target: string, key: string) =>
      `sealed-to:${target}:for:${key}`,
  );
});

/** The key the code was sealed for, from the stand-in's bundle. */
const sealedFor = (bundle: string) => bundle.split(':for:')[1];

describe('sendPhoneCode and verifyPhoneCode', () => {
  it('POST the number, then the sealed code, to accounts v2 with the dauth session', async () => {
    mockFetch.mockResolvedValueOnce(
      answer(200, { otpId: 'otp-9', encryptionTarget: 'target-9' }),
    );
    await expect(sendPhoneCode(USER, PHONE)).resolves.toEqual({
      otpId: 'otp-9',
      encryptionTarget: 'target-9',
    });
    expect(mockFetch.mock.calls[0][0]).toBe('https://accounts.test/api/v2/me/phone/code');
    expect(JSON.parse(mockFetch.mock.calls[0][1].body)).toEqual({ phone: PHONE });

    mockFetch.mockResolvedValueOnce(answer(200, { verificationToken: 'jwt-1' }));
    await expect(verifyPhoneCode(USER, 'otp-9', '654321', 'target-9')).resolves.toEqual({
      verificationToken: 'jwt-1',
    });
    expect(mockFetch.mock.calls[1][0]).toBe(
      'https://accounts.test/api/v2/me/phone/verify',
    );
    const body = mockFetch.mock.calls[1][1].body as string;
    expect(body).not.toContain('654321');
    const { encryptedOtpBundle, ...rest } = JSON.parse(body);
    expect(rest).toEqual({ otpId: 'otp-9' });
    expect(encryptedOtpBundle).toMatch(/^sealed-to:target-9:for:/);
    expect(mockSeal).toHaveBeenCalledWith(
      '654321',
      'target-9',
      sealedFor(encryptedOtpBundle),
    );
  });

  it('seals each code with a fresh key pair of its own, not the session’s (the spec’s choice)', async () => {
    expect(PHONE_SEAL_KEY).toBe('fresh');
    mockFetch.mockImplementation(async () => answer(200, { verificationToken: 'jwt-1' }));
    await verifyPhoneCode(USER, 'otp-9', '654321', 'target-9');
    await verifyPhoneCode(USER, 'otp-9', '654321', 'target-9');
    const keys = mockFetch.mock.calls.map(([, init]) =>
      sealedFor(JSON.parse(init.body).encryptedOtpBundle),
    );
    keys.forEach((key) => expect(key).toMatch(/^0[23][0-9a-f]{64}$/));
    expect(keys[0]).not.toBe(keys[1]);
    expect(keys).not.toContain(SESSION_KEY);
  });

  it('can seal with the session’s own key instead, should Turnkey want the stamping key (Risk 1)', async () => {
    mockFetch.mockResolvedValue(answer(200, { verificationToken: 'jwt-1' }));
    await verifyPhoneCode(USER, 'otp-9', '654321', 'target-9', { sealWith: 'session' });
    expect(mockSeal).toHaveBeenCalledWith('654321', 'target-9', SESSION_KEY);
  });

  it('a target that won’t seal sends nothing, and says nothing of the code', async () => {
    mockSeal.mockRejectedValue(new Error('bundle signature failed for 654321'));
    const err = await verifyPhoneCode(USER, 'otp-9', '654321', 'target-9').catch(
      (e) => e,
    );
    expect(err).toBeInstanceOf(PhoneError);
    expect(err.kind).toBe('unavailable');
    expect(err.message).not.toContain('654321');
    expect(mockFetch).not.toHaveBeenCalled();
    expect(captureException).not.toHaveBeenCalled();
  });

  it.each([
    ['code', 400, 'invalid_number'],
    ['verify', 401, 'invalid_code'],
    ['code', 429, 'rate_limited'],
    ['verify', 503, 'unavailable'],
  ] as const)('%s answering %s is %s', async (step, status, kind) => {
    mockFetch.mockResolvedValue(answer(status, { error: { code: 'x', message: 'm' } }));
    const run =
      step === 'code'
        ? sendPhoneCode(USER, PHONE)
        : verifyPhoneCode(USER, 'o', '123456', 'target');
    await expect(run).rejects.toMatchObject({ name: 'PhoneError', kind });
  });

  it('without a v2 session nothing is sent: unavailable', async () => {
    mockEnsure.mockResolvedValue({ kind: 'unavailable', reason: 'no_session' });
    await expect(sendPhoneCode(USER, PHONE)).rejects.toMatchObject({
      kind: 'unavailable',
    });
    expect(mockFetch).not.toHaveBeenCalled();
  });
});

describe('savePhone', () => {
  it('the person saves the number on their own user, with the token', async () => {
    mockPoll.mockResolvedValue({ status: 'ACTIVITY_STATUS_COMPLETED' });
    await savePhone(USER, PHONE, 'jwt-1');
    expect(mockWhoami).toHaveBeenCalledWith({ organizationId: 'sub-1' });
    expect(mockPoll).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'ACTIVITY_TYPE_UPDATE_USER_PHONE_NUMBER',
        organizationId: 'sub-1',
        parameters: { userId: 'u-1', userPhoneNumber: PHONE, verificationToken: 'jwt-1' },
      }),
    );
  });

  it('a refusal from Turnkey is not_saved, reported without the number', async () => {
    mockPoll.mockRejectedValue(new Error(`refused for ${PHONE}`));
    const err = await savePhone(USER, PHONE, 'jwt-1').catch((e) => e);
    expect(err).toBeInstanceOf(PhoneError);
    expect(err.kind).toBe('not_saved');
    const reported = vi.mocked(captureException).mock.calls.map(([e]) => String(e));
    expect(reported.length).toBe(1);
    expect(reported.join()).not.toContain('5551234567');
  });

  it('an activity that did not complete is not_saved', async () => {
    mockPoll.mockResolvedValue({ status: 'ACTIVITY_STATUS_FAILED' });
    await expect(savePhone(USER, PHONE, 'jwt-1')).rejects.toMatchObject({
      kind: 'not_saved',
    });
  });
});

describe('accountPhone', () => {
  it("reads the person's own user", async () => {
    mockGetUser.mockResolvedValue({ user: { userPhoneNumber: PHONE } });
    await expect(accountPhone(USER)).resolves.toBe(PHONE);
    expect(mockGetUser).toHaveBeenCalledWith({ organizationId: 'sub-1', userId: 'u-1' });
    mockGetUser.mockResolvedValue({ user: { userPhoneNumber: '' } });
    await expect(accountPhone(USER)).resolves.toBeNull();
  });
});
