/**
 * accounts v2's session calls through the real SDK (0.11.0), against a fake
 * network: every request line, header and body is checked.
 */
import { WebauthnStamper } from '@turnkey/webauthn-stamper';

import {
  AccountNotDeployedError,
  addPasskey,
  ensureDeployed,
  passkeyAccount,
  readAccount,
  recordSignIn,
  SignUpNeedsSupportError,
  signUpWithProvenCode,
  PasskeyNotConfiguredError,
  PasskeySignInRefusedError,
  startPasskeySession,
  UnknownPasskeyError,
} from '../accountSession';
import {
  AccountNeedsSupportError,
  NoAccountForEmailError,
  provenCode,
  v2CodeSession,
} from '../codeSignIn';
import { resetReportOnce } from '../../../utils/reportOnce';
import {
  ADDRESS,
  codeSteps,
  json,
  meAnswer,
  sealedFor,
  sessionJwt,
  tokenFor,
} from './codeFixtures';

// Hoisted above the imports by vitest.
const sentry = vi.hoisted(() => ({
  addBreadcrumb: vi.fn(),
  captureException: vi.fn(),
  captureMessage: vi.fn(),
}));
vi.mock('@sentry/react', () => sentry);

const ACCOUNTS = 'https://accounts.dev.dimo.org';
const TURNKEY = 'https://api.turnkey.com';
const SESSION = sessionJwt('sub-1');

type Call = { method: string; url: string; init: RequestInit };
let calls: Call[];
let route: (call: Call) => Response | Promise<Response>;

const lines = () => calls.map(({ method, url }) => `${method} ${url}`);
const bodyOf = (call: Call) => JSON.parse(String(call.init.body));
const headersOf = (call: Call) => new Headers(call.init.headers);

beforeEach(() => {
  // Each test is a new page load: what was reported so far is forgotten.
  resetReportOnce();
  calls = [];
  route = () => json(500, {});
  process.env.REACT_APP_TURNKEY_PARENT_ORG_ID = 'parent-org';
  process.env.REACT_APP_RPCID_URL = 'dimo.org';
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
      const call = { method: init.method ?? 'GET', url: String(input), init };
      calls.push(call);
      return route(call);
    }),
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  delete process.env.REACT_APP_TURNKEY_PARENT_ORG_ID;
});

/**
 * A code proven for `email`, which has no account: /login/email answers 404
 * not_found, and the proof stays in codeSignIn's memory for the sign-up.
 */
const proveCodeWithNoAccount = async (email: string, codeId: string) => {
  const saved = route;
  route = ({ url, init }) =>
    url.endsWith('/v2/email-codes/verify')
      ? json(200, {
          verificationToken: tokenFor(
            sealedFor(JSON.parse(String(init.body)).encryptedOtpBundle),
          ),
        })
      : json(404, { error: { code: 'not_found', message: 'no account for this email' } });
  await expect(
    v2CodeSession(
      {
        email,
        subOrganizationId: '',
        hasPasskey: false,
        walletAddress: null,
        smartContractAddress: null,
        emailVerified: false,
      },
      { otpId: codeId, otpCode: '123456', encryptionTarget: 'target' },
      codeSteps(),
    ),
  ).rejects.toBeInstanceOf(NoAccountForEmailError);
  route = saved;
  calls = [];
  const proof = provenCode(codeId);
  expect(proof).not.toBeNull();
  return proof!;
};

describe('readAccount', () => {
  it('GETs /api/v2/me with the session as Bearer', async () => {
    route = () => json(200, meAnswer());
    await expect(readAccount(SESSION)).resolves.toMatchObject({
      subOrganizationId: 'sub-1',
    });
    expect(lines()).toEqual([`GET ${ACCOUNTS}/api/v2/me`]);
    expect(headersOf(calls[0]).get('authorization')).toBe(`Bearer ${SESSION}`);
  });

  // accounts' final 409 on /me: two accounts record the session's sub-org.
  it('a 409 without Retry-After is final: AccountNeedsSupportError, reported once with the status only', async () => {
    route = () =>
      json(409, {
        error: {
          code: 'conflict',
          message: `ambiguous account; contact support ${SESSION}`,
        },
      });
    const error = await readAccount(SESSION).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AccountNeedsSupportError);
    await expect(readAccount(SESSION)).rejects.toBeInstanceOf(AccountNeedsSupportError);
    expect(sentry.captureMessage.mock.calls).toEqual([
      ['Account needs support (GET /v2/me)', { level: 'error', extra: { status: 409 } }],
    ]);
    expect(JSON.stringify(sentry.captureMessage.mock.calls)).not.toContain(SESSION);
  });

  it.each([
    ['a 503', 503, {}],
    ['a 409 with Retry-After', 409, { 'Retry-After': '5' }],
  ])('%s is as the SDK throws it, to try again', async (_, status, headers) => {
    route = () => json(status, { error: { code: 'x', message: 'm' } }, headers);
    await expect(readAccount(SESSION)).rejects.toMatchObject({
      name: 'AccountsError',
      status,
    });
    expect(sentry.captureMessage).not.toHaveBeenCalled();
  });
});

