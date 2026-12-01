import { useCallback, useEffect, useRef, useState } from 'react';

import type { InsuranceImportStatus } from '../components/Accounts/ImportInsurance';
import { message, type Text } from '../i18n';
import {
  claimInsurancePull,
  getCanopyOracleUrl,
  getInsurancePull,
  InsurancePull,
  OracleError,
} from '../services/canopyOracleService';

export const POLL_INTERVAL_MS = 3_000;
/** Imports normally land in well under a minute; past this, poll less often. */
export const MAX_POLL_MS = 3 * 60_000;
export const SLOW_POLL_INTERVAL_MS = 15_000;

const toStatus = (pull: InsurancePull): InsuranceImportStatus | null => {
  switch (pull.status) {
    case 'imported':
      return { kind: 'imported', documents: pull.documents };
    case 'failed':
      return {
        kind: 'failed',
        // The oracle's own reason is English; ours follows the user's language.
        message: pull.error || message('insurance.error.import_failed'),
      };
    case 'reconnect_required':
      return { kind: 'failed', message: message('insurance.error.reconnect') };
    default:
      return null;
  }
};

// A 4xx from the oracle won't change on retry; a network error, timeout or 5xx may.
const isFinal = (err: unknown): err is OracleError =>
  err instanceof OracleError && err.status >= 400 && err.status < 500;

const finalMessage = (err: OracleError): Text =>
  err.status === 401 ? message('insurance.error.session_expired') : err.toMessage();

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Hands a Canopy pull to canopy-oracle and follows its import until the documents
 * are in the glovebox or it fails. Polling rides out network blips and keeps going,
 * less often, if the import is slow. A claim that couldn't reach the oracle can be
 * retried for the same pull, without signing in to the insurer again.
 */
export const useInsuranceImport = (jwt: string) => {
  const [status, setStatus] = useState<InsuranceImportStatus>({ kind: 'idle' });
  const run = useRef(0);
  const lastPullId = useRef<string | null>(null);
  // Polls outlive the render that started them; use the session's latest token.
  const jwtRef = useRef(jwt);
  jwtRef.current = jwt;

  // Stop polling when the screen goes away.
  useEffect(() => () => void (run.current += 1), []);

  const start = useCallback(async (pullId: string) => {
    const thisRun = ++run.current;
    const current = () => run.current === thisRun;
    lastPullId.current = pullId;

    const oracleUrl = getCanopyOracleUrl();
    if (!oracleUrl) {
      setStatus({ kind: 'failed', message: message('insurance.error.not_available') });
      return;
    }
    setStatus({ kind: 'importing' });

    let pull: InsurancePull;
    try {
      pull = await claimInsurancePull(oracleUrl, jwtRef.current, pullId);
    } catch (err) {
      if (!current()) return;
      setStatus(
        isFinal(err)
          ? { kind: 'failed', message: finalMessage(err) }
          : {
              kind: 'failed',
              message: message('insurance.error.unreachable'),
              retryable: true,
            },
      );
      return;
    }

    const slowAfter = Date.now() + MAX_POLL_MS;
    let done = toStatus(pull);
    while (current() && !done) {
      const slow = Date.now() > slowAfter;
      if (slow) setStatus({ kind: 'importing', slow: true });
      await wait(slow ? SLOW_POLL_INTERVAL_MS : POLL_INTERVAL_MS);
      if (!current()) return;
      try {
        done = toStatus(await getInsurancePull(oracleUrl, jwtRef.current, pullId));
      } catch (err) {
        if (isFinal(err)) {
          done = { kind: 'failed', message: finalMessage(err) };
        }
        // Otherwise the import goes on without us; ask again next time.
      }
    }
    if (current() && done) setStatus(done);
  }, []);

  /** Claims the last pull again, after a claim that couldn't reach the oracle. */
  const retry = useCallback(() => {
    if (lastPullId.current) void start(lastPullId.current);
  }, [start]);

  const reset = useCallback(() => {
    run.current += 1;
    lastPullId.current = null;
    setStatus({ kind: 'idle' });
  }, []);

  return { status, start, retry, reset };
};
