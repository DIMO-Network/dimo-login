import { act, renderHook } from '@testing-library/react';

import type { InsuranceImportStatus } from '../../components/Accounts/ImportInsurance';
import { translateText } from '../../i18n';
import {
  useInsuranceImport,
  MAX_POLL_MS,
  POLL_INTERVAL_MS,
  SLOW_POLL_INTERVAL_MS,
} from '../useInsuranceImport';
import {
  claimInsurancePull,
  getCanopyOracleUrl,
  getInsurancePull,
  OracleError,
} from '../../services/canopyOracleService';

// The hook only talks to the oracle through these; OracleError stays real so
// `instanceof` works.
vi.mock('../../services/canopyOracleService', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/canopyOracleService')>()),
  claimInsurancePull: vi.fn(),
  getInsurancePull: vi.fn(),
  getCanopyOracleUrl: vi.fn(),
}));

const PULL_ID = 'pull-1';
const ORACLE = 'http://oracle';
const mockedClaim = vi.mocked(claimInsurancePull);
const mockedGet = vi.mocked(getInsurancePull);
const mockedUrl = vi.mocked(getCanopyOracleUrl);

const renderImport = (jwt = 'user-jwt') =>
  renderHook(({ token }) => useInsuranceImport(token), {
    initialProps: { token: jwt },
  });

/** The status as the user reads it, in English. */
const shown = (status: InsuranceImportStatus) =>
  status.kind === 'failed'
    ? { ...status, message: translateText(status.message) }
    : status;

beforeEach(() => {
  vi.useFakeTimers();
  mockedUrl.mockReturnValue(ORACLE);
});

afterEach(() => {
  vi.useRealTimers();
});

const pull = (status: string, documents = 0, error?: string) =>
  ({ pullId: PULL_ID, status, documents, error }) as Awaited<
    ReturnType<typeof getInsurancePull>
  >;

// Lets awaited promises settle, then runs the next poll.
const nextPoll = async (ms = POLL_INTERVAL_MS) => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
};

type Hook = ReturnType<typeof renderImport>['result'];

const startImport = async (result: Hook) => {
  await act(async () => {
    void result.current.start(PULL_ID);
  });
};

it('claims the pull and polls until the documents are imported', async () => {
  mockedClaim.mockResolvedValue(pull('pending'));
  mockedGet
    .mockResolvedValueOnce(pull('pending'))
    .mockResolvedValueOnce(pull('imported', 4));
  const { result } = renderImport();

  await startImport(result);
  expect(mockedClaim).toHaveBeenCalledWith(ORACLE, 'user-jwt', PULL_ID);
  expect(result.current.status).toEqual({ kind: 'importing' });

  await nextPoll();
  expect(mockedGet).toHaveBeenCalledTimes(1);
  expect(result.current.status).toEqual({ kind: 'importing' });
  await nextPoll();

  expect(mockedGet).toHaveBeenCalledTimes(2);
  expect(mockedGet).toHaveBeenLastCalledWith(ORACLE, 'user-jwt', PULL_ID);
  expect(result.current.status).toEqual({ kind: 'imported', documents: 4 });
});

it('keeps polling through network errors and server hiccups', async () => {
  mockedClaim.mockResolvedValue(pull('pending'));
  mockedGet
    .mockRejectedValueOnce(new TypeError('Failed to fetch'))
    .mockRejectedValueOnce(new OracleError(503, 'Internal error.'))
    .mockResolvedValueOnce(pull('imported', 1));
  const { result } = renderImport();

  await startImport(result);
  await nextPoll();
  expect(result.current.status).toEqual({ kind: 'importing' });
  await nextPoll();
  expect(result.current.status).toEqual({ kind: 'importing' });
  await nextPoll();

  expect(result.current.status).toEqual({ kind: 'imported', documents: 1 });
});

it('stops on an answer that retrying will not change', async () => {
  mockedClaim.mockResolvedValue(pull('pending'));
  mockedGet.mockRejectedValueOnce(
    new OracleError(404, 'We couldn’t find that insurer connection.'),
  );
  const { result } = renderImport();

  await startImport(result);
  await nextPoll();

  expect(shown(result.current.status)).toEqual({
    kind: 'failed',
    message: 'We couldn’t find that insurer connection.',
  });
  await nextPoll();
  expect(mockedGet).toHaveBeenCalledTimes(1);
});

it('says so when the DIMO session expires mid-import', async () => {
  mockedClaim.mockResolvedValue(pull('pending'));
  mockedGet.mockRejectedValueOnce(new OracleError(401, 'Invalid or expired JWT'));
  const { result } = renderImport();

  await startImport(result);
  await nextPoll();

  expect(shown(result.current.status)).toEqual({
    kind: 'failed',
    message: 'Your DIMO session expired. Sign in again to finish importing.',
  });
});

