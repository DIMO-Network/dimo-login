import type { Mock } from 'vitest';
import {
  addAuthenticator,
  createAccount,
  fetchUserDetails,
  providerAccountMoved,
  registerAccount,
  sendOtp,
  verifyAccountEmail,
} from '../accountsService';

const ok = (body: unknown): Response =>
  ({ ok: true, status: 200, json: async () => body }) as unknown as Response;

const fail = (status: number, body: unknown): Response =>
  ({ ok: false, status, json: async () => body }) as unknown as Response;

const ARGS = {
  email: 'a@b.co',
  otpId: 'otp-1',
  otpCode: '123456',
  key: 'pub',
  attestation: { credentialId: 'c' },
  challenge: 'ch',
};

describe('accountsService verified sign-up calls', () => {
  let fetchMock: Mock;

  beforeEach(() => {
    fetchMock = vi.fn();
    (global as unknown as { fetch: Mock }).fetch = fetchMock;
  });

  it('registerAccount asks for a code without deploying anything', async () => {
    fetchMock.mockResolvedValue(ok({ otpId: 'otp-1' }));
    await expect(registerAccount('a@b.co', 'pub')).resolves.toEqual({ otpId: 'otp-1' });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toMatch(/\/account\/email$/);
    expect(JSON.parse(init.body)).toEqual({
      email: 'a@b.co',
      key: 'pub',
      origin: 'DIMO',
      deployAccount: false,
    });
  });

  it('verifyAccountEmail sends the code and the passkey together', async () => {
    fetchMock.mockResolvedValue(ok({}));
    await verifyAccountEmail(ARGS);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toMatch(/\/account\/verify-email$/);
    expect(JSON.parse(init.body)).toEqual({
      email: 'a@b.co',
      otpId: 'otp-1',
      otpCode: '123456',
      key: 'pub',
      attestation: { credentialId: 'c' },
      encodedChallenge: 'ch',
      deployAccount: true,
    });
  });

  it('verifyAccountEmail throws AccountVerifyError with the server reason', async () => {
    fetchMock.mockResolvedValue(fail(400, { error: 'Invalid OTP code' }));
    await expect(verifyAccountEmail(ARGS)).rejects.toMatchObject({
      name: 'AccountVerifyError',
      message: 'Invalid OTP code',
    });
  });

  describe('createAccount with a proof token', () => {
    const FLAG = 'REACT_APP_SIGN_UP_PROOF';
    const create = () =>
      createAccount({
        email: 'a@b.co',
        apiKey: 'k',
        attestation: {},
        challenge: 'ch',
        deployAccount: true,
        proofToken: 'tok',
      });

    afterEach(() => {
      delete process.env[FLAG];
    });

    it('sends it with REACT_APP_SIGN_UP_PROOF=true', async () => {
      process.env[FLAG] = 'true';
      fetchMock.mockResolvedValue(ok({ subOrganizationId: 's', hasPasskey: true }));
      await create();
      expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe('Bearer tok');
    });

    // The accounts API in production allows no Authorization header: the
    // browser would refuse the request before it was sent.
    it.each([undefined, 'false', 'TRUE'])(
      'leaves it out with the flag %s, as the login always has',
      async (value) => {
        if (value !== undefined) process.env[FLAG] = value;
        fetchMock.mockResolvedValue(ok({ subOrganizationId: 's', hasPasskey: true }));
        await create();
        const [, init] = fetchMock.mock.calls[0];
        expect(init.headers).toEqual({ 'Content-Type': 'application/json' });
        expect(JSON.parse(init.body)).toMatchObject({
          email: 'a@b.co',
          deployAccount: true,
        });
      },
    );
  });

  it('fetchUserDetails reports an unverified account and encodes the email', async () => {
    fetchMock.mockResolvedValue(
      ok({ subOrganizationId: 's', hasPasskey: false, emailVerified: false }),
    );
    await expect(fetchUserDetails('a+b@c.co')).resolves.toMatchObject({
      emailVerified: false,
    });
    expect(fetchMock.mock.calls[0][0]).toMatch(/\/account\/a%2Bb%40c\.co$/);
  });

  it('fetchUserDetails passes on the recorded passkeys’ credential IDs', async () => {
    fetchMock.mockResolvedValue(
      ok({
        subOrganizationId: 's',
        hasPasskey: true,
        emailVerified: true,
        authenticators: [
          { credentialId: 'cred-1', transports: [], creationDate: '2025-01-01' },
          { credentialId: 'cred-2', transports: [], creationDate: '2025-02-01' },
        ],
      }),
    );
    await expect(fetchUserDetails('a@b.co')).resolves.toMatchObject({
      credentialIds: ['cred-1', 'cred-2'],
    });
  });

  it('fetchUserDetails leaves credentialIds out when the API sends no list', async () => {
    fetchMock.mockResolvedValue(ok({ subOrganizationId: 's', hasPasskey: true }));
    const user = await fetchUserDetails('a@b.co');
    expect(user).not.toHaveProperty('credentialIds');
  });
});

