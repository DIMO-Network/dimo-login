/* eslint-disable import/first -- vi.mock calls must precede the imports they mock */
/**
 * The number on the signed-in account through the real SDK (0.11.0) and
 * Turnkey's own client, against a fake accounts v2 and a fake Turnkey: each
 * request's session, body and stamp are checked.
 */
import type { PhoneCodeProof } from '@dimo-network/transactions/accounts';

const sentry = vi.hoisted(() => ({ captureException: vi.fn(), captureMessage: vi.fn() }));
vi.mock('@sentry/react', () => sentry);
vi.mock('@turnkey/http', async (importOriginal) =>
  (await import('./codeFixtures')).turnkeyOverFetch(await importOriginal()),
);
vi.mock('../../turnkeyService', () => ({
  getKernelSigner: () => ({ config: { turnkeyApiBaseUrl: 'https://turnkey.test' } }),
}));

import { ApiKeyStamper } from '@turnkey/api-key-stamper';
import { generateP256KeyPair } from '@turnkey/crypto';

import { attachProvenPhone, detachAccountPhone, readAccountPhone } from '../accountPhone';
import { clearSessionStamper, setSessionStamper } from '../../sessionStamper';
import { resetReportOnce } from '../../../utils/reportOnce';
import { json, meAnswer, tokenFor } from './codeFixtures';

const PUT = 'PUT https://accounts.dev.dimo.org/api/v2/me/phone';
const ME = 'GET https://accounts.dev.dimo.org/api/v2/me';
const DELETE = 'DELETE https://accounts.dev.dimo.org/api/v2/me/phone';
const WHOAMI = 'POST https://turnkey.test/public/v1/query/whoami';
const PHONE = '+12125550123';
const SUB = 'sub-1';

// The session's key isn't the one the number was proven with: Turnkey takes both.
const sessionKey = generateP256KeyPair();
const proof = (): PhoneCodeProof => {
  const { privateKey, publicKey } = generateP256KeyPair();
  return {
    phone: PHONE,
    codeId: 'code-1',
    verificationToken: tokenFor(publicKey),
    sessionKey: { privateKey, publicKey },
    clientSignature: {} as PhoneCodeProof['clientSignature'],
  };
};

let calls: { line: string; body: Record<string, any>; session: string | null }[];
let answers: Record<string, () => Response | Promise<Response>>;
const refuse = (status: number, code: string, more: object = {}) =>
  json(status, { error: { code, message: `no ${PHONE}`, ...more } });
const added = () =>
  json(
    200,
    meAnswer({
      hasPhone: true,
      phone: { number: PHONE, verifiedAt: '2026-12-25T12:00:00Z' },
    }),
  );
const sent = (line: string) => calls.filter((call) => call.line === line);
const attach = (
  args: Partial<Parameters<typeof attachProvenPhone>[0]> = {},
): ReturnType<typeof attachProvenPhone> =>
  attachProvenPhone({
    proof: proof(),
    subOrganizationId: SUB,
    stillHeld: () => true,
    ...args,
  });

beforeEach(() => {
  resetReportOnce();
  calls = [];
  answers = {
    [WHOAMI]: () => json(200, { userId: 'user-1', organizationId: SUB }),
    [PUT]: added,
    [DELETE]: () => json(200, meAnswer()),
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit = {}) => {
      const line = `${init.method} ${url}`;
      calls.push({
        line,
        body: JSON.parse(String(init.body ?? '{}')),
        session: new Headers(init.headers).get('authorization'),
      });
      return (await answers[line]?.()) ?? json(599, { error: `unexpected ${line}` });
    }),
  );
  setSessionStamper(
    new ApiKeyStamper({
      apiPublicKey: sessionKey.publicKey,
      apiPrivateKey: sessionKey.privateKey,
    }),
    Date.now() + 600_000,
    null,
    'session-jwt',
  );
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  clearSessionStamper();
});