it('polls with the latest session token', async () => {
  mockedClaim.mockResolvedValue(pull('pending'));
  mockedGet.mockResolvedValue(pull('pending'));
  const { result, rerender } = renderImport('first-jwt');

  await startImport(result);
  rerender({ token: 'refreshed-jwt' });
  await nextPoll();

  expect(mockedClaim).toHaveBeenCalledWith(ORACLE, 'first-jwt', PULL_ID);
  expect(mockedGet).toHaveBeenLastCalledWith(ORACLE, 'refreshed-jwt', PULL_ID);
});

it("reports the oracle's failure message", async () => {
  mockedClaim.mockResolvedValue(
    pull('failed', 0, 'We couldn’t sign in to your insurer with those details.'),
  );
  const { result } = renderImport();

  await act(async () => {
    await result.current.start(PULL_ID);
  });

  expect(shown(result.current.status)).toEqual({
    kind: 'failed',
    message: 'We couldn’t sign in to your insurer with those details.',
  });
  expect(mockedGet).not.toHaveBeenCalled();
});

it('asks the user to sign in to the insurer again when the oracle says so', async () => {
  mockedClaim.mockResolvedValue(pull('reconnect_required'));
  const { result } = renderImport();

  await act(async () => {
    await result.current.start(PULL_ID);
  });

  expect(shown(result.current.status)).toEqual({
    kind: 'failed',
    message:
      'Your insurer needs you to sign in again. Import from your insurer to reconnect.',
  });
});

it('reports a refused claim as final', async () => {
  mockedClaim.mockRejectedValue(
    new OracleError(
      403,
      'This insurer connection was started for a different DIMO account.',
    ),
  );
  const { result } = renderImport();

  await act(async () => {
    await result.current.start(PULL_ID);
  });

  expect(shown(result.current.status)).toEqual({
    kind: 'failed',
    message: 'This insurer connection was started for a different DIMO account.',
  });
});

it('lets a claim that never reached the oracle be retried for the same pull', async () => {
  mockedClaim
    .mockRejectedValueOnce(new TypeError('Failed to fetch'))
    .mockResolvedValueOnce(pull('imported', 2));
  const { result } = renderImport();

  await act(async () => {
    await result.current.start(PULL_ID);
  });
  expect(shown(result.current.status)).toEqual({
    kind: 'failed',
    message: 'We couldn’t reach DIMO to import your documents. Please try again.',
    retryable: true,
  });

  await act(async () => {
    result.current.retry();
  });

  expect(mockedClaim).toHaveBeenCalledTimes(2);
  expect(mockedClaim).toHaveBeenLastCalledWith(ORACLE, 'user-jwt', PULL_ID);
  expect(result.current.status).toEqual({ kind: 'imported', documents: 2 });
});

it('lets a claim the oracle failed on (5xx) be retried too', async () => {
  mockedClaim.mockRejectedValueOnce(new OracleError(502, 'Bad gateway'));
  const { result } = renderImport();

  await act(async () => {
    await result.current.start(PULL_ID);
  });

  expect(result.current.status).toMatchObject({ kind: 'failed', retryable: true });
});

it('keeps watching a slow import, less often, until it lands', async () => {
  mockedClaim.mockResolvedValue(pull('pending'));
  mockedGet.mockResolvedValue(pull('pending'));
  const { result } = renderImport();

  await startImport(result);
  for (let waited = 0; waited <= MAX_POLL_MS; waited += POLL_INTERVAL_MS) {
    await nextPoll();
  }
  expect(result.current.status).toEqual({ kind: 'importing', slow: true });

  const polls = mockedGet.mock.calls.length;
  await nextPoll(POLL_INTERVAL_MS);
  expect(mockedGet).toHaveBeenCalledTimes(polls);

  mockedGet.mockResolvedValue(pull('imported', 1));
  await nextPoll(SLOW_POLL_INTERVAL_MS - POLL_INTERVAL_MS);
  expect(result.current.status).toEqual({ kind: 'imported', documents: 1 });
});

it('stops polling on reset', async () => {
  mockedClaim.mockResolvedValue(pull('pending'));
  mockedGet.mockResolvedValue(pull('pending'));
  const { result } = renderImport();

  await startImport(result);
  await nextPoll();
  const polls = mockedGet.mock.calls.length;
  act(() => result.current.reset());
  await nextPoll();
  await nextPoll();

  expect(mockedGet).toHaveBeenCalledTimes(polls);
  expect(result.current.status).toEqual({ kind: 'idle' });
});

it('stops polling once the screen unmounts', async () => {
  mockedClaim.mockResolvedValue(pull('pending'));
  mockedGet.mockResolvedValue(pull('pending'));
  const { result, unmount } = renderImport();

  await startImport(result);
  await nextPoll();
  const polls = mockedGet.mock.calls.length;
  unmount();
  await nextPoll();
  await nextPoll();

  expect(mockedGet).toHaveBeenCalledTimes(polls);
});

it('fails plainly when no oracle is configured', async () => {
  mockedUrl.mockReturnValue(null);
  const { result } = renderImport();

  await act(async () => {
    await result.current.start(PULL_ID);
  });

  expect(shown(result.current.status)).toEqual({
    kind: 'failed',
    message: 'Insurance import isn’t available right now.',
  });
  expect(mockedClaim).not.toHaveBeenCalled();
});
