import type { Mock } from 'vitest';

import {
  ChallengeExpiredError,
  conditionalMediationAvailable,
  fetchPasskeyChallenge,
  findAccountByPasskey,
  getPasskeyAssertion,
  PasskeySignInUnavailableError,
} from '../passkeyLookup';

const response = (status: number, body: unknown): Response =>
  ({ ok: status < 400, status, json: async () => body }) as unknown as Response;

const bytes = (...values: number[]) => new Uint8Array(values).buffer;

let fetchMock: Mock;
let credentialsGet: Mock;

beforeEach(() => {
  fetchMock = vi.fn();
  (global as unknown as { fetch: Mock }).fetch = fetchMock;
  credentialsGet = vi.fn();
  Object.defineProperty(navigator, 'credentials', {
    configurable: true,
    value: { get: credentialsGet },
  });
});

describe('fetchPasskeyChallenge', () => {
  it('asks the accounts API for a fresh challenge, never a cached one', async () => {
    const challenge = { challenge: 'AQID', expiresAt: '2027-01-01T00:02:00Z' };
    fetchMock.mockResolvedValue(response(200, challenge));
    await expect(fetchPasskeyChallenge()).resolves.toEqual(challenge);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toMatch(/\/account\/passkey-challenge$/);
    expect(init).toMatchObject({ method: 'GET', cache: 'no-store' });
  });

  it('throws when there is no challenge to be had', async () => {
    fetchMock.mockResolvedValue(response(503, { error: 'Service unavailable' }));
    const error = await fetchPasskeyChallenge().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(PasskeySignInUnavailableError);
  });

  // accounts offers no passkey sign-in: none of its settings (a 404 with this
  // body), or a deployment from before the lookup (a plain 404).
  it.each([
    ['not configured', { error: 'Passkey sign-in is not configured' }],
    ['no such route', { error: 'Not found' }],
  ])('a 404 (%s) says passkey sign-in isn’t offered, by name', async (_, body) => {
    fetchMock.mockResolvedValue(response(404, body));
    const error = await fetchPasskeyChallenge().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(PasskeySignInUnavailableError);
    expect(error).toMatchObject({ name: 'PasskeySignInUnavailableError' });
  });
});

describe('getPasskeyAssertion', () => {
  it('asks for any of this site’s passkeys over the challenge, as bytes', async () => {
    credentialsGet.mockResolvedValue({
      id: 'cred-1',
      response: {
        clientDataJSON: bytes(1, 2, 3),
        authenticatorData: bytes(0xfb, 0xff),
        signature: bytes(4),
      },
    });

    await expect(getPasskeyAssertion('AQID')).resolves.toEqual({
      id: 'cred-1',
      response: { clientDataJSON: 'AQID', authenticatorData: '-_8', signature: 'BA' },
    });

    const { publicKey } = credentialsGet.mock.calls[0][0];
    expect(publicKey).toMatchObject({
      rpId: process.env.REACT_APP_RPCID_URL,
      allowCredentials: [],
      userVerification: 'preferred',
    });
    expect([...publicKey.challenge]).toEqual([1, 2, 3]);
  });

  it('passes the prompt’s refusal on (a cancel, say)', async () => {
    credentialsGet.mockRejectedValue(new DOMException('closed', 'NotAllowedError'));
    await expect(getPasskeyAssertion('AQID')).rejects.toMatchObject({
      name: 'NotAllowedError',
    });
  });

  it('throws when the browser answers with no passkey', async () => {
    credentialsGet.mockResolvedValue(null);
    await expect(getPasskeyAssertion('AQID')).rejects.toThrow();
  });

  it('gives the prompt a time limit', async () => {
    credentialsGet.mockResolvedValue(null);
    await getPasskeyAssertion('AQID').catch(() => {});
    const options = credentialsGet.mock.calls[0][0];
    expect(options.mediation).toBeUndefined();
    expect(options.publicKey.timeout).toBe(60_000);
  });

  it('asks for the email field’s autofill list, with no time limit, abortable', async () => {
    credentialsGet.mockResolvedValue(null);
    const controller = new AbortController();
    await getPasskeyAssertion('AQID', {
      conditional: true,
      signal: controller.signal,
    }).catch(() => {});
    const options = credentialsGet.mock.calls[0][0];
    expect(options).toMatchObject({
      mediation: 'conditional',
      signal: controller.signal,
    });
    expect(options.publicKey).toMatchObject({
      rpId: process.env.REACT_APP_RPCID_URL,
      allowCredentials: [],
      userVerification: 'preferred',
    });
    expect(options.publicKey).not.toHaveProperty('timeout');
  });
});