describe('attachProvenPhone', () => {
  it('puts the number on the account with the session’s token, and Turnkey’s update stamped by its key', async () => {
    const held = proof();
    await expect(attach({ proof: held })).resolves.toEqual({
      kind: 'added',
      hasPhone: true,
    });

    expect(calls.map(({ line }) => line)).toEqual([WHOAMI, PUT]);
    const [{ body, session }] = sent(PUT);
    expect(session).toBe('Bearer session-jwt');
    expect(body).toEqual({
      codeId: 'code-1',
      verificationToken: held.verificationToken,
      signedPhoneUpdate: expect.any(Object),
    });
    expect(JSON.parse(body.signedPhoneUpdate.body)).toMatchObject({
      type: 'ACTIVITY_TYPE_UPDATE_USER_PHONE_NUMBER',
      organizationId: SUB,
      parameters: {
        userId: 'user-1',
        userPhoneNumber: PHONE,
        verificationToken: held.verificationToken,
      },
    });
    const stamp = JSON.parse(
      Buffer.from(body.signedPhoneUpdate.stamp.stampHeaderValue, 'base64url').toString(),
    );
    expect(stamp.publicKey).toBe(sessionKey.publicKey);
  });

  it('says what accounts asks, with the last two digits, and sends the answers so far', async () => {
    answers[PUT] = () => refuse(409, 'has_other_phone', { last2: '42' });
    await expect(attach()).resolves.toEqual({ kind: 'has_other_phone', last2: '42' });
    expect(sent(PUT)[0].body).not.toHaveProperty('replace');

    answers[PUT] = () => refuse(409, 'on_another_account');
    await expect(attach({ replace: true })).resolves.toEqual({
      kind: 'on_another_account',
    });
    answers[PUT] = added;
    await expect(attach({ replace: true, move: true })).resolves.toMatchObject({
      kind: 'added',
    });
    expect(sent(PUT)[1].body).toMatchObject({ replace: true });
    expect(sent(PUT)[2].body).toMatchObject({ replace: true, move: true });
  });

  it.each([
    [409, 'moved_recently', 'moved_recently'],
    [409, 'cannot_hold_phone', 'cannot_hold_phone'],
    [410, 'phone_code_expired', 'expired'],
    [401, 'unauthenticated', 'unavailable'],
    [400, 'bad_request', 'unavailable'],
    [503, 'phone_off', 'unavailable'],
  ])('a %s %s is %s, and is asked once', async (status, code, kind) => {
    answers[PUT] = () => refuse(status, code);
    await expect(attach()).resolves.toEqual({ kind });
    expect(sent(PUT)).toHaveLength(1);
  });

  it.each([
    ['no answer', () => Promise.reject(new TypeError('Failed to fetch'))],
    ['a 502', () => refuse(502, 'bad_gateway')],
  ])(
    'after %s, sends the same proof once more: it may be on already',
    async (_, lost) => {
      const replies = [lost, added];
      answers[PUT] = () => replies.shift()!();
      await expect(attach({ replace: true })).resolves.toMatchObject({ kind: 'added' });
      const [first, second] = sent(PUT);
      expect(second.body.verificationToken).toBe(first.body.verificationToken);
      expect(second.body.replace).toBe(true);
      expect(sentry.captureMessage).not.toHaveBeenCalled();
    },
  );

  it('two tries without an answer are enough, and are reported without the number', async () => {
    answers[PUT] = () => refuse(503, 'unavailable');
    answers[ME] = () => json(200, meAnswer());
    await expect(attach()).resolves.toEqual({ kind: 'unavailable' });
    expect(sent(PUT)).toHaveLength(2);
    expect(sent(ME)).toHaveLength(1);
    expect(sentry.captureMessage.mock.calls).toEqual([
      ['Phone number not added', { level: 'error', extra: { status: 503 } }],
    ]);
  });

  it.each([
    [401, 16],
    [403, 7],
  ])('Turnkey refusing the key (%s) is a session that ended', async (status, code) => {
    answers[WHOAMI] = () => json(status, { code, message: `no key for ${PHONE}` });
    await expect(attach()).resolves.toEqual({ kind: 'signed_out' });
    expect(calls.map(({ line }) => line)).toEqual([WHOAMI]);
    expect(sentry.captureMessage).not.toHaveBeenCalled();
  });

  it('Turnkey refusing anything else reads as unavailable, once, with nothing of its words', async () => {
    answers[WHOAMI] = () => json(429, { code: 8, message: `slow down, ${PHONE}` });
    await expect(attach()).resolves.toEqual({ kind: 'unavailable' });
    expect(calls.map(({ line }) => line)).toEqual([WHOAMI]);
    expect(JSON.stringify(sentry.captureMessage.mock.calls)).toBe(
      JSON.stringify([['Phone number not added', { level: 'error' }]]),
    );
  });

  it.each([
    ['no session', () => clearSessionStamper()],
    [
      'a session with no token',
      () =>
        setSessionStamper(
          new ApiKeyStamper({ apiPublicKey: 'pub', apiPrivateKey: 'priv' }),
          Date.now() + 600_000,
        ),
    ],
  ])('with %s, asks nobody', async (_, without) => {
    without();
    await expect(attach()).resolves.toEqual({ kind: 'signed_out' });
    expect(calls).toEqual([]);
  });

  it('a number let go while Turnkey answers never reaches accounts', async () => {
    let held = true;
    answers[WHOAMI] = () => {
      held = false;
      return json(200, { userId: 'user-1', organizationId: SUB });
    };
    await expect(attach({ stillHeld: () => held })).resolves.toEqual({ kind: 'dropped' });
    expect(sent(PUT)).toEqual([]);
    expect(sentry.captureMessage).not.toHaveBeenCalled();
  });

  it('a number let go after a lost answer isn’t sent again', async () => {
    let held = true;
    answers[PUT] = () => {
      held = false;
      return Promise.reject(new TypeError('Failed to fetch'));
    };
    await expect(attach({ stillHeld: () => held })).resolves.toEqual({ kind: 'dropped' });
    expect(sent(PUT)).toHaveLength(1);
  });

  it('the same number asked for again while it’s on its way is one request', async () => {
    const held = proof();
    const both = await Promise.all([attach({ proof: held }), attach({ proof: held })]);
    expect(both).toEqual([
      { kind: 'added', hasPhone: true },
      { kind: 'added', hasPhone: true },
    ]);
    expect(sent(PUT)).toHaveLength(1);
  });

  it('gives up in time when nobody answers', async () => {
    vi.useFakeTimers();
    answers[WHOAMI] = () => new Promise(() => {});
    // Nor when the account is read.
    answers[ME] = () => new Promise(() => {});
    const answer = attach();
    await vi.advanceTimersByTimeAsync(31_000);
    await expect(answer).resolves.toEqual({ kind: 'unavailable' });
  });

  describe('the answers were lost, but accounts recorded the number', () => {
    beforeEach(() => {
      answers[ME] = added;
    });

    it('after two tries, the account says so', async () => {
      answers[PUT] = () => Promise.reject(new TypeError('Failed to fetch'));
      await expect(attach()).resolves.toEqual({ kind: 'added', hasPhone: true });
      expect(sent(PUT)).toHaveLength(2);
      expect(sent(ME)).toHaveLength(1);
      expect(sent(ME)[0].session).toBe('Bearer session-jwt');
      expect(sentry.captureMessage).not.toHaveBeenCalled();
    });

    it('after the time allowed, too', async () => {
      vi.useFakeTimers();
      answers[PUT] = () => new Promise(() => {});
      const answer = attach();
      await vi.advanceTimersByTimeAsync(25_000);
      await expect(answer).resolves.toEqual({ kind: 'added', hasPhone: true });
    });

    it('another number on the account isn’t this one', async () => {
      answers[PUT] = () => refuse(503, 'unavailable');
      answers[ME] = () =>
        json(
          200,
          meAnswer({
            hasPhone: true,
            phone: { number: '+12125550188', verifiedAt: '2026-12-01T12:00:00Z' },
          }),
        );
      await expect(attach()).resolves.toEqual({ kind: 'unavailable' });
    });

    it('a refusal is an answer: the account isn’t read', async () => {
      answers[PUT] = () => refuse(410, 'phone_code_expired');
      await expect(attach()).resolves.toEqual({ kind: 'expired' });
      expect(sent(ME)).toEqual([]);
    });
  });
});