describe('addAuthenticator', () => {
  let fetchMock: Mock;
  const SIGNED = {
    url: 'https://api.turnkey.com/public/v1/submit/create_authenticators',
    body: '{"type":"ACTIVITY_TYPE_CREATE_AUTHENTICATORS_V2"}',
    stamp: { stampHeaderName: 'X-Stamp', stampHeaderValue: 'stamp' },
  };

  beforeEach(() => {
    fetchMock = vi.fn();
    (global as unknown as { fetch: Mock }).fetch = fetchMock;
  });

  it('posts the email and the signed request, with no bearer token', async () => {
    fetchMock.mockResolvedValue({ ...ok({ subOrganizationId: 's' }), status: 201 });
    await addAuthenticator('a@b.co', SIGNED);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toMatch(/\/account\/authenticator$/);
    expect(init.method).toBe('POST');
    expect(init.headers).not.toHaveProperty('Authorization');
    expect(JSON.parse(init.body)).toEqual({
      email: 'a@b.co',
      signedCreateAuthenticatorsRequest: SIGNED,
    });
  });

  it('gives up after 30 seconds', async () => {
    vi.useFakeTimers();
    try {
      fetchMock.mockImplementation(
        (_url: string, init: RequestInit) =>
          new Promise((_, reject) =>
            init.signal?.addEventListener('abort', () =>
              reject(new DOMException('aborted', 'AbortError')),
            ),
          ),
      );
      const settled = addAuthenticator('a@b.co', SIGNED).catch((error: unknown) => error);
      await vi.advanceTimersByTimeAsync(29_999);
      expect(fetchMock.mock.calls[0][1].signal.aborted).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      await expect(settled).resolves.toMatchObject({ name: 'AbortError' });
    } finally {
      vi.useRealTimers();
    }
  });

  it('throws with the server’s reason', async () => {
    fetchMock.mockResolvedValue(
      fail(409, { error: 'Existing passkeys are not recorded' }),
    );
    await expect(addAuthenticator('a@b.co', SIGNED)).rejects.toThrow(
      'Existing passkeys are not recorded',
    );
  });

  it('throws even when the error body isn’t JSON', async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      status: 502,
      json: async () => {
        throw new SyntaxError('not json');
      },
    });
    await expect(addAuthenticator('a@b.co', SIGNED)).rejects.toThrow(
      'Could not add the passkey',
    );
  });
});

describe('text-message codes (v1)', () => {
  let fetchMock: Mock;
  beforeEach(() => {
    fetchMock = vi.fn();
    (global as unknown as { fetch: Mock }).fetch = fetchMock;
  });

  it('sendOtp asks for an SMS code with otpType OTP_TYPE_SMS', async () => {
    fetchMock.mockResolvedValue(ok({ otpId: 'otp-1' }));
    await sendOtp('a@b.co', 'OTP_TYPE_SMS');
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
      email: 'a@b.co',
      otpType: 'OTP_TYPE_SMS',
    });
  });

  it('sendOtp without a type sends the body it always has', async () => {
    fetchMock.mockResolvedValue(ok({ otpId: 'otp-1' }));
    await sendOtp('a@b.co');
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ email: 'a@b.co' });
  });

  it('fetchUserDetails keeps whether the account has a phone', async () => {
    fetchMock.mockResolvedValue(
      ok({
        subOrganizationId: 's',
        hasPasskey: false,
        emailVerified: true,
        hasPhone: true,
      }),
    );
    expect(await fetchUserDetails('a@b.co')).toMatchObject({ hasPhone: true });
  });
});

describe('providerAccountMoved', () => {
  let fetchMock: Mock;

  beforeEach(() => {
    fetchMock = vi.fn();
    (global as unknown as { fetch: Mock }).fetch = fetchMock;
  });

  it('asks accounts v2 with the token whether its email’s account moved', async () => {
    fetchMock.mockResolvedValue(ok({ moved: true }));
    await expect(providerAccountMoved('id-token')).resolves.toBe(true);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toMatch(/\/v2\/login\/provider$/);
    expect(init.method).toBe('POST');
    expect(init.headers).toMatchObject({ 'Content-Type': 'application/json' });
    expect(JSON.parse(init.body)).toEqual({ idToken: 'id-token' });
  });

  it('is false when accounts says it didn’t move', async () => {
    fetchMock.mockResolvedValue(ok({ moved: false }));
    await expect(providerAccountMoved('id-token')).resolves.toBe(false);
  });

  it.each([
    ['no answer it can read', () => ok(null)],
    ['moved as a string', () => ok({ moved: 'true' })],
    ['a 404 (an accounts without the route)', () => fail(404, {})],
    ['a 401', () => fail(401, { error: { code: 'unauthenticated' } })],
    ['a 429', () => fail(429, {})],
  ])('is unknown (null) for %s', async (_, answer) => {
    fetchMock.mockResolvedValue(answer());
    await expect(providerAccountMoved('id-token')).resolves.toBeNull();
  });

  it('is unknown when the request fails (offline, CORS)', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(providerAccountMoved('id-token')).resolves.toBeNull();
  });

  it('gives up after 10 s, as unknown', async () => {
    vi.useFakeTimers();
    try {
      fetchMock.mockImplementation(
        (_url: string, init: RequestInit) =>
          new Promise((_, reject) =>
            init.signal?.addEventListener('abort', () =>
              reject(new DOMException('aborted', 'AbortError')),
            ),
          ),
      );
      const answer = providerAccountMoved('id-token');
      await vi.advanceTimersByTimeAsync(9_999);
      expect(fetchMock.mock.calls[0][1].signal.aborted).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      await expect(answer).resolves.toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});