describe('conditionalMediationAvailable', () => {
  afterEach(() => Reflect.deleteProperty(window, 'PublicKeyCredential'));
  const withCheck = (check?: () => Promise<boolean>) =>
    Object.defineProperty(window, 'PublicKeyCredential', {
      configurable: true,
      value: Object.assign(function PublicKeyCredential() {}, {
        isConditionalMediationAvailable: check,
      }),
    });

  it('is true when the browser says so', async () => {
    withCheck(async () => true);
    await expect(conditionalMediationAvailable()).resolves.toBe(true);
  });

  it.each([
    ['says no', () => withCheck(async () => false)],
    ['has no check', () => withCheck(undefined)],
    ['throws', () => withCheck(() => Promise.reject(new Error('nope')))],
    ['has no WebAuthn', () => Reflect.deleteProperty(window, 'PublicKeyCredential')],
  ])('is false when the browser %s', async (_, setup) => {
    setup();
    await expect(conditionalMediationAvailable()).resolves.toBe(false);
  });
});

describe('findAccountByPasskey', () => {
  const ASSERTION = {
    id: 'cred-1',
    response: { clientDataJSON: 'cd', authenticatorData: 'ad', signature: 'sig' },
  };

  it('sends the assertion and returns the account it proves', async () => {
    fetchMock.mockResolvedValue(
      response(200, {
        email: 'jun@example.com',
        subOrganizationId: 'sub-jun',
        hasPasskey: true,
        emailVerified: true,
        isDeployed: true,
      }),
    );

    await expect(findAccountByPasskey('AQID', ASSERTION)).resolves.toEqual({
      email: 'jun@example.com',
      subOrganizationId: 'sub-jun',
      hasPasskey: true,
      emailVerified: true,
      smartContractAddress: null,
      walletAddress: null,
    });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toMatch(/\/account\/by-passkey$/);
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual({ challenge: 'AQID', credential: ASSERTION });
  });

  it.each([
    ['no email', { email: '', subOrganizationId: 'sub-jun', emailVerified: true }],
    ['no sub-organization', { email: 'jun@example.com', emailVerified: true }],
    [
      'an unverified email',
      { email: 'jun@example.com', subOrganizationId: 'sub-jun', emailVerified: false },
    ],
    ['no body', null],
  ])('refuses an answer with %s', async (_, body) => {
    fetchMock.mockResolvedValue(response(200, body));
    await expect(findAccountByPasskey('AQID', ASSERTION)).rejects.toThrow();
  });

  it('answers null for a passkey it doesn’t recognise', async () => {
    fetchMock.mockResolvedValue(response(404, { error: 'Passkey not recognised' }));
    await expect(findAccountByPasskey('AQID', ASSERTION)).resolves.toBeNull();
  });

  it('says passkey sign-in isn’t offered when accounts has none of its settings', async () => {
    fetchMock.mockResolvedValue(
      response(404, { error: 'Passkey sign-in is not configured' }),
    );
    const error = await findAccountByPasskey('AQID', ASSERTION).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(PasskeySignInUnavailableError);
    expect(error).toMatchObject({ name: 'PasskeySignInUnavailableError' });
  });

  it('says when accounts calls the challenge expired', async () => {
    fetchMock.mockResolvedValue(response(400, { error: 'Challenge expired' }));
    const error = await findAccountByPasskey('AQID', ASSERTION).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ChallengeExpiredError);
    expect(error).toMatchObject({ name: 'ChallengeExpiredError' });
  });

  it('an invalid challenge is a failure like any other', async () => {
    fetchMock.mockResolvedValue(response(400, { error: 'Invalid challenge' }));
    const error = await findAccountByPasskey('AQID', ASSERTION).catch((e: unknown) => e);
    expect(error).not.toBeInstanceOf(ChallengeExpiredError);
    expect(error).toMatchObject({ message: 'Invalid challenge' });
  });

  it('throws for anything else', async () => {
    fetchMock.mockResolvedValue(response(400, { error: 'Challenge expired' }));
    await expect(findAccountByPasskey('AQID', ASSERTION)).rejects.toThrow(
      'Challenge expired',
    );
  });
});

describe('time limits', () => {
  /** A fetch that answers only by being aborted. */
  const hangingFetch = () =>
    fetchMock.mockImplementation(
      (_url: string, init: RequestInit) =>
        new Promise((_, reject) =>
          init.signal?.addEventListener('abort', () =>
            reject(new DOMException('aborted', 'AbortError')),
          ),
        ),
    );

  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it.each([
    ['the challenge', () => fetchPasskeyChallenge(), 10_000],
    [
      'the lookup',
      () =>
        findAccountByPasskey('AQID', {
          id: 'cred-1',
          response: { clientDataJSON: 'cd', authenticatorData: 'ad', signature: 'sig' },
        }),
      15_000,
    ],
  ])('gives up on %s after its limit', async (_, call, limit) => {
    hangingFetch();
    const settled = call().catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync(limit - 1);
    expect(fetchMock.mock.calls[0][1].signal.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await expect(settled).resolves.toMatchObject({ name: 'AbortError' });
  });
});