describe('readAccountPhone', () => {
  it('is the number, and when it was confirmed', async () => {
    answers[ME] = added;
    await expect(readAccountPhone()).resolves.toEqual({
      number: PHONE,
      verifiedAt: '2026-12-25T12:00:00Z',
      hasPhone: true,
    });
    expect(sent(ME)[0].session).toBe('Bearer session-jwt');
  });

  it.each([
    ['none', { hasPhone: false, phone: null }, false],
    ['one accounts can’t name', { hasPhone: true, phone: null }, true],
  ])('is null for %s', async (_, me, hasPhone) => {
    answers[ME] = () => json(200, meAnswer(me));
    await expect(readAccountPhone()).resolves.toEqual({
      number: null,
      verifiedAt: null,
      hasPhone,
    });
  });

  it('tells a session that ended from an outage', async () => {
    answers[ME] = () => refuse(401, 'unauthenticated');
    await expect(readAccountPhone()).resolves.toBe('signed_out');
    answers[ME] = () => refuse(503, 'unavailable');
    await expect(readAccountPhone()).resolves.toBeNull();
    expect(JSON.stringify(sentry.captureMessage.mock.calls)).not.toContain('5550123');
    clearSessionStamper();
    await expect(readAccountPhone()).resolves.toBe('signed_out');
  });

  it('gives up in time', async () => {
    vi.useFakeTimers();
    answers[ME] = () => new Promise(() => {});
    const reading = readAccountPhone();
    await vi.advanceTimersByTimeAsync(12_000);
    await expect(reading).resolves.toBeNull();
  });
});

