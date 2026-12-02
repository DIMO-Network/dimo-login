/* eslint-disable import/first -- vi.mock calls must precede the imports they mock */
/**
 * Car details: the dauth exchange, din's write and dq's read, over a stubbed
 * fetch. The SDK's authedFetch and DPoP proofs are the real ones, made with a
 * stand-in key; the person's exchange identity comes from cars.ts (mocked).
 */
import { createHash } from 'crypto';

vi.mock('../cars', () => ({ exchangeIdentity: vi.fn() }));
vi.mock('../accountsV2', () => ({
  v2Config: () => ({
    accountsUrl: 'https://accounts.dev.dimo.org',
    dauthUrl: 'https://dauth.dev.dimo.zone/',
    directoryUrl: 'https://did.dev.dimo.zone',
    turnkeyParentOrgId: 'parent-org',
    rpcUrls: { 80002: 'https://rpc.example/amoy' },
  }),
}));
vi.mock('@sentry/react', () => ({ captureException: vi.fn() }));

import type { Session } from '@dimo-network/transactions/accounts';
import { captureException } from '@sentry/react';

import { exchangeIdentity } from '../cars';
import {
  carDetailsEnabled,
  CarDetailsError,
  loadCarDetails,
  saveCarDetails,
  THING_DEFINITION,
} from '../carDetails';

const ENV = {
  REACT_APP_DIN_URL: 'https://din.example/',
  REACT_APP_DQ_URL: 'https://dq.example',
};
const EXCHANGE = 'https://dauth.dev.dimo.zone/exchange';
const DIN = 'https://din.example/v2/documents';
const DQ = 'https://dq.example/query';
const PERSON = 'did:dimo:personpersonpersonperson';
const CAR = 'did:dimo:carcarcarcarcarcarcarcarca';
const OTHER = 'did:dimo:othercarothercarothercar';
const USER = { subOrganizationId: 'sub-jun' };
const VIN = '1N6AD0EVXCC459517';
const DETAILS = {
  name: 'Blue Bronco',
  make: 'Ford',
  model: 'Bronco',
  year: 2021,
  vin: VIN,
  definitionId: 'ford_bronco_2021',
};

const JWK = { kty: 'EC' as const, crv: 'P-256' as const, x: 'x-coord', y: 'y-coord' };
const dpopKey: Session['dpopKey'] = {
  jwk: async () => JWK,
  thumbprint: async () => 'thumb',
  sign: async () => new Uint8Array(64),
};
const identity = (token = 'identity-token'): Session => ({
  did: PERSON,
  token,
  expiresAt: new Date(Date.now() + 900_000),
  dpopKey,
  scopes: ['read'],
});

type Call = { url: string; method: string; headers: Headers; body: unknown };
let calls: Call[];
/** Answers by URL; an exchange answers with a token named for the ability asked. */
let answer: (url: string, body: any) => Response | Promise<Response>;

const exchanged = (body: { abilities: string[]; vehicle: string }) =>
  Response.json({
    token: `${body.abilities[0]}@${body.vehicle}`,
    token_type: 'DPoP',
    expires_in: 300,
    expires_at: new Date(Date.now() + 300_000).toISOString(),
  });

const defaultAnswer = (url: string, body: any): Response => {
  if (url === EXCHANGE) return exchanged(body);
  if (url === DIN) return Response.json({ id: body.id }, { status: 202 });
  if (url === DQ) {
    return Response.json({
      data: {
        latestCloudEvent: {
          data: { ...DETAILS, name: `Car ${body.variables.subject.slice(-4)}` },
        },
      },
    });
  }
  return new Response('not found', { status: 404 });
};

const b64json = (part: string) => JSON.parse(Buffer.from(part, 'base64url').toString());
const proof = (call: Call) => {
  const [header, claims] = call.headers.get('DPoP')!.split('.');
  return { header: b64json(header), claims: b64json(claims) };
};
const ath = (token: string) => createHash('sha256').update(token).digest('base64url');

