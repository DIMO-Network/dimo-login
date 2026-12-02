/**
 * canopyOracleService.ts
 *
 * Client for canopy-oracle, which imports the insurance documents of a Canopy
 * Connect pull into the user's DIMO glovebox. The popup claims the pull the user
 * just made, with the user's DIMO JWT, then follows the import:
 *
 *   POST {oracle}/v1/pulls { pullId }   202 InsurancePull
 *   GET  {oracle}/v1/pulls/{pullId}     200 InsurancePull
 *
 * The oracle only imports a pull tagged with the caller's account (the
 * `dimo_account` pull metadata InsuranceImportView sets), and only to that account.
 */

import { message, type Text } from '../i18n';
import { fetchWithTimeout } from '../utils/withTimeout';

export type InsurancePullStatus =
  'pending' | 'imported' | 'failed' | 'reconnect_required';

export interface InsurancePull {
  pullId: string;
  status: InsurancePullStatus;
  /** Insurance documents in the glovebox so far. */
  documents: number;
  /** Why the import failed, worded for the user (in English, from the oracle). */
  error?: string;
  /** Where the user signs in to their insurer again. */
  reconnectUrl?: string;
}

const REQUEST_TIMEOUT_MS = 20_000;

// English for logs and Sentry; the user reads insurance.error.import_failed.
const IMPORT_FAILED = 'Importing your insurance documents failed.';

/**
 * An answer from the oracle that isn't a pull. A 4xx means retrying won't help;
 * a 5xx may pass. `message` is the oracle's own (English) wording when it gave
 * one, else generic English copy; toMessage() is what the user reads.
 */
export class OracleError extends Error {
  constructor(
    readonly status: number,
    reason: string,
    private readonly shown: Text = reason,
  ) {
    super(reason);
    this.name = 'OracleError';
  }

  /** The oracle's wording as it is, or our copy in the user's language. */
  toMessage(): Text {
    return this.shown;
  }
}

const importFailed = (status: number) =>
  new OracleError(status, IMPORT_FAILED, message('insurance.error.import_failed'));

/** The oracle's base URL, or null when this deployment has no oracle. */
export const getCanopyOracleUrl = (): string | null =>
  process.env.REACT_APP_CANOPY_ORACLE_URL?.trim().replace(/\/+$/, '') || null;

const STATUSES: InsurancePullStatus[] = [
  'pending',
  'imported',
  'failed',
  'reconnect_required',
];

const isInsurancePull = (body: unknown): body is InsurancePull =>
  typeof body === 'object' &&
  body !== null &&
  STATUSES.includes((body as InsurancePull).status) &&
  typeof (body as InsurancePull).documents === 'number';

/**
 * Calls the oracle. Network failures and timeouts reject with their own errors; an
 * error answer rejects with an OracleError, and so does an answer that isn't a pull.
 */
async function request(
  url: string,
  jwt: string,
  init: RequestInit = {},
): Promise<InsurancePull> {
  const response = await fetchWithTimeout(
    url,
    {
      ...init,
      headers: {
        'Authorization': `Bearer ${jwt}`,
        'Content-Type': 'application/json',
        ...init.headers,
      },
    },
    REQUEST_TIMEOUT_MS,
  );
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const oracleMessage: unknown = body?.message;
    throw typeof oracleMessage === 'string' && oracleMessage
      ? new OracleError(response.status, oracleMessage)
      : importFailed(response.status);
  }
  if (!isInsurancePull(body)) throw importFailed(502);
  return body;
}

/** Claims the pull for the signed-in account and starts importing it. */
export const claimInsurancePull = (
  oracleUrl: string,
  jwt: string,
  pullId: string,
): Promise<InsurancePull> =>
  request(`${oracleUrl}/v1/pulls`, jwt, {
    method: 'POST',
    body: JSON.stringify({ pullId }),
  });

/** Reads the import status of a pull the account claimed. */
export const getInsurancePull = (
  oracleUrl: string,
  jwt: string,
  pullId: string,
): Promise<InsurancePull> =>
  request(`${oracleUrl}/v1/pulls/${encodeURIComponent(pullId)}`, jwt);
