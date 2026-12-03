import {
  loginWithV2Code,
  requestV2Code,
  v2CodeSession,
  V2CodeError,
} from '../codeSignIn';
import type { SignInSteps } from '../../walletLoader';
import { DIMO_ACCOUNTS_BASE_URL } from '../../accountsBaseUrl';

const fetchMock = vi.fn();
beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

const answer = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers });

describe('requestV2Code', () => {
  it('POSTs the email and channel to /v2/email-codes and returns the codeId', async () => {
    fetchMock.mockResolvedValue(answer(202, { codeId: 'c-1' }));
    await expect(requestV2Code('a@b.co', 'sms')).resolves.toEqual({ codeId: 'c-1' });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`${DIMO_ACCOUNTS_BASE_URL}/v2/email-codes`);
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual({ email: 'a@b.co', channel: 'sms' });
  });

  it('a 429 is locked, with Retry-After', async () => {
    fetchMock.mockResolvedValue(
      answer(
        429,
        { error: { code: 'rate_limited', message: 'slow down' } },
        { 'Retry-After': '60' },
      ),
    );
    await expect(requestV2Code('a@b.co', 'email')).rejects.toMatchObject({
      kind: 'locked',
      retryAfterSeconds: 60,
    });
  });
});

describe('loginWithV2Code', () => {
  const args = {
    email: 'a@b.co',
    codeId: 'c-1',
    code: '123456',
    sessionPublicKey: '04ab',
  };

  it('POSTs to /v2/login/email and returns the session answer', async () => {
    const body = {
      subOrganizationId: 'sub-1',
      walletAddress: '0xabc',
      did: 'did:dimo:x',
      credentialBundle: 'bundle',
      emailVerified: true,
      otherCredentials: false,
    };
    fetchMock.mockResolvedValue(answer(200, body));
    await expect(loginWithV2Code(args)).resolves.toMatchObject({
      subOrganizationId: 'sub-1',
      walletAddress: '0xabc',
      credentialBundle: 'bundle',
    });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`${DIMO_ACCOUNTS_BASE_URL}/v2/login/email`);
    expect(JSON.parse(init.body)).toEqual(args);
  });

  it.each([
    [401, 'invalid', undefined],
    [429, 'locked', 120],
    [503, 'unavailable', undefined],
  ])('a %s is %s', async (status, kind, retry) => {
    fetchMock.mockResolvedValue(
      answer(
        status,
        { error: { code: 'x', message: 'm' } },
        retry ? { 'Retry-After': String(retry) } : {},
      ),
    );
    const err = await loginWithV2Code(args).catch((e) => e);
    expect(err).toBeInstanceOf(V2CodeError);
    expect(err).toMatchObject({ kind, retryAfterSeconds: retry });
  });
});

describe('v2CodeSession', () => {
  const steps = {
    generateP256KeyPair: () => ({ publicKeyUncompressed: '04ab', privateKey: 'priv' }),
    getApiKeyStamper: () => ({ stamp: 'api' }),
  } as unknown as SignInSteps;
  // With passkeys left from an account looked up before: never this one's.
  const user = {
    email: 'a@b.co',
    subOrganizationId: '',
    hasPasskey: true,
    walletAddress: null,
    smartContractAddress: null,
    emailVerified: false,
    credentialIds: ['stale'],
  };
  const login = {
    subOrganizationId: 'sub-1',
    walletAddress: '0xabc',
    did: 'did:dimo:x',
    credentialBundle: 'bundle',
    emailVerified: true,
  };
  const session = async (extra: Record<string, unknown>) => {
    fetchMock.mockResolvedValue(answer(200, { ...login, ...extra }));
    return (await v2CodeSession(user, { otpId: 'c-1', otpCode: '123456' }, steps))
      .account;
  };

  it('keeps the account’s passkeys when accounts says which they are', async () => {
    await expect(
      session({ hasPasskey: true, credentialIds: ['cred-1', 'cred-2'] }),
    ).resolves.toMatchObject({
      subOrganizationId: 'sub-1',
      hasPasskey: true,
      credentialIds: ['cred-1', 'cred-2'],
    });
    await expect(
      session({ hasPasskey: false, credentialIds: [] }),
    ).resolves.toMatchObject({
      hasPasskey: false,
      credentialIds: [],
    });
  });

  it.each([
    ['says nothing of them (an older accounts)', {}],
    ['gives no list', { hasPasskey: true }],
    ['gives no hasPasskey', { credentialIds: [] }],
    ['gives a list that isn’t one of IDs', { hasPasskey: false, credentialIds: [1] }],
    ['gives hasPasskey as a string', { hasPasskey: 'true', credentialIds: [] }],
  ])('leaves them unknown when accounts %s', async (_, extra) => {
    const account = await session(extra);
    expect(account.hasPasskey).toBe(false);
    expect(account).not.toHaveProperty('credentialIds');
  });
});