describe('ensureDeployed', () => {
  it('a deployed account triggers no deploy call', async () => {
    await ensureDeployed(SESSION, meAnswer());
    expect(calls).toEqual([]);
  });

  it('an account with no smart account is deployed once, on Polygon, with the session', async () => {
    route = () => json(200, meAnswer());
    await ensureDeployed(SESSION, meAnswer({ smartAccount: null }));
    expect(lines()).toEqual([`POST ${ACCOUNTS}/api/v2/me/deploy`]);
    expect(headersOf(calls[0]).get('authorization')).toBe(`Bearer ${SESSION}`);
    expect(bodyOf(calls[0])).toEqual({ chain: 'POLYGON' });
  });

  it('a 409 (a deploy already running) is waited out, at most 10 s, then the account is read again', async () => {
    vi.useFakeTimers();
    route = ({ url }) =>
      url.endsWith('/me/deploy')
        ? json(
            409,
            { error: { code: 'conflict', message: 'running' } },
            { 'Retry-After': '60' },
          )
        : json(200, meAnswer());
    const done = ensureDeployed(SESSION, meAnswer({ smartAccount: null }));
    await vi.advanceTimersByTimeAsync(9_999);
    expect(lines()).toEqual([`POST ${ACCOUNTS}/api/v2/me/deploy`]);
    await vi.advanceTimersByTimeAsync(1);
    await done;
    expect(lines()).toEqual([
      `POST ${ACCOUNTS}/api/v2/me/deploy`,
      `GET ${ACCOUNTS}/api/v2/me`,
    ]);
  });

  it('left while it waits, it asks nothing more', async () => {
    vi.useFakeTimers();
    route = () =>
      json(
        409,
        { error: { code: 'conflict', message: 'running' } },
        { 'Retry-After': '5' },
      );
    const leaving = new AbortController();
    const done = ensureDeployed(
      SESSION,
      meAnswer({ smartAccount: null }),
      leaving.signal,
    ).catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync(1_000);
    leaving.abort();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(await done).toMatchObject({ name: 'AbortError' });
    expect(lines()).toEqual([`POST ${ACCOUNTS}/api/v2/me/deploy`]);
  });

  it('deploys again while the running one hadn’t finished, and gives up after 3 waits', async () => {
    vi.useFakeTimers();
    route = ({ url }) =>
      url.endsWith('/me/deploy')
        ? json(
            409,
            { error: { code: 'conflict', message: 'running' } },
            { 'Retry-After': '5' },
          )
        : json(200, meAnswer({ smartAccount: null }));
    const done = ensureDeployed(SESSION, meAnswer({ smartAccount: null })).catch(
      (error: unknown) => error,
    );
    await vi.advanceTimersByTimeAsync(30_000);
    const error = (await done) as AccountNotDeployedError;
    expect(error).toBeInstanceOf(AccountNotDeployedError);
    expect(error.name).toBe('AccountNotDeployedError');
    expect(lines().filter((line) => line.endsWith('/me/deploy'))).toHaveLength(4);
    expect(lines().filter((line) => line.endsWith('/me'))).toHaveLength(3);
  });

  // accounts' final 409s: DIMO's key has left the root and no kernel is on the
  // chain, or two accounts record the session's sub-organization.
  it('a 409 without Retry-After is final: AccountNeedsSupportError at once, with no wait, reported once with the status only', async () => {
    vi.useFakeTimers();
    route = () =>
      json(409, {
        error: {
          code: 'conflict',
          message: `smart account cannot be deployed on this chain ${SESSION}`,
        },
      });
    const done = ensureDeployed(SESSION, meAnswer({ smartAccount: null })).catch(
      (e: unknown) => e,
    );
    await vi.advanceTimersByTimeAsync(0);
    const error = await done;
    expect(error).toBeInstanceOf(AccountNeedsSupportError);
    expect(lines()).toEqual([`POST ${ACCOUNTS}/api/v2/me/deploy`]);
    expect(sentry.captureMessage.mock.calls).toEqual([
      [
        'Account needs support (POST /v2/me/deploy)',
        { level: 'error', extra: { status: 409 } },
      ],
    ]);
    expect(JSON.stringify(sentry.captureMessage.mock.calls)).not.toContain(SESSION);
  });

  it('a final 409 reading the account between waits is AccountNeedsSupportError too', async () => {
    vi.useFakeTimers();
    route = ({ url }) =>
      url.endsWith('/me/deploy')
        ? json(
            409,
            { error: { code: 'conflict', message: 'running' } },
            { 'Retry-After': '1' },
          )
        : json(409, {
            error: { code: 'conflict', message: 'ambiguous account; contact support' },
          });
    const done = ensureDeployed(SESSION, meAnswer({ smartAccount: null })).catch(
      (e: unknown) => e,
    );
    await vi.advanceTimersByTimeAsync(1_000);
    expect(await done).toBeInstanceOf(AccountNeedsSupportError);
    expect(lines()).toEqual([
      `POST ${ACCOUNTS}/api/v2/me/deploy`,
      `GET ${ACCOUNTS}/api/v2/me`,
    ]);
  });

  it('a failure is AccountNotDeployedError by name only, with no cause', async () => {
    route = () =>
      json(503, { error: { code: 'unavailable', message: `try again ${SESSION}` } });
    const error = (await ensureDeployed(SESSION, meAnswer({ smartAccount: null })).catch(
      (e: unknown) => e,
    )) as AccountNotDeployedError;
    expect(error).toBeInstanceOf(AccountNotDeployedError);
    expect(error.reason).toBe('AccountsError');
    expect(error.cause).toBeUndefined();
    expect(JSON.stringify(error) + String(error) + error.stack).not.toContain(SESSION);
    expect(lines()).toEqual([`POST ${ACCOUNTS}/api/v2/me/deploy`]);
  });
});