describe('detachAccountPhone', () => {
  const lost = () => Promise.reject(new TypeError('Failed to fetch'));
  const none = () => json(200, meAnswer({ hasPhone: false, phone: null }));

  it('takes the number off, with Turnkey’s copy', async () => {
    await expect(detachAccountPhone(SUB)).resolves.toEqual({ kind: 'removed' });
    const [{ body, session }] = sent(DELETE);
    expect(session).toBe('Bearer session-jwt');
    expect(JSON.parse(body.signedPhoneRemoval.body).parameters).toEqual({
      userId: 'user-1',
      userPhoneNumber: '',
    });
  });

  it('after a lost answer, sends it once more', async () => {
    const replies = [lost, none];
    answers[DELETE] = () => replies.shift()!();
    await expect(detachAccountPhone(SUB)).resolves.toEqual({ kind: 'removed' });
    expect(sent(DELETE)).toHaveLength(2);
    expect(sent(ME)).toEqual([]);
  });

  it.each([
    ['the number is gone', none, 'removed'],
    ['the number is there', added, 'failed'],
    [
      'a text still signs in',
      () => json(200, meAnswer({ hasPhone: true, phone: null })),
      'failed',
    ],
    ['nothing either', lost, 'unknown'],
  ])('with two answers lost, the account says %s', async (_, now, kind) => {
    answers[DELETE] = lost;
    answers[ME] = now;
    await expect(detachAccountPhone(SUB)).resolves.toEqual({ kind });
    expect(sent(DELETE)).toHaveLength(2);
  });

  it('nothing answers at all: it ends, and claims neither', async () => {
    vi.useFakeTimers();
    answers[DELETE] = () => new Promise(() => {});
    answers[ME] = () => new Promise(() => {});
    const removing = detachAccountPhone(SUB);
    // Stamping takes real time: a request still to come would count as the next
    // test's.
    await vi.waitFor(() => expect(sent(DELETE)).toHaveLength(1));
    await vi.advanceTimersByTimeAsync(31_000);
    await expect(removing).resolves.toEqual({ kind: 'unknown' });
  });

  it.each([
    [400, 'bad_request', 'failed'],
    [429, 'rate_limited', 'failed'],
    [401, 'unauthenticated', 'signed_out'],
    [409, 'cannot_hold_phone', 'cannot_hold_phone'],
  ])('a %s %s is %s, and is asked once', async (status, code, kind) => {
    answers[DELETE] = () => refuse(status, code);
    await expect(detachAccountPhone(SUB)).resolves.toEqual({ kind });
    expect(sent(DELETE)).toHaveLength(1);
    expect(JSON.stringify(sentry.captureMessage.mock.calls)).not.toContain('5550123');
  });

  it('Turnkey refusing the key, or no session, is a session that ended', async () => {
    answers[WHOAMI] = () => json(401, { code: 16, message: `no key for ${PHONE}` });
    await expect(detachAccountPhone(SUB)).resolves.toEqual({ kind: 'signed_out' });
    clearSessionStamper();
    await expect(detachAccountPhone(SUB)).resolves.toEqual({ kind: 'signed_out' });
    expect(sent(DELETE)).toEqual([]);
  });
});
