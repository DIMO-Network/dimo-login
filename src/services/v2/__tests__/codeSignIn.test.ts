import { ApiKeyStamper, SignatureFormat } from '@turnkey/api-key-stamper';
import { generateP256KeyPair, uncompressRawPublicKey } from '@turnkey/crypto';
import { uint8ArrayFromHexString } from '@turnkey/encoding';
// Turnkey's own builder, which the login's copy must match byte for byte.
import { getClientSignatureMessageForLogin } from '@turnkey/core';
import { captureMessage } from '@sentry/react';

import {
  AccountNeedsSupportError,
  forgetProvenCode,
  loginSignatureMessage,
  loginWithV2Code,
  NoAccountForEmailError,
  provenCode,
  requestV2Code,
  v2CodeSession,
  V2CodeError,
  verifyV2Code,
} from '../codeSignIn';
import type { SignInSteps } from '../../walletLoader';
import { DIMO_ACCOUNTS_BASE_URL } from '../../accountsBaseUrl';
import { resetReportOnce } from '../../../utils/reportOnce';

vi.mock('@sentry/react', () => ({ captureMessage: vi.fn() }));

const fetchMock = vi.fn();
beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  // Each test is a new page load: what was reported so far is forgotten.
  resetReportOnce();
});
afterEach(() => vi.unstubAllGlobals());

const answer = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers });

const b64url = (value: object) =>
  Buffer.from(JSON.stringify(value)).toString('base64url');
const TOKEN_EXP = Date.now() + 600_000;
/** A verification token as VERIFY_OTP_V2 issues it, bound to `publicKey`. */
const tokenFor = (publicKey: string, id = 'tok-1') =>
  `${b64url({ alg: 'ES256', typ: 'JWT' })}.${b64url({
    id,
    verification_type: 'OTP_TYPE_EMAIL',
    contact: 'a@b.co',
    organization_id: 'parent-org',
    public_key: publicKey,
    exp: String(TOKEN_EXP),
  })}.c2ln`;
/** Turnkey's session token for an OTP_LOGIN_V2 session. */
const SESSION_JWT = `${b64url({ alg: 'ES256' })}.${b64url({
  exp: Math.floor(Date.now() / 1000) + 1800,
  public_key: 'pub',
  session_type: 'SESSION_TYPE_READ_WRITE',
  user_id: 'user-1',
  organization_id: 'sub-1',
})}.c2ln`;