describe('signUpWithProvenCode', () => {
  const PASSKEY = [
    {
      credentialId: 'cred-1',
      clientDataJson: 'cdj',
      attestationObject: 'ao',
      transports: ['AUTHENTICATOR_TRANSPORT_INTERNAL'],
    },
    'challenge-1',
  ] as [unknown, string];
  const CREATED = {
    account: meAnswer({
      email: 'new@x.co',
      subOrganizationId: 'sub-new',
      smartAccount: null,
    }),
    session: sessionJwt('sub-new'),
  };

  it('sends the kept proof, the passkey and Polygon to POST /api/v2/accounts, then forgets the proof', async () => {
    const proof = await proveCodeWithNoAccount('new@x.co', 'code-a');
    route = () => json(201, CREATED);

    const signedUp = await signUpWithProvenCode({
      email: 'new@x.co',
      codeId: 'code-a',
      passkey: PASSKEY,
    });

    expect(lines()).toEqual([`POST ${ACCOUNTS}/api/v2/accounts`]);
    const body = bodyOf(calls[0]);
    expect(body).toMatchObject({
      email: 'new@x.co',
      proof: { codeId: 'code-a', verificationToken: proof.verificationToken },
      sessionPublicKey: proof.sessionKey.publicKey,
      clientSignature: proof.clientSignature,
      passkey: {
        challenge: 'challenge-1',
        attestation: {
          credentialId: 'cred-1',
          clientDataJson: 'cdj',
          attestationObject: 'ao',
          transports: ['AUTHENTICATOR_TRANSPORT_INTERNAL'],
        },
      },
      smartAccount: { chain: 'POLYGON' },
    });
    expect(body.signupSignature.publicKey).toBe(proof.sessionKey.publicKey);
    expect(signedUp).toEqual({
      account: CREATED.account,
      key: proof.sessionKey,
      session: CREATED.session,
    });
    expect(provenCode('code-a')).toBeNull();
  });

  it('a 409 (an earlier try made the account but not its session) signs in with the same proof, then reads the account', async () => {
    const proof = await proveCodeWithNoAccount('new@x.co', 'code-b');
    route = ({ url }) => {
      if (url.endsWith('/v2/accounts')) {
        return json(409, {
          error: { code: 'conflict', message: 'account exists: sign in' },
        });
      }
      if (url.endsWith('/v2/login/email')) {
        return json(200, {
          subOrganizationId: 'sub-new',
          walletAddress: ADDRESS(1),
          did: null,
          session: CREATED.session,
          emailVerified: true,
          otherCredentials: true,
          hasPasskey: true,
          credentialIds: ['cred-1'],
        });
      }
      return json(200, CREATED.account);
    };

    const signedUp = await signUpWithProvenCode({
      email: 'new@x.co',
      codeId: 'code-b',
      passkey: PASSKEY,
    });

    expect(lines()).toEqual([
      `POST ${ACCOUNTS}/api/v2/accounts`,
      `POST ${ACCOUNTS}/api/v2/login/email`,
      `GET ${ACCOUNTS}/api/v2/me`,
    ]);
    expect(bodyOf(calls[1])).toEqual({
      email: 'new@x.co',
      codeId: 'code-b',
      verificationToken: proof.verificationToken,
      sessionPublicKey: proof.sessionKey.publicKey,
      clientSignature: proof.clientSignature,
    });
    expect(signedUp).toEqual({
      account: CREATED.account,
      key: proof.sessionKey,
      session: CREATED.session,
    });
    expect(provenCode('code-b')).toBeNull();
  });

  // accounts has the account, but this code was sent before it existed (or no
  // code reaches it): /login/email answers 404 for the proof.
  const conflictThenNoAccount = () => {
    route = ({ url }) =>
      url.endsWith('/v2/accounts')
        ? json(409, { error: { code: 'conflict', message: 'account exists: sign in' } })
        : json(404, {
            error: { code: 'not_found', message: 'no account for this email' },
          });
  };

  it('a 409 the proof can’t sign in to (an account made elsewhere after the code was sent) forgets the proof and asks for a new code', async () => {
    await proveCodeWithNoAccount('elsewhere@x.co', 'code-e');
    conflictThenNoAccount();
    await expect(
      signUpWithProvenCode({
        email: 'elsewhere@x.co',
        codeId: 'code-e',
        passkey: PASSKEY,
      }),
    ).rejects.toMatchObject({ name: 'SignUpCodeRejectedError' });
    expect(lines()).toEqual([
      `POST ${ACCOUNTS}/api/v2/accounts`,
      `POST ${ACCOUNTS}/api/v2/login/email`,
    ]);
    expect(provenCode('code-e')).toBeNull();
  });

  it('the same email meeting that again, on its next code, is SignUpNeedsSupportError: final', async () => {
    await proveCodeWithNoAccount('stuck@x.co', 'code-f');
    conflictThenNoAccount();
    await expect(
      signUpWithProvenCode({ email: 'stuck@x.co', codeId: 'code-f', passkey: PASSKEY }),
    ).rejects.toMatchObject({ name: 'SignUpCodeRejectedError' });

    // The next code, the email typed in another case.
    await proveCodeWithNoAccount('Stuck@X.co', 'code-g');
    conflictThenNoAccount();
    const error = await signUpWithProvenCode({
      email: 'Stuck@X.co',
      codeId: 'code-g',
      passkey: PASSKEY,
    }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(SignUpNeedsSupportError);
    expect((error as Error).name).toBe('SignUpNeedsSupportError');
    expect((error as Error).cause).toBeUndefined();
    expect(provenCode('code-g')).toBeNull();
    expect(lines()).toEqual([
      `POST ${ACCOUNTS}/api/v2/accounts`,
      `POST ${ACCOUNTS}/api/v2/login/email`,
    ]);
  });

  // accounts has the account, and refuses the proof at /login/email (401): an
  // earlier try made the account but couldn't open its session, and the
  // proof no longer signs in.
  const conflictThen = (status: number) => {
    route = ({ url }) =>
      url.endsWith('/v2/accounts')
        ? json(409, { error: { code: 'conflict', message: 'account exists: sign in' } })
        : json(status, {
            error: { code: 'unauthenticated', message: 'invalid or expired code' },
          });
  };

  it('a 409 whose proof /login/email refuses (401) forgets the proof and asks for a new code, so a retry can’t loop', async () => {
    await proveCodeWithNoAccount('spent@x.co', 'code-h');
    conflictThen(401);
    const signUp = () =>
      signUpWithProvenCode({ email: 'spent@x.co', codeId: 'code-h', passkey: PASSKEY });
    await expect(signUp()).rejects.toMatchObject({ name: 'SignUpCodeRejectedError' });
    expect(lines()).toEqual([
      `POST ${ACCOUNTS}/api/v2/accounts`,
      `POST ${ACCOUNTS}/api/v2/login/email`,
    ]);
    expect(provenCode('code-h')).toBeNull();

    // The retry sends nothing: the next code signs in to the account.
    calls = [];
    await expect(signUp()).rejects.toMatchObject({ name: 'SignUpCodeRejectedError' });
    expect(calls).toEqual([]);
  });

  it('a refused proof says nothing about the account: a 404 on the next code still asks for a code, not support', async () => {
    await proveCodeWithNoAccount('refused@x.co', 'code-i');
    conflictThen(401);
    await expect(
      signUpWithProvenCode({ email: 'refused@x.co', codeId: 'code-i', passkey: PASSKEY }),
    ).rejects.toMatchObject({ name: 'SignUpCodeRejectedError' });

    await proveCodeWithNoAccount('refused@x.co', 'code-j');
    conflictThenNoAccount();
    await expect(
      signUpWithProvenCode({ email: 'refused@x.co', codeId: 'code-j', passkey: PASSKEY }),
    ).rejects.toMatchObject({ name: 'SignUpCodeRejectedError' });
  });

  it('a 409 then a final 409 at /login/email (a sub-org accounts has no record of) is SignUpNeedsSupportError, reported, and never retried', async () => {
    await proveCodeWithNoAccount('orphan@x.co', 'code-l');
    route = ({ url }) =>
      json(409, {
        error: {
          code: 'conflict',
          message: url.endsWith('/v2/accounts')
            ? 'account exists: sign in'
            : 'this account needs support to sign in',
        },
      });
    const signUp = () =>
      signUpWithProvenCode({ email: 'orphan@x.co', codeId: 'code-l', passkey: PASSKEY });
    const error = await signUp().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(SignUpNeedsSupportError);
    expect(lines()).toEqual([
      `POST ${ACCOUNTS}/api/v2/accounts`,
      `POST ${ACCOUNTS}/api/v2/login/email`,
    ]);
    expect(provenCode('code-l')).toBeNull();
    expect(sentry.captureMessage.mock.calls).toEqual([
      ['Code sign-in needs support', { level: 'error', extra: { status: 409 } }],
    ]);

    // Nothing left to retry with.
    calls = [];
    await expect(signUp()).rejects.toMatchObject({ name: 'SignUpCodeRejectedError' });
    expect(calls).toEqual([]);
  });

  it('a 409 then an outage at /login/email keeps the proof for a retry', async () => {
    await proveCodeWithNoAccount('outage@x.co', 'code-k');
    conflictThen(503);
    await expect(
      signUpWithProvenCode({ email: 'outage@x.co', codeId: 'code-k', passkey: PASSKEY }),
    ).rejects.toMatchObject({ name: 'V2CodeError', kind: 'unavailable' });
    expect(provenCode('code-k')).not.toBeNull();
  });

  it('a 401 (the code is no good any more) forgets the proof and is SignUpCodeRejectedError', async () => {
    await proveCodeWithNoAccount('new@x.co', 'code-c');
    route = () =>
      json(401, {
        error: { code: 'unauthenticated', message: 'invalid or expired code' },
      });
    await expect(
      signUpWithProvenCode({ email: 'new@x.co', codeId: 'code-c', passkey: PASSKEY }),
    ).rejects.toMatchObject({ name: 'SignUpCodeRejectedError' });
    expect(provenCode('code-c')).toBeNull();
  });

  it('keeps the proof for a retry when accounts couldn’t be reached', async () => {
    await proveCodeWithNoAccount('new@x.co', 'code-d');
    route = () => {
      throw new TypeError('offline');
    };
    await expect(
      signUpWithProvenCode({ email: 'new@x.co', codeId: 'code-d', passkey: PASSKEY }),
    ).rejects.toMatchObject({ name: 'NetworkError' });
    expect(provenCode('code-d')).not.toBeNull();
  });

  it('with no proof kept for the code, asks for a new code before sending anything', async () => {
    await expect(
      signUpWithProvenCode({
        email: 'new@x.co',
        codeId: 'never-proven',
        passkey: PASSKEY,
      }),
    ).rejects.toMatchObject({ name: 'SignUpCodeRejectedError' });
    expect(calls).toEqual([]);
  });
});

describe('addPasskey', () => {
  it('POSTs the stamped CREATE_AUTHENTICATORS_V2 to /api/v2/me/passkeys, with no removal', async () => {
    route = () => json(200, meAnswer({ hasPasskey: true, credentialIds: ['cred-1'] }));
    const signed = {
      url: `${TURNKEY}/public/v1/submit/create_authenticators`,
      body: '{"type":"ACTIVITY_TYPE_CREATE_AUTHENTICATORS_V2"}',
      stamp: { stampHeaderName: 'X-Stamp', stampHeaderValue: 'stamp' },
    };
    await addPasskey(SESSION, signed);
    expect(lines()).toEqual([`POST ${ACCOUNTS}/api/v2/me/passkeys`]);
    expect(headersOf(calls[0]).get('authorization')).toBe(`Bearer ${SESSION}`);
    expect(bodyOf(calls[0])).toEqual({ signedCreateAuthenticatorsRequest: signed });
    expect(Object.keys(bodyOf(calls[0]))).not.toContain('signedAuthenticatorRemoval');
  });
});

describe('recordSignIn', () => {
  it('POSTs the device key and language to /api/v2/me/sign-ins with the session, surviving the page closing', async () => {
    route = () => new Response(null, { status: 204 });
    await recordSignIn(SESSION, { deviceKey: 'k'.repeat(32), language: 'es' });
    expect(lines()).toEqual([`POST ${ACCOUNTS}/api/v2/me/sign-ins`]);
    expect(headersOf(calls[0]).get('authorization')).toBe(`Bearer ${SESSION}`);
    expect(bodyOf(calls[0])).toEqual({ deviceKey: 'k'.repeat(32), language: 'es' });
    expect(calls[0].init.keepalive).toBe(true);
  });
});

describe('startPasskeySession', () => {
  // A PublicKeyCredential as far as both stampers read it.
  const assertion = () => ({
    type: 'public-key',
    id: 'Y3JlZC0x',
    rawId: new TextEncoder().encode('cred-1').buffer,
    response: {
      clientDataJSON: new Uint8Array([1, 2, 3]).buffer,
      authenticatorData: new Uint8Array([4, 5, 6]).buffer,
      signature: new Uint8Array([7, 8, 9, 250, 251]).buffer,
      userHandle: null,
    },
    getClientExtensionResults: () => ({}),
  });
  let get: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    get = vi.fn(async () => assertion());
    Object.defineProperty(navigator, 'credentials', {
      value: { get },
      configurable: true,
    });
  });

  const stampLoginAnswer = (session = SESSION) =>
    json(200, { activity: { result: { stampLoginResult: { session } } } });

  it('without the parent organization: a config error before any prompt or request, reported once, never an unknown passkey', () => {
    delete process.env.REACT_APP_TURNKEY_PARENT_ORG_ID;
    sentry.captureException.mockClear();
    const attempt = () => startPasskeySession();
    expect(attempt).toThrow(PasskeyNotConfiguredError);
    expect(attempt).toThrow(/REACT_APP_TURNKEY_PARENT_ORG_ID/);
    expect(attempt).not.toThrow(UnknownPasskeyError);
    expect(get).not.toHaveBeenCalled();
    expect(calls).toEqual([]);
    expect(sentry.captureException).toHaveBeenCalledTimes(1);
  });

  it('opens the passkey prompt before anything is awaited, then STAMP_LOGINs against the parent org with a new key', async () => {
    route = () => stampLoginAnswer();
    const { picked, session } = startPasskeySession();
    // Synchronously: Safari opens the prompt only while the click is handled.
    expect(get).toHaveBeenCalledTimes(1);
    await picked;
    const { key, session: jwt } = await session;

    expect(jwt).toBe(SESSION);
    expect(lines()).toEqual([`POST ${TURNKEY}/public/v1/submit/stamp_login`]);
    const body = bodyOf(calls[0]);
    expect(body).toMatchObject({
      type: 'ACTIVITY_TYPE_STAMP_LOGIN',
      organizationId: 'parent-org',
      parameters: {
        publicKey: key.publicKey,
        expirationSeconds: '1800',
        invalidateExisting: false,
      },
    });
    expect(key.privateKey).toMatch(/^[0-9a-f]{64}$/);
    const { publicKey } = get.mock.calls[0][0];
    expect(publicKey.rpId).toBe('dimo.org');
    expect(publicKey.allowCredentials).toEqual([]);
    expect(publicKey.timeout).toBe(60_000);
    expect(get.mock.calls[0][0].mediation).toBeUndefined();
  });

  it('signs the request exactly as @turnkey/webauthn-stamper would', async () => {
    route = () => stampLoginAnswer();
    const { session } = startPasskeySession();
    await session;
    const ours = calls[0];
    const theirs = await new WebauthnStamper({ rpId: 'dimo.org' }).stamp(
      String(ours.init.body),
    );
    const challenge = (call: number) =>
      Array.from(new Uint8Array(get.mock.calls[call][0].publicKey.challenge));
    expect(challenge(0)).toEqual(challenge(1));
    expect(headersOf(ours).get(theirs.stampHeaderName)).toBe(theirs.stampHeaderValue);
  });

  it('pins the prompt to the account’s passkeys when it knows them', async () => {
    route = () => stampLoginAnswer();
    await startPasskeySession({ allowCredentials: ['Y3JlZC0x'] }).session;
    const [allowed] = get.mock.calls[0][0].publicKey.allowCredentials;
    expect(allowed.type).toBe('public-key');
    expect(Array.from(allowed.id)).toEqual(
      Array.from(new TextEncoder().encode('cred-1')),
    );
  });

  it('offers the passkeys in the field’s autofill list while the signal lets it wait', async () => {
    route = () => stampLoginAnswer();
    const signal = new AbortController().signal;
    await startPasskeySession({ conditional: true, signal }).session;
    const [options] = get.mock.calls[0];
    expect(options.mediation).toBe('conditional');
    expect(options.signal).toBe(signal);
    expect(options.publicKey.timeout).toBeUndefined();
  });

  it('a closed prompt rejects both, with the browser’s DOMException, and sends nothing', async () => {
    get.mockRejectedValue(new DOMException('closed', 'NotAllowedError'));
    const { picked, session } = startPasskeySession();
    await expect(picked).rejects.toMatchObject({ name: 'NotAllowedError' });
    await expect(session).rejects.toMatchObject({ name: 'NotAllowedError' });
    expect(calls).toEqual([]);
  });

  it.each([401, 404])(
    'a Turnkey %i (no user has the passkey) is UnknownPasskeyError, not reported',
    async (status) => {
      route = () => json(status, { message: 'no user found for this credential' });
      await expect(startPasskeySession().session).rejects.toMatchObject({
        name: 'UnknownPasskeyError',
      });
      expect(sentry.captureMessage).not.toHaveBeenCalled();
      expect(sentry.captureException).not.toHaveBeenCalled();
    },
  );

  // Turnkey's message can quote the request: none of it goes to Sentry.
  const SECRET = 'organization parent-org; credential Y3JlZC0x; jun@x.co';

  it('any other Turnkey 4xx (a wrong parent org, a clock far off) is PasskeySignInRefusedError, reported once per page load with the status only', async () => {
    route = () => json(400, { message: `bad request: ${SECRET}` });
    const refused = await startPasskeySession().session.catch((e: unknown) => e);
    expect(refused).toBeInstanceOf(PasskeySignInRefusedError);
    expect(refused).toMatchObject({ name: 'PasskeySignInRefusedError', status: 400 });
    expect(refused).not.toBeInstanceOf(UnknownPasskeyError);

    route = () => json(403, { message: `denied: ${SECRET}` });
    await expect(startPasskeySession().session).rejects.toMatchObject({
      name: 'PasskeySignInRefusedError',
      status: 403,
    });

    expect(sentry.captureMessage.mock.calls).toEqual([
      ['Turnkey refused a passkey sign-in', { level: 'error', extra: { status: 400 } }],
    ]);
    expect(sentry.captureException).not.toHaveBeenCalled();
    expect(JSON.stringify(refused) + String(refused)).not.toContain(SECRET);
  });

  it('a Turnkey 429 is rate-limited: PasskeySignInRefusedError, never an unknown passkey, reported once as such', async () => {
    route = () => json(429, { message: `slow down: ${SECRET}` });
    await expect(startPasskeySession().session).rejects.toMatchObject({
      name: 'PasskeySignInRefusedError',
      status: 429,
    });
    await expect(startPasskeySession().session).rejects.toMatchObject({
      name: 'PasskeySignInRefusedError',
      status: 429,
    });
    expect(sentry.captureMessage.mock.calls).toEqual([
      [
        'Turnkey rate-limited a passkey sign-in',
        { level: 'error', extra: { status: 429 } },
      ],
    ]);
  });

  it('a Turnkey 5xx is as the SDK throws it, and isn’t reported here', async () => {
    route = () => json(503, { message: 'unavailable' });
    await expect(startPasskeySession().session).rejects.toMatchObject({
      name: 'TurnkeyError',
      status: 503,
    });
    expect(sentry.captureMessage).not.toHaveBeenCalled();
  });
});

