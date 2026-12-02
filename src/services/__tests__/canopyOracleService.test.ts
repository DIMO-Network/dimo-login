import type { Mock } from 'vitest';

import { translateText } from '../../i18n';
import {
  claimInsurancePull,
  getCanopyOracleUrl,
  getInsurancePull,
  OracleError,
} from '../canopyOracleService';

const ORACLE = 'https://canopy-oracle.dimo.zone';
const PULL_ID = '59ced597-b48f-49e3-9756-799e4c6f79a0';

const respond = (status: number, body: unknown) =>
  vi.fn().mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    json: () => Promise.resolve(body),
  });

const realFetch = global.fetch;

afterEach(() => {
  global.fetch = realFetch;
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

it('claims the pull with the user JWT', async () => {
  const pending = { pullId: PULL_ID, status: 'pending', documents: 0 };
  global.fetch = respond(202, pending);

  await expect(claimInsurancePull(ORACLE, 'user-jwt', PULL_ID)).resolves.toEqual(pending);

  const [url, init] = (global.fetch as Mock).mock.calls[0];
  expect(url).toBe(`${ORACLE}/v1/pulls`);
  expect(init.method).toBe('POST');
  expect(init.headers.Authorization).toBe('Bearer user-jwt');
  expect(JSON.parse(init.body)).toEqual({ pullId: PULL_ID });
});

it("surfaces the oracle's message when it refuses the claim", async () => {
  global.fetch = respond(403, {
    code: 403,
    message: 'This insurer connection was started for a different DIMO account.',
  });

  const err = await claimInsurancePull(ORACLE, 'user-jwt', PULL_ID).catch((e) => e);
  expect(err).toBeInstanceOf(OracleError);
  expect(err.status).toBe(403);
  expect(err.message).toBe(
    'This insurer connection was started for a different DIMO account.',
  );
  expect(err.toMessage()).toBe(
    'This insurer connection was started for a different DIMO account.',
  );
});

it('answers a non-JSON error with plain copy and its status', async () => {
  global.fetch = vi.fn().mockResolvedValue({
    ok: false,
    status: 502,
    json: () => Promise.reject(new Error('not json')),
  });

  const err = await getInsurancePull(ORACLE, 'user-jwt', PULL_ID).catch((e) => e);
  expect(err).toBeInstanceOf(OracleError);
  expect(err.status).toBe(502);
  // English for Sentry; the user reads the same copy in their language.
  expect(err.message).toBe('Importing your insurance documents failed.');
  expect(err.toMessage()).toEqual({ key: 'insurance.error.import_failed' });
  expect(translateText(err.toMessage())).toBe(
    'Importing your insurance documents failed.',
  );
});

it('rejects a success that is not a pull instead of passing it on', async () => {
  global.fetch = respond(200, null);
  await expect(getInsurancePull(ORACLE, 'user-jwt', PULL_ID)).rejects.toBeInstanceOf(
    OracleError,
  );

  global.fetch = respond(200, { status: 'weird', documents: 'x' });
  await expect(getInsurancePull(ORACLE, 'user-jwt', PULL_ID)).rejects.toBeInstanceOf(
    OracleError,
  );

  global.fetch = respond(200, { pullId: PULL_ID, status: 'imported' });
  await expect(getInsurancePull(ORACLE, 'user-jwt', PULL_ID)).rejects.toBeInstanceOf(
    OracleError,
  );
});

it('lets network failures through as they are, so callers can retry them', async () => {
  global.fetch = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
  const err = await getInsurancePull(ORACLE, 'user-jwt', PULL_ID).catch((e) => e);
  expect(err).toBeInstanceOf(TypeError);
});

it('aborts a request the oracle leaves hanging after 20 seconds', async () => {
  vi.useFakeTimers();
  global.fetch = vi.fn(
    (_url: RequestInfo | URL, init?: RequestInit) =>
      new Promise<Response>((_, reject) => {
        init?.signal?.addEventListener('abort', () =>
          reject(new DOMException('The operation was aborted.', 'AbortError')),
        );
      }),
  );

  const pending = getInsurancePull(ORACLE, 'user-jwt', PULL_ID).catch((e) => e);
  await vi.advanceTimersByTimeAsync(19_999);
  expect((global.fetch as Mock).mock.calls[0][1].signal.aborted).toBe(false);
  await vi.advanceTimersByTimeAsync(1);

  const err = await pending;
  expect(err).not.toBeInstanceOf(OracleError);
  expect(err.name).toBe('AbortError');
});

it('reads the import status of the pull', async () => {
  global.fetch = respond(200, { pullId: PULL_ID, status: 'imported', documents: 4 });

  await expect(getInsurancePull(ORACLE, 'user-jwt', PULL_ID)).resolves.toMatchObject({
    status: 'imported',
    documents: 4,
  });
  expect((global.fetch as Mock).mock.calls[0][0]).toBe(`${ORACLE}/v1/pulls/${PULL_ID}`);
});

it('reads the oracle URL from the environment without a trailing slash', () => {
  vi.stubEnv('REACT_APP_CANOPY_ORACLE_URL', '');
  expect(getCanopyOracleUrl()).toBeNull();
  vi.stubEnv('REACT_APP_CANOPY_ORACLE_URL', 'http://localhost:8082/');
  expect(getCanopyOracleUrl()).toBe('http://localhost:8082');
});