describe('requestV2Code', () => {
  it('POSTs the email and channel to /v2/email-codes and returns the codeId and the target to seal to', async () => {
    fetchMock.mockResolvedValue(
      answer(202, { codeId: 'c-1', encryptionTarget: 'target' }),
    );
    await expect(requestV2Code('a@b.co', 'sms')).resolves.toEqual({
      codeId: 'c-1',
      encryptionTarget: 'target',
    });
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

describe('verifyV2Code', () => {
  const args = { email: 'a@b.co', codeId: 'c-1', encryptedOtpBundle: 'sealed' };

  it('POSTs the sealed code to /v2/email-codes/verify and returns the token', async () => {
    fetchMock.mockResolvedValue(answer(200, { verificationToken: 'tok' }));
    await expect(verifyV2Code(args)).resolves.toEqual({ verificationToken: 'tok' });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`${DIMO_ACCOUNTS_BASE_URL}/v2/email-codes/verify`);
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual(args);
  });

  it.each([
    [401, 'invalid', undefined],
    [429, 'locked', 30],
    [503, 'unavailable', undefined],
  ])('a %s is %s', async (status, kind, retry) => {
    fetchMock.mockResolvedValue(
      answer(
        status,
        { error: { code: 'x', message: 'm' } },
        retry ? { 'Retry-After': String(retry) } : {},
      ),
    );
    await expect(verifyV2Code(args)).rejects.toMatchObject({
      name: 'V2CodeError',
      kind,
      retryAfterSeconds: retry,
      status,
    });
  });
});

describe('loginSignatureMessage', () => {
  // Fixed keys: core reads the payload with a base64 atob that drops base64url's
  // - and _, so the fixture's payload has neither (checked below).
  const publicKey = '03a1f3c5e7d9b2a4c6e8f0a2b4c6d8e0f2a4b6c8d0e2f4a6b8c0d2e4f6a8b0c2d4';
  const session = '02b7e9d1c3f5a7e9b1d3f5a7c9e1b3d5f7a9c1e3b5d7f9a1c3e5b7d9f1a3c5e7f9';
  const token = `${b64url({ alg: 'ES256', typ: 'JWT' })}.${b64url({
    id: 'a7c3e1f0-6b2d-4c8e-9f1a-2b3c4d5e6f70',
    verification_type: 'OTP_TYPE_EMAIL',
    contact: 'a@b.co',
    organization_id: 'parent-org',
    public_key: publicKey,
    exp: '1796000000000',
  })}.c2ln`;

  it('is @turnkey/core’s login message, byte for byte', () => {
    expect(token.split('.')[1]).not.toMatch(/[-_]/);
    expect(loginSignatureMessage(token, session)).toBe(
      getClientSignatureMessageForLogin({
        verificationToken: token,
        sessionPublicKey: session,
      }).message,
    );
    expect(loginSignatureMessage(token, publicKey)).toBe(
      `{"login":{"publicKey":"${publicKey}"},"tokenId":"a7c3e1f0-6b2d-4c8e-9f1a-2b3c4d5e6f70","type":"USAGE_TYPE_LOGIN"}`,
    );
  });
});

describe('loginSignatureMessage on any token', () => {
  it('reads a payload that uses base64url’s - and _', () => {
    const token = tokenFor('02ab', 'id?>~?>~');
    expect(token.split('.')[1]).toMatch(/[-_]/);
    expect(JSON.parse(loginSignatureMessage(token, '02ab')).tokenId).toBe('id?>~?>~');
  });

  it('refuses a token with no id', () => {
    const token = `${b64url({ alg: 'ES256' })}.${b64url({ public_key: '02ab' })}.c2ln`;
    expect(() => loginSignatureMessage(token, '02ab')).toThrow();
  });
});

describe('loginWithV2Code', () => {
  const args = {
    email: 'a@b.co',
    codeId: 'c-1',
    verificationToken: 'tok',
    sessionPublicKey: '02ab',
    clientSignature: {
      publicKey: '02ab',
      scheme: 'CLIENT_SIGNATURE_SCHEME_API_P256' as const,
      message: 'm',
      signature: 'sig',
    },
  };

  it('POSTs to /v2/login/email and returns the session answer', async () => {
    const body = {
      subOrganizationId: 'sub-1',
      walletAddress: '0xabc',
      did: 'did:dimo:x',
      session: SESSION_JWT,
      emailVerified: true,
      otherCredentials: false,
    };
    fetchMock.mockResolvedValue(answer(200, body));
    await expect(loginWithV2Code(args)).resolves.toMatchObject({
      subOrganizationId: 'sub-1',
      walletAddress: '0xabc',
      session: SESSION_JWT,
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
    expect(err).toMatchObject({ kind, retryAfterSeconds: retry, status });
  });

  // accounts' answer when the email has a Turnkey sub-org but no accounts record.
  const needsSupport = (headers: Record<string, string> = {}) =>
    answer(
      409,
      { error: { code: 'conflict', message: 'this account needs support to sign in' } },
      headers,
    );

  it('a 409 with no Retry-After is final: AccountNeedsSupportError, never a wrong code, reported once with the status only', async () => {
    fetchMock.mockImplementation(async () => needsSupport());
    const err = await loginWithV2Code(args).catch((e) => e);
    expect(err).toBeInstanceOf(AccountNeedsSupportError);
    expect(err).toMatchObject({ name: 'AccountNeedsSupportError' });
    expect(err).not.toBeInstanceOf(V2CodeError);
    expect(err.cause).toBeUndefined();
    await expect(loginWithV2Code(args)).rejects.toBeInstanceOf(AccountNeedsSupportError);
    expect(vi.mocked(captureMessage).mock.calls).toEqual([
      ['Code sign-in needs support', { level: 'error', extra: { status: 409 } }],
    ]);
  });

  it('a 409 with Retry-After is temporary: unavailable, and not reported', async () => {
    fetchMock.mockResolvedValue(needsSupport({ 'Retry-After': '5' }));
    await expect(loginWithV2Code(args)).rejects.toMatchObject({
      name: 'V2CodeError',
      kind: 'unavailable',
      status: 409,
    });
    expect(captureMessage).not.toHaveBeenCalled();
  });
});

/** The sign-in key this page makes, a real P-256 pair. */
const KEY = generateP256KeyPair();
const stamperOver = ({
  privateKey,
  publicKey,
}: {
  privateKey: string;
  publicKey: string;
}) => new ApiKeyStamper({ apiPublicKey: publicKey, apiPrivateKey: privateKey });
const sealOtpCode = vi.fn();
/** Sign-in steps with the real key and signing; sealing is Turnkey's, a stand-in here. */
const stepsFor = () =>
  ({
    generateP256KeyPair: () => KEY,
    sealOtpCode,
    getKeyPairStamper: stamperOver,
    signRaw: (key: { privateKey: string; publicKey: string }, message: string) =>
      stamperOver(key).sign(message, SignatureFormat.Raw),
  }) as unknown as SignInSteps;

/** accounts v2 as the contract has it: the sealed code gives a token bound to the sealing key. */
const accounts = (login: Record<string, unknown> = {}) =>
  fetchMock.mockImplementation(async (url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    if (url.endsWith('/v2/email-codes/verify')) {
      return answer(200, { verificationToken: tokenFor(KEY.publicKey) });
    }
    if (url.endsWith('/v2/login/email')) {
      return answer(200, {
        subOrganizationId: 'sub-1',
        walletAddress: '0xabc',
        did: 'did:dimo:x',
        session: SESSION_JWT,
        emailVerified: true,
        otherCredentials: false,
        ...login,
      });
    }
    throw new Error(`unexpected ${url} ${JSON.stringify(body)}`);
  });

const verifies = async (publicKey: string, message: string, signature: string) =>
  crypto.subtle.verify(
    { name: 'ECDSA', hash: 'SHA-256' },
    await crypto.subtle.importKey(
      'raw',
      new Uint8Array(uncompressRawPublicKey(uint8ArrayFromHexString(publicKey))),
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['verify'],
    ),
    new Uint8Array(uint8ArrayFromHexString(signature)),
    new TextEncoder().encode(message),
  );

describe('v2CodeSession on Turnkey’s current flow', () => {
  const user = {
    email: 'a@b.co',
    subOrganizationId: '',
    hasPasskey: false,
    walletAddress: null,
    smartContractAddress: null,
    emailVerified: false,
  };
  const code = { otpId: 'c-1', otpCode: '123456', encryptionTarget: 'target' };

  beforeEach(() => {
    sealOtpCode.mockResolvedValue('sealed-bundle');
  });

  it('seals the code with the sign-in key, then signs the login with it; the code itself never leaves', async () => {
    accounts();
    await v2CodeSession(user, code, stepsFor());

    expect(sealOtpCode).toHaveBeenCalledWith('123456', 'target', KEY.publicKey);
    const posts = fetchMock.mock.calls.map(([url, init]) => ({
      url: String(url),
      body: String(init.body),
    }));
    expect(posts.map(({ url }) => url)).toEqual([
      `${DIMO_ACCOUNTS_BASE_URL}/v2/email-codes/verify`,
      `${DIMO_ACCOUNTS_BASE_URL}/v2/login/email`,
    ]);
    posts.forEach(({ body }) => expect(body).not.toContain('123456'));

    expect(JSON.parse(posts[0].body)).toEqual({
      email: 'a@b.co',
      codeId: 'c-1',
      encryptedOtpBundle: 'sealed-bundle',
    });

    const login = JSON.parse(posts[1].body);
    const token = tokenFor(KEY.publicKey);
    const message = `{"login":{"publicKey":"${KEY.publicKey}"},"tokenId":"tok-1","type":"USAGE_TYPE_LOGIN"}`;
    expect(login).toEqual({
      email: 'a@b.co',
      codeId: 'c-1',
      verificationToken: token,
      sessionPublicKey: KEY.publicKey,
      clientSignature: {
        publicKey: KEY.publicKey,
        scheme: 'CLIENT_SIGNATURE_SCHEME_API_P256',
        message,
        signature: expect.stringMatching(/^[0-9a-f]{128}$/),
      },
    });
    // The session key is compressed P-256, the form Turnkey's API keys take.
    expect(KEY.publicKey).toMatch(/^0[23][0-9a-f]{64}$/);
    await expect(
      verifies(KEY.publicKey, message, login.clientSignature.signature),
    ).resolves.toBe(true);
  });

  it('keeps the sign-in key as the session: stored as an otp_session, and the stamper over it', async () => {
    accounts();
    const { session, stamper } = await v2CodeSession(user, code, stepsFor());

    expect(session).toEqual({
      sessionType: 'otp_session',
      privateKey: KEY.privateKey,
      publicKey: KEY.publicKey,
      session: SESSION_JWT,
    });
    expect(stamper).toBeInstanceOf(ApiKeyStamper);
    expect(stamper).toMatchObject({
      apiPublicKey: KEY.publicKey,
      apiPrivateKey: KEY.privateKey,
    });
  });

  it('takes the key to use, such as the one a phone was proven with, and makes no other', async () => {
    accounts();
    const held = generateP256KeyPair();
    const generate = vi.fn();
    const { session } = await v2CodeSession(
      user,
      code,
      { ...stepsFor(), generateP256KeyPair: generate } as SignInSteps,
      { privateKey: held.privateKey, publicKey: held.publicKey },
    );
    expect(generate).not.toHaveBeenCalled();
    expect(sealOtpCode).toHaveBeenCalledWith('123456', 'target', held.publicKey);
    expect(JSON.parse(String(fetchMock.mock.calls[1][1].body)).sessionPublicKey).toBe(
      held.publicKey,
    );
    expect(session).toMatchObject({
      privateKey: held.privateKey,
      publicKey: held.publicKey,
    });
  });

  it('a wrong code is invalid, and no login is tried', async () => {
    fetchMock.mockResolvedValue(answer(401, { error: { code: 'x', message: 'm' } }));
    await expect(v2CodeSession(user, code, stepsFor())).rejects.toMatchObject({
      kind: 'invalid',
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('a target that won’t seal sends nothing, and says nothing of the code', async () => {
    sealOtpCode.mockRejectedValue(new Error('signature verification failed for 123456'));
    const err = await v2CodeSession(user, code, stepsFor()).catch((e) => e);
    expect(err).toBeInstanceOf(V2CodeError);
    expect(err.kind).toBe('unavailable');
    expect(err.message).not.toContain('123456');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('without the target to seal to, sends nothing', async () => {
    const err = await v2CodeSession(
      user,
      { otpId: 'c-1', otpCode: '123456' },
      stepsFor(),
    ).catch((e) => e);
    expect(err).toMatchObject({ name: 'V2CodeError', kind: 'unavailable' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('an answer without a session is unavailable', async () => {
    accounts({ session: undefined, credentialBundle: 'bundle' });
    await expect(v2CodeSession(user, code, stepsFor())).rejects.toMatchObject({
      name: 'V2CodeError',
      kind: 'unavailable',
    });
  });
});

describe('a login accounts couldn’t finish', () => {
  const user = {
    email: 'a@b.co',
    subOrganizationId: '',
    hasPasskey: false,
    walletAddress: null,
    smartContractAddress: null,
    emailVerified: false,
  };
  const code = { otpId: 'c-retry', otpCode: '123456', encryptionTarget: 'target' };
  const urls = () => fetchMock.mock.calls.map(([url]) => String(url));
  const VERIFY = `${DIMO_ACCOUNTS_BASE_URL}/v2/email-codes/verify`;
  const LOGIN = `${DIMO_ACCOUNTS_BASE_URL}/v2/login/email`;
  /** accounts verifies the code, then answers /login/email with `first`, then signs in. */
  const loginFailsOnce = (first: () => Response | Promise<Response>) => {
    let logins = 0;
    fetchMock.mockImplementation(async (url: string) => {
      if (url.endsWith('/v2/email-codes/verify')) {
        return answer(200, { verificationToken: tokenFor(KEY.publicKey) });
      }
      logins += 1;
      if (logins === 1) return first();
      return answer(200, {
        subOrganizationId: 'sub-1',
        walletAddress: '0xabc',
        did: null,
        session: SESSION_JWT,
        emailVerified: true,
        otherCredentials: false,
      });
    });
  };

  beforeEach(() => {
    sealOtpCode.mockResolvedValue('sealed-bundle');
    forgetProvenCode(code.otpId);
  });

  // accounts gives the code back when no session opened: the same request
  // can be sent again, while the code itself can't be verified twice.
  it.each([
    [
      'a 503',
      () => answer(503, { error: { code: 'unavailable', message: 'try again shortly' } }),
    ],
    [
      'a 500',
      () =>
        answer(500, { error: { code: 'internal', message: 'Internal server error' } }),
    ],
    [
      'a 429',
      () =>
        answer(
          429,
          { error: { code: 'rate_limited', message: 'slow down' } },
          { 'Retry-After': '10' },
        ),
    ],
    [
      'a 409 with Retry-After',
      () =>
        answer(
          409,
          { error: { code: 'conflict', message: 'busy' } },
          { 'Retry-After': '5' },
        ),
    ],
    [
      'the network',
      () => {
        throw new TypeError('Failed to fetch');
      },
    ],
  ])(
    'after %s, the next try sends only /login/email, with the same proof',
    async (_, first) => {
      loginFailsOnce(first);
      await expect(v2CodeSession(user, code, stepsFor())).rejects.toBeTruthy();
      const { session } = await v2CodeSession(user, code, stepsFor());

      expect(session.session).toBe(SESSION_JWT);
      expect(urls()).toEqual([VERIFY, LOGIN, LOGIN]);
      expect(sealOtpCode).toHaveBeenCalledTimes(1);
      const [, firstLogin, retry] = fetchMock.mock.calls.map(([, init]) => init.body);
      expect(retry).toBe(firstLogin);
      // Signed in: nothing of the proof is kept.
      expect(provenCode(code.otpId)).toBeNull();
    },
  );

  it('a 401 from /login/email forgets the proof: the next try checks the code again', async () => {
    loginFailsOnce(() =>
      answer(401, {
        error: { code: 'unauthenticated', message: 'invalid or expired code' },
      }),
    );
    await expect(v2CodeSession(user, code, stepsFor())).rejects.toMatchObject({
      kind: 'invalid',
    });
    expect(provenCode(code.otpId)).toBeNull();
    await v2CodeSession(user, code, stepsFor());
    expect(urls()).toEqual([VERIFY, LOGIN, VERIFY, LOGIN]);
  });

  it('the proof is the email’s own: another email checks its code again', async () => {
    loginFailsOnce(() => answer(503, { error: { code: 'unavailable', message: 'm' } }));
    await expect(v2CodeSession(user, code, stepsFor())).rejects.toBeTruthy();
    await v2CodeSession({ ...user, email: 'other@b.co' }, code, stepsFor());
    expect(urls()).toEqual([VERIFY, LOGIN, VERIFY, LOGIN]);
  });

  it('a 503 is unavailable with its status: no wrong code', async () => {
    loginFailsOnce(() => answer(503, { error: { code: 'unavailable', message: 'm' } }));
    await expect(v2CodeSession(user, code, stepsFor())).rejects.toMatchObject({
      name: 'V2CodeError',
      kind: 'unavailable',
      status: 503,
    });
  });
});

describe('v2CodeSession', () => {
  const steps = stepsFor();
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
  const session = async (extra: Record<string, unknown>) => {
    sealOtpCode.mockResolvedValue('sealed-bundle');
    accounts(extra);
    return (
      await v2CodeSession(
        user,
        { otpId: 'c-1', otpCode: '123456', encryptionTarget: 'target' },
        steps,
      )
    ).account;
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

describe('a proven code for an email with no account', () => {
  const user = {
    email: 'new@b.co',
    subOrganizationId: '',
    hasPasskey: false,
    walletAddress: null,
    smartContractAddress: null,
    emailVerified: false,
  };
  const code = { otpId: 'c-new', otpCode: '123456', encryptionTarget: 'target' };
  const noAccount = () =>
    fetchMock.mockImplementation(async (url: string) =>
      url.endsWith('/v2/email-codes/verify')
        ? answer(200, { verificationToken: tokenFor(KEY.publicKey) })
        : answer(404, {
            error: { code: 'not_found', message: 'no account for this email' },
          }),
    );

  beforeEach(() => {
    sealOtpCode.mockResolvedValue('sealed-bundle');
  });

  it('is NoAccountForEmailError, and the proof it sent is kept by codeId for the sign-up', async () => {
    noAccount();
    await expect(v2CodeSession(user, code, stepsFor())).rejects.toBeInstanceOf(
      NoAccountForEmailError,
    );
    const login = JSON.parse(String(fetchMock.mock.calls[1][1].body));
    expect(provenCode('c-new')).toEqual({
      verificationToken: login.verificationToken,
      sessionKey: { privateKey: KEY.privateKey, publicKey: KEY.publicKey },
      clientSignature: login.clientSignature,
    });
    forgetProvenCode('c-new');
    expect(provenCode('c-new')).toBeNull();
  });

  it('keeps only the latest proof', async () => {
    noAccount();
    await v2CodeSession(user, code, stepsFor()).catch(() => {});
    await v2CodeSession(user, { ...code, otpId: 'c-newer' }, stepsFor()).catch(() => {});
    expect(provenCode('c-new')).toBeNull();
    expect(provenCode('c-newer')).not.toBeNull();
  });

  it('the error carries nothing of the proof: no key, token or signature anywhere, and no cause', async () => {
    noAccount();
    const error = (await v2CodeSession(user, code, stepsFor()).catch(
      (e: unknown) => e,
    )) as NoAccountForEmailError;
    const proof = provenCode('c-new')!;
    const surfaces = [
      String(error),
      error.message,
      error.stack ?? '',
      JSON.stringify(error),
      JSON.stringify({ ...error }),
      Object.getOwnPropertyNames(error)
        .map((name) => String((error as unknown as Record<string, unknown>)[name]))
        .join(' '),
    ].join('\n');
    for (const secret of [
      proof.sessionKey.privateKey,
      proof.verificationToken,
      proof.clientSignature.signature,
    ]) {
      expect(surfaces).not.toContain(secret);
    }
    expect(error.cause).toBeUndefined();
    expect(error).not.toHaveProperty('proof');
    expect(error.name).toBe('NoAccountForEmailError');
  });

  it('a 409 (a sub-org accounts has no record of) is AccountNeedsSupportError, and keeps no proof', async () => {
    fetchMock.mockImplementation(async (url: string) =>
      url.endsWith('/v2/email-codes/verify')
        ? answer(200, { verificationToken: tokenFor(KEY.publicKey) })
        : answer(409, {
            error: { code: 'conflict', message: 'this account needs support to sign in' },
          }),
    );
    await expect(
      v2CodeSession(user, { ...code, otpId: 'c-409' }, stepsFor()),
    ).rejects.toBeInstanceOf(AccountNeedsSupportError);
    expect(provenCode('c-409')).toBeNull();
  });

  it('a 404 that isn’t not_found is unavailable, and keeps no proof', async () => {
    fetchMock.mockImplementation(async (url: string) =>
      url.endsWith('/v2/email-codes/verify')
        ? answer(200, { verificationToken: tokenFor(KEY.publicKey) })
        : answer(404, { error: { code: 'other', message: 'no route' } }),
    );
    await expect(
      v2CodeSession(user, { ...code, otpId: 'c-404' }, stepsFor()),
    ).rejects.toMatchObject({ name: 'V2CodeError', kind: 'unavailable' });
    expect(provenCode('c-404')).toBeNull();
  });
});