describe('passkeyAccount', () => {
  it('reads the account the passkey session is for', async () => {
    route = () => json(200, meAnswer());
    await expect(passkeyAccount(SESSION)).resolves.toMatchObject({ email: 'jun@x.co' });
    expect(lines()).toEqual([`GET ${ACCOUNTS}/api/v2/me`]);
  });

  it.each([[{ subOrganizationId: 'sub-other' }], [{ email: 'bob@x.co' }]])(
    'another account than %o is PasskeyOtherAccountError',
    async (expected) => {
      route = () => json(200, meAnswer());
      await expect(passkeyAccount(SESSION, expected)).rejects.toMatchObject({
        name: 'PasskeyOtherAccountError',
      });
    },
  );

  it('the same email in another case is the same account', async () => {
    route = () => json(200, meAnswer());
    await expect(passkeyAccount(SESSION, { email: ' JUN@x.co' })).resolves.toBeTruthy();
  });

  it('a 401 from /me (no account has the passkey’s Turnkey user) is UnknownPasskeyError, reported once per page load', async () => {
    route = () =>
      json(401, {
        error: { code: 'unauthenticated', message: `no account for ${SESSION}` },
      });
    await expect(passkeyAccount(SESSION)).rejects.toMatchObject({
      name: 'UnknownPasskeyError',
    });
    expect(lines()).toEqual([`GET ${ACCOUNTS}/api/v2/me`]);
    // accounts refusing every parent-org session would fail every passkey
    // sign-in: Sentry hears of it, with the status only.
    await expect(passkeyAccount(SESSION)).rejects.toMatchObject({
      name: 'UnknownPasskeyError',
    });
    expect(sentry.captureMessage.mock.calls).toEqual([
      [
        'accounts refused a new passkey session',
        { level: 'error', extra: { status: 401 } },
      ],
    ]);
    // Each one also leaves a breadcrumb.
    expect(sentry.addBreadcrumb).toHaveBeenCalledTimes(2);
    expect(sentry.addBreadcrumb).toHaveBeenCalledWith({
      category: 'auth',
      level: 'warning',
      message: 'accounts refused a new passkey session',
      data: { status: 401 },
    });
    expect(sentry.captureException).not.toHaveBeenCalled();
    expect(
      JSON.stringify([sentry.addBreadcrumb.mock.calls, sentry.captureMessage.mock.calls]),
    ).not.toContain(SESSION);
  });

  it('any other failure of /me is as the SDK throws it, with no breadcrumb', async () => {
    route = () => json(503, { error: { code: 'unavailable', message: 'try again' } });
    await expect(passkeyAccount(SESSION)).rejects.toMatchObject({
      name: 'AccountsError',
      status: 503,
    });
    expect(sentry.addBreadcrumb).not.toHaveBeenCalled();
    expect(sentry.captureMessage).not.toHaveBeenCalled();
  });
});
