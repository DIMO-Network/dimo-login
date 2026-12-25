/**
 * A texted code through the real SDK (0.11.0), against a fake accounts v2:
 * every request line and body is checked. Only Turnkey's enclave sealing is
 * faked: the code is "sealed" by naming the key it is for.
 */
import {
  phoneCodeSession,
  PhoneCodeError,
  provePhone,
  sendPhoneCode,
  type PhoneCodeArgs,
} from '../phoneCode';
import { getDeviceKey } from '../../signInNotice';
import { resetReportOnce } from '../../../utils/reportOnce';
import {
  ADDRESS,
  codeSteps,
  json,
  sealedFor,
  sessionJwt,
  tokenFor,
} from './codeFixtures';

const sentry = vi.hoisted(() => ({ captureException: vi.fn(), captureMessage: vi.fn() }));
vi.mock('@sentry/react', () => sentry);
const seal = vi.hoisted(() => ({
  bundle: async (_code: string, target: string, publicKey: string) =>
    `sealed-to:${target}:for:${publicKey}`,
}));
vi.mock('@turnkey/crypto', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@turnkey/crypto')>()),
  encryptOtpCodeToBundle: (...args: [string, string, string]) => seal.bundle(...args),
}));

const API = 'https://accounts.dev.dimo.org/api/v2';
const PHONE = '+12125550123';
const CODE: PhoneCodeArgs = {
  phone: PHONE,
  codeId: 'code-1',
  code: '481234',
  encryptionTarget: 'target-1',
};

type Body = Record<string, string>;
let calls: { line: string; body: Body }[];
/** Whose request each was: its Authorization header. */
let sessions: (string | null)[];
/** What /login/phone answers, one per request; then it signs in. */
let logins: (() => Response)[];
let answers: Record<string, (body: Body) => Response>;

const error = (
  status: number,
  code: string,
  headers: Record<string, string> = {},
  message = 'no',
) => json(status, { error: { code, message } }, headers);

const signedIn = ({ sessionPublicKey }: Body) =>
  json(200, {
    subOrganizationId: 'sub-1',
    walletAddress: ADDRESS(1),
    did: null,
    email: 'jun@x.co',
    session: sessionJwt('sub-1', sessionPublicKey),
    emailVerified: true,
    otherCredentials: false,
    hasPasskey: false,
    credentialIds: [],
  });