beforeEach(() => {
  Object.assign(process.env, ENV);
  calls = [];
  answer = defaultAnswer;
  vi.mocked(exchangeIdentity).mockImplementation(async () => identity());
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string, init: RequestInit) => {
      const body = init.body ? JSON.parse(String(init.body)) : undefined;
      calls.push({
        url: String(input),
        method: String(init.method),
        headers: new Headers(init.headers),
        body,
      });
      return answer(String(input), body);
    }),
  );
});
afterEach(() => {
  Object.keys(ENV).forEach((key) => delete process.env[key]);
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('carDetailsEnabled', () => {
  it('needs both din and dq', () => {
    expect(carDetailsEnabled()).toBe(true);
    delete process.env.REACT_APP_DQ_URL;
    expect(carDetailsEnabled()).toBe(false);
    process.env.REACT_APP_DQ_URL = ENV.REACT_APP_DQ_URL;
    process.env.REACT_APP_DIN_URL = '  ';
    expect(carDetailsEnabled()).toBe(false);
  });
});

describe('saveCarDetails', () => {
  it('exchanges for documents:write on the car, then writes the thing definition to din', async () => {
    vi.useFakeTimers({ now: new Date('2026-12-01T10:00:00Z'), toFake: ['Date'] });

    await expect(saveCarDetails(USER, CAR, DETAILS)).resolves.toBe(true);

    expect(exchangeIdentity).toHaveBeenCalledWith(USER);
    expect(calls.map(({ method, url }) => `${method} ${url}`)).toEqual([
      `POST ${EXCHANGE}`,
      `POST ${DIN}`,
    ]);

    const [exchange, write] = calls;
    expect(exchange.body).toEqual({
      vehicle: CAR,
      abilities: ['documents:write'],
      audience: ['din'],
    });
    expect(exchange.headers.get('Authorization')).toBe('DPoP identity-token');
    expect(exchange.headers.get('Content-Type')).toBe('application/json');
    expect(proof(exchange).claims).toMatchObject({
      htm: 'POST',
      htu: EXCHANGE,
      ath: ath('identity-token'),
    });

    const token = `documents:write@${CAR}`;
    expect(write.headers.get('Authorization')).toBe(`DPoP ${token}`);
    expect(write.headers.get('Content-Type')).toBe('application/json');
    // The same DPoP key the exchange token is bound to.
    expect(proof(write).header).toEqual({ typ: 'dpop+jwt', alg: 'ES256', jwk: JWK });
    expect(proof(write).claims).toMatchObject({ htm: 'POST', htu: DIN, ath: ath(token) });
    expect(write.body).toEqual({
      specversion: '1.0',
      id: expect.stringMatching(
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
      ),
      subject: CAR,
      type: THING_DEFINITION,
      time: '2026-12-01T10:00:00.000Z',
      datacontenttype: 'application/json',
      data: DETAILS,
    });
  });

  it('sends only the details it has, the name trimmed and the VIN as a VIN', async () => {
    await saveCarDetails(USER, CAR, {
      name: '  Bronco  ',
      vin: ' 1n6ad0evxcc459517 ',
      make: '',
    });

    expect(calls[1].body).toMatchObject({ data: { name: 'Bronco', vin: VIN } });
    expect(Object.keys((calls[1].body as { data: object }).data)).toEqual([
      'name',
      'vin',
    ]);
  });

  // din refuses any other member (din #25).
  it('sends only the thing definition’s members, leaving out null ones', async () => {
    await saveCarDetails(USER, CAR, {
      name: 'Bronco',
      make: null,
      year: null,
      vin: null,
      color: 'blue',
    } as unknown as Parameters<typeof saveCarDetails>[2]);

    expect((calls[1].body as { data: object }).data).toEqual({ name: 'Bronco' });
  });

  it('counts the name in characters, as din does, not UTF-16 units', async () => {
    await expect(saveCarDetails(USER, CAR, { name: '🚗'.repeat(100) })).resolves.toBe(
      true,
    );
    await expect(saveCarDetails(USER, CAR, { name: '🚗'.repeat(101) })).rejects.toThrow(
      RangeError,
    );
  });

  it('refuses a name that is empty or longer than 100 characters, and sends nothing', async () => {
    await expect(saveCarDetails(USER, CAR, { name: '   ' })).rejects.toThrow(RangeError);
    await expect(saveCarDetails(USER, CAR, { name: 'x'.repeat(101) })).rejects.toThrow(
      RangeError,
    );
    await expect(saveCarDetails(USER, CAR, { name: 'x'.repeat(100) })).resolves.toBe(
      true,
    );
    expect(calls).toHaveLength(2);
  });

  // The year comes from the picked definition, not the person: a catalogue
  // entry with no usable year must not stop the save (Try again would repeat it).
  it.each([0, 1899, 2101, 2021.5])(
    'leaves out a definition year of %s and still saves',
    async (year) => {
      await expect(saveCarDetails(USER, CAR, { name: 'Bronco', year })).resolves.toBe(
        true,
      );
      expect((calls[1].body as { data: object }).data).toEqual({ name: 'Bronco' });
    },
  );

  it('is skipped, with nothing sent, while din or dq is not configured', async () => {
    delete process.env.REACT_APP_DIN_URL;

    await expect(saveCarDetails(USER, CAR, DETAILS)).resolves.toBe(false);

    expect(exchangeIdentity).not.toHaveBeenCalled();
    expect(calls).toEqual([]);
  });

  it('fails when din refuses, without the name or VIN in the error', async () => {
    answer = (url, body) =>
      url === DIN ? new Response('{}', { status: 500 }) : defaultAnswer(url, body);

    const failure = saveCarDetails(USER, CAR, DETAILS);

    await expect(failure).rejects.toBeInstanceOf(CarDetailsError);
    await expect(failure).rejects.toMatchObject({ step: 'din', status: 500 });
    const error = (await failure.catch((caught: unknown) => caught)) as Error;
    expect(error.message).not.toContain(VIN);
    expect(error.message).not.toContain(DETAILS.name);
  });

  it('fails with dauth’s code when the exchange refuses, and writes nothing', async () => {
    answer = (url) =>
      Response.json(
        { error: 'not_covered', error_description: 'no' },
        { status: url === EXCHANGE ? 403 : 500 },
      );

    await expect(saveCarDetails(USER, CAR, DETAILS)).rejects.toMatchObject({
      step: 'exchange',
      status: 403,
      code: 'not_covered',
    });
    expect(calls).toHaveLength(1);
  });

  it('signs in for the exchange again once when dauth refuses the identity token', async () => {
    vi.mocked(exchangeIdentity)
      .mockResolvedValueOnce(identity('stale'))
      .mockResolvedValueOnce(identity('fresh'));
    answer = (url, body) =>
      url === EXCHANGE && calls.length === 1
        ? new Response('{}', { status: 401 })
        : defaultAnswer(url, body);

    await expect(saveCarDetails(USER, CAR, DETAILS)).resolves.toBe(true);

    expect(exchangeIdentity).toHaveBeenLastCalledWith(USER, { fresh: true });
    expect(calls.map((call) => call.headers.get('Authorization'))).toEqual([
      'DPoP stale',
      'DPoP fresh',
      `DPoP documents:write@${CAR}`,
    ]);
  });
});

describe('loadCarDetails', () => {
  it('exchanges for documents:read on each car, then asks dq for its latest thing definition', async () => {
    const details = await loadCarDetails(USER, [CAR]);

    expect(details).toEqual({ [CAR]: { ...DETAILS, name: 'Car arca' } });
    const [exchange, read] = calls;
    expect(exchange.url).toBe(EXCHANGE);
    expect(exchange.body).toEqual({
      vehicle: CAR,
      abilities: ['documents:read'],
      audience: ['dq'],
    });
    expect(read.url).toBe(DQ);
    expect(read.method).toBe('POST');
    expect(read.headers.get('Authorization')).toBe(`DPoP documents:read@${CAR}`);
    expect(proof(read).claims).toMatchObject({
      htm: 'POST',
      htu: DQ,
      ath: ath(`documents:read@${CAR}`),
    });
    // dq #76's read, exactly.
    expect(read.body).toEqual({
      query:
        'query LatestThingDefinition($subject: String!) { latestCloudEvent(subject: $subject, filter: {type: "dimo.document.thing.definition"}) { header { id type subject source producer time } data } }',
      variables: { subject: CAR },
    });
  });

  it('reuses a car’s read token while it lasts, for the same exchange identity', async () => {
    const signedIn = identity();
    vi.mocked(exchangeIdentity).mockResolvedValue(signedIn);
    await loadCarDetails(USER, [CAR]);
    await loadCarDetails(USER, [CAR]);
    expect(calls.map(({ url }) => url)).toEqual([EXCHANGE, DQ, DQ]);

    // A new identity (signed in again) mints new tokens.
    vi.mocked(exchangeIdentity).mockResolvedValue(identity());
    await loadCarDetails(USER, [CAR]);
    expect(calls.map(({ url }) => url)).toEqual([EXCHANGE, DQ, DQ, EXCHANGE, DQ]);
  });

  it('leaves out a car with no details yet, and reports nothing', async () => {
    answer = (url, body) =>
      url === DQ
        ? Response.json({ data: { latestCloudEvent: null } })
        : defaultAnswer(url, body);

    await expect(loadCarDetails(USER, [CAR, OTHER])).resolves.toEqual({});
    expect(captureException).not.toHaveBeenCalled();
  });

  it('leaves out a car dq refuses, and reports dq’s code', async () => {
    answer = (url, body) =>
      url === DQ
        ? Response.json({
            data: { latestCloudEvent: null },
            errors: [{ message: 'not allowed', extensions: { code: 'UNAUTHORIZED' } }],
          })
        : defaultAnswer(url, body);

    await expect(loadCarDetails(USER, [CAR])).resolves.toEqual({});
    expect(captureException).toHaveBeenCalledTimes(1);
    expect(vi.mocked(captureException).mock.calls[0][0]).toMatchObject({
      step: 'dq',
      status: 200,
      code: 'UNAUTHORIZED',
    });
  });

  it('leaves out a car when dq refuses the token (401)', async () => {
    answer = (url, body) =>
      url === DQ ? new Response('', { status: 401 }) : defaultAnswer(url, body);

    await expect(loadCarDetails(USER, [CAR])).resolves.toEqual({});
    expect(vi.mocked(captureException).mock.calls[0][0]).toMatchObject({
      step: 'dq',
      status: 401,
    });
  });

  it('leaves out a car whose details cannot be read, reports it without the details, and reads the rest', async () => {
    answer = (url, body) =>
      url === EXCHANGE && body.vehicle === CAR
        ? new Response('{}', { status: 502 })
        : defaultAnswer(url, body);

    const details = await loadCarDetails(USER, [CAR, OTHER]);

    expect(Object.keys(details)).toEqual([OTHER]);
    expect(captureException).toHaveBeenCalledTimes(1);
    const [error] = vi.mocked(captureException).mock.calls[0];
    expect(error).toBeInstanceOf(CarDetailsError);
    expect(error).toMatchObject({ step: 'exchange', status: 502 });
  });

  it('reports a dq error without its message, which could quote the document', async () => {
    answer = (url, body) =>
      url === DQ
        ? Response.json({ data: null, errors: [{ message: `bad ${VIN}` }] })
        : defaultAnswer(url, body);

    await expect(loadCarDetails(USER, [CAR])).resolves.toEqual({});

    const [error] = vi.mocked(captureException).mock.calls[0] as [Error];
    expect(error).toMatchObject({ step: 'dq' });
    expect(error.message).not.toContain(VIN);
  });

  it('ignores a document without a usable name, and keeps only the known fields', async () => {
    answer = (url, body) => {
      if (url !== DQ) return defaultAnswer(url, body);
      const data =
        body.variables.subject === CAR
          ? { make: 'Ford' }
          : { name: 'Daily', year: '2021', extra: true, model: 'Bronco' };
      return Response.json({ data: { latestCloudEvent: { data } } });
    };

    await expect(loadCarDetails(USER, [CAR, OTHER])).resolves.toEqual({
      [OTHER]: { name: 'Daily', model: 'Bronco' },
    });
  });

  it('reads nothing while din or dq is not configured', async () => {
    delete process.env.REACT_APP_DQ_URL;

    await expect(loadCarDetails(USER, [CAR])).resolves.toEqual({});
    expect(exchangeIdentity).not.toHaveBeenCalled();
    expect(calls).toEqual([]);
  });
});