beforeEach(() => {
  localStorage.clear();
  resetReportOnce();
  calls = [];
  sessions = [];
  logins = [];
  answers = {
    [`POST ${API}/phone-codes`]: () =>
      json(202, { codeId: 'code-1', encryptionTarget: 'target-1' }),
    [`POST ${API}/phone-codes/verify`]: ({ encryptedOtpBundle }) =>
      json(200, { verificationToken: tokenFor(sealedFor(encryptedOtpBundle)) }),
    [`POST ${API}/login/phone`]: (body) => logins.shift()?.() ?? signedIn(body),
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit = {}) => {
      const line = `${init.method ?? 'GET'} ${url}`;
      const body = JSON.parse(String(init.body ?? '{}'));
      calls.push({ line, body });
      sessions.push(new Headers(init.headers).get('authorization'));
      return answers[line]?.(body) ?? json(599, { error: `unexpected ${line}` });
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());

const lines = () => calls.map(({ line }) => line.replace(API, ''));
const failure = (work: Promise<unknown>) =>
  work.then(
    () => {
      throw new Error('it should have failed');
    },
    (err: unknown) => err as PhoneCodeError,
  );

describe('sendPhoneCode', () => {
  it.each([
    '(212) 555-0123',
    '1 212 555 0123',
    '+1 212-555-0123',
    // Full-width digits from a Japanese keyboard.
    '２１２－５５５－０１２３',
  ])('sends %s as +12125550123', async (typed) => {
    await expect(sendPhoneCode(typed)).resolves.toMatchObject({
      phone: PHONE,
      codeId: 'code-1',
      encryptionTarget: 'target-1',
    });
    expect(calls).toEqual([{ line: `POST ${API}/phone-codes`, body: { phone: PHONE } }]);
  });

  it.each([
    ['nothing', ''],
    ['nine digits', '212 555 012'],
    ['an unfinished +1 number', '+1 212 555'],
    ['a digit too many', '212 555 01234'],
    ['an area code that can’t exist', '(112) 555-0123'],
  ])(
    'asks for the whole number for %s, and asks accounts for nothing',
    async (_, typed) => {
      expect(await failure(sendPhoneCode(typed))).toMatchObject({ kind: 'number' });
      expect(calls).toEqual([]);
    },
  );

  it('leaves the country to accounts, which refuses a Caribbean +1 number', async () => {
    answers[`POST ${API}/phone-codes`] = () => error(400, 'phone_unsupported');
    expect(await failure(sendPhoneCode('(876) 555-0123'))).toMatchObject({
      kind: 'country',
    });
    expect(calls[0].body).toEqual({ phone: '+18765550123' });
  });

  it('says a number with another country’s code is in another country', async () => {
    answers[`POST ${API}/phone-codes`] = () => error(400, 'phone_unsupported');
    expect(await failure(sendPhoneCode('+44 20 7946 0958'))).toMatchObject({
      kind: 'country',
    });
  });

  it('tells a lock (with how long), a refused number and texting switched off apart, and reports none', async () => {
    answers[`POST ${API}/phone-codes`] = () =>
      error(429, 'rate_limited', { 'Retry-After': '700' });
    expect(await failure(sendPhoneCode(PHONE))).toMatchObject({
      kind: 'locked',
      retryAfterSeconds: 700,
    });
    answers[`POST ${API}/phone-codes`] = () => error(400, 'phone_refused');
    expect(await failure(sendPhoneCode(PHONE))).toMatchObject({ kind: 'refused' });
    answers[`POST ${API}/phone-codes`] = () => error(503, 'phone_off');
    expect(await failure(sendPhoneCode(PHONE))).toMatchObject({ kind: 'off' });
    expect(sentry.captureMessage).not.toHaveBeenCalled();
  });

  it('reads an outage and no answer as texting being off, and reports it with the status only', async () => {
    answers[`POST ${API}/phone-codes`] = () =>
      error(503, 'unavailable', {}, `could not text ${PHONE}`);
    const err = await failure(sendPhoneCode(PHONE));
    expect(err).toBeInstanceOf(PhoneCodeError);
    expect(err.kind).toBe('off');
    expect(`${err.message} ${JSON.stringify(err)}`).not.toContain('5550123');
    expect(sentry.captureMessage.mock.calls).toEqual([
      ['Phone code send failed', { level: 'error', extra: { status: 503 } }],
    ]);

    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    expect(await failure(sendPhoneCode(PHONE))).toMatchObject({ kind: 'off' });
  });
});

describe('for someone signed in', () => {
  it('asks for the code as them, so their own limit counts too', async () => {
    await sendPhoneCode(PHONE, 'their-jwt');
    await sendPhoneCode(PHONE);
    expect(sessions).toEqual(['Bearer their-jwt', null]);
  });

  it('a session accounts refuses is no wrong code: none was typed yet', async () => {
    answers[`POST ${API}/phone-codes`] = () => error(401, 'unauthenticated');
    expect(await failure(sendPhoneCode(PHONE, 'their-jwt'))).toMatchObject({
      kind: 'off',
    });
  });

  it('proves the number with the code, and signs nobody in', async () => {
    const proof = await provePhone(CODE);
    expect(lines()).toEqual(['POST /phone-codes/verify']);
    expect(JSON.stringify(calls)).not.toContain(CODE.code);
    expect(proof).toMatchObject({
      phone: PHONE,
      codeId: 'code-1',
      verificationToken: expect.any(String),
      sessionKey: { publicKey: sealedFor(calls[0].body.encryptedOtpBundle) },
    });
  });

  it.each([
    [401, 'unauthenticated', 'code'],
    [429, 'rate_limited', 'locked'],
    [503, 'unavailable', 'unavailable'],
  ])('a %s (%s) there is %s', async (status, code, kind) => {
    answers[`POST ${API}/phone-codes/verify`] = () => error(status, code);
    expect(await failure(provePhone(CODE))).toMatchObject({ kind });
  });
});

describe('phoneCodeSession', () => {
  it('proves the code, then signs in with the proof’s own key and this browser’s device key', async () => {
    const opened = await phoneCodeSession(CODE, codeSteps());

    expect(lines()).toEqual(['POST /phone-codes/verify', 'POST /login/phone']);
    const [verify, login] = calls.map(({ body }) => body);
    // The code itself never leaves.
    expect(JSON.stringify(calls)).not.toContain(CODE.code);
    expect(login).toMatchObject({
      phone: PHONE,
      codeId: 'code-1',
      sessionPublicKey: sealedFor(verify.encryptedOtpBundle),
      deviceKey: getDeviceKey(),
    });
    expect(opened).toMatchObject({
      account: {
        email: 'jun@x.co',
        subOrganizationId: 'sub-1',
        walletAddress: ADDRESS(1),
        smartContractAddress: null,
        emailVerified: true,
        hasPasskey: false,
        credentialIds: [],
        hasPhone: true,
      },
      session: { sessionType: 'otp_session', publicKey: login.sessionPublicKey },
    });
    // The account as it is stored holds no number.
    expect(JSON.stringify('account' in opened && opened.account)).not.toContain('555');
  });

  it('answers with the proof, and no session, for a number on no account', async () => {
    logins = [() => error(404, 'not_found')];
    const answered = await phoneCodeSession(CODE, codeSteps());
    expect(answered).toEqual({
      proof: expect.objectContaining({
        phone: PHONE,
        codeId: 'code-1',
        verificationToken: expect.any(String),
        sessionKey: { privateKey: expect.any(String), publicKey: expect.any(String) },
      }),
    });
  });

  it.each([
    ['an outage', () => error(503, 'unavailable'), 'unavailable'],
    ['a lock', () => error(429, 'rate_limited', { 'Retry-After': '60' }), 'locked'],
    [
      'a deploy still running',
      () => error(409, 'conflict', { 'Retry-After': '2' }),
      'unavailable',
    ],
  ] as const)(
    'after %s, the next try sends the kept proof and no code',
    async (_, answer, kind) => {
      logins = [answer];
      expect(await failure(phoneCodeSession(CODE, codeSteps()))).toMatchObject({ kind });
      await expect(phoneCodeSession(CODE, codeSteps())).resolves.toHaveProperty(
        'account',
      );
      expect(lines()).toEqual([
        'POST /phone-codes/verify',
        'POST /login/phone',
        'POST /login/phone',
      ]);
      expect(calls[2].body).toEqual(calls[1].body);
    },
  );

  it.each([
    ['refuses', () => error(401, 'unauthenticated')],
    ['finds too old', () => error(410, 'phone_code_expired')],
  ])('forgets a proof accounts %s: the code didn’t work', async (_, answer) => {
    logins = [answer];
    expect(await failure(phoneCodeSession(CODE, codeSteps()))).toMatchObject({
      kind: 'code',
    });
    await phoneCodeSession(CODE, codeSteps());
    expect(lines().filter((line) => line.includes('verify'))).toHaveLength(2);
  });

  it('never uses one code’s proof for another', async () => {
    logins = [() => error(503, 'unavailable')];
    await failure(phoneCodeSession(CODE, codeSteps()));
    await phoneCodeSession({ ...CODE, codeId: 'code-2' }, codeSteps());
    expect(lines().filter((line) => line.includes('verify'))).toHaveLength(2);
  });

  it('a wrong code is said to be wrong, and not reported', async () => {
    answers[`POST ${API}/phone-codes/verify`] = () => error(401, 'unauthenticated');
    expect(await failure(phoneCodeSession(CODE, codeSteps()))).toMatchObject({
      kind: 'code',
    });
    expect(lines()).toEqual(['POST /phone-codes/verify']);
    expect(sentry.captureMessage).not.toHaveBeenCalled();
  });

  it('a final 409 needs support, and is reported with the status only', async () => {
    logins = [() => error(409, 'conflict')];
    expect(await failure(phoneCodeSession(CODE, codeSteps()))).toMatchObject({
      kind: 'support',
    });
    expect(sentry.captureMessage.mock.calls).toEqual([
      ['Phone sign-in needs support', { level: 'error', extra: { status: 409 } }],
    ]);
  });

  it('no failure carries the number, the code or the token', async () => {
    logins = [
      () =>
        error(503, 'unavailable', {}, `${PHONE} with ${calls[1].body.verificationToken}`),
    ];
    const err = await failure(phoneCodeSession(CODE, codeSteps()));
    const told = JSON.stringify([
      err.message,
      { ...err },
      String(err.cause),
      sentry.captureMessage.mock.calls,
    ]);
    expect(told).not.toMatch(/5550123|481234/);
    expect(told).not.toContain(calls[1].body.verificationToken);
  });
});

describe('left while the code is checked', () => {
  // Its own code: a proof kept by a test before would skip the check.
  const LEFT = { ...CODE, codeId: 'code-left' };
  /** The browser ends the request itself; an answer already on its way still comes. */
  const signals = () =>
    vi.mocked(fetch).mock.calls.map(([, init]) => (init!.signal as AbortSignal).aborted);

  it.each([
    ['signing in', (left: AbortSignal) => phoneCodeSession(LEFT, codeSteps(), left)],
    ['proving a number', (left: AbortSignal) => provePhone(LEFT, left)],
  ])('%s: ends the request, sends nothing more and reports nothing', async (_, check) => {
    const leaving = new AbortController();
    const verify = answers[`POST ${API}/phone-codes/verify`];
    answers[`POST ${API}/phone-codes/verify`] = (body) => {
      leaving.abort();
      return verify(body);
    };
    expect(await failure(check(leaving.signal))).toMatchObject({ name: 'AbortError' });
    expect(lines()).toEqual(['POST /phone-codes/verify']);
    expect(signals()).toEqual([true]);
    expect(sentry.captureMessage).not.toHaveBeenCalled();
  });

  it('keeps no proof of a login left half way', async () => {
    const leaving = new AbortController();
    logins = [
      () => {
        leaving.abort();
        return error(503, 'unavailable');
      },
    ];
    await failure(phoneCodeSession(LEFT, codeSteps(), leaving.signal));
    await phoneCodeSession(LEFT, codeSteps());
    expect(lines().filter((line) => line === 'POST /phone-codes/verify')).toHaveLength(2);
    expect(sentry.captureMessage).not.toHaveBeenCalled();
  });
});
