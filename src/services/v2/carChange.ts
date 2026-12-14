/**
 * carChange.ts
 *
 * What a move (carMove.ts) or a sale (carTransfer.ts) of a car can run into
 * that the two share, read from the SDK's errors for the screens, and the
 * clock rule they share with the car delete flow (carDelete.ts): the context's
 * `now` is dauth's clock already (cars.ts), so no clockOffsetMs is passed to
 * moveCar or sellCar, or the offset would count twice; a custody change the
 * directory refused, or a sign-in that found the device clock far off, forgets
 * the v2 session, so the next try signs in again and measures the offset
 * afresh. Loaded with the move and sale screens only.
 */
import {
  ClockSkewError,
  DeactivatedError,
  DidNotFoundError,
  DirectoryRejectedError,
  HeadMovedError,
  PolicyError,
  UsageError,
} from '@dimo-network/transactions/accounts';

import { forgetV2Session } from './accountsV2';

/**
 * - `not_controlled`: the person's control of the car ended (sold, or moved
 *   to another of their accounts);
 * - `deleted`: the car was deleted;
 * - `custody_missing`: no custody key of the person's is the car's;
 * - `unknown_car`: the person's records (or the directory) have no such car;
 * - `refused`: the directory refused the custody change (a 4xx other than
 *   409: the time didn't match its clock, say): this attempt didn't apply;
 * - `clock_skew`: a sign-in found the device clock more than 24 h off;
 * - `cancelled`: the person closed a passkey prompt (useCarSession);
 * - `failed`: anything else, whose outcome may be unknown. A 409
 *   (HeadMovedError) is one: the head moved, perhaps to an earlier attempt of
 *   this change that landed while the directory's reads lag (sellCar rethrows
 *   that case with the summary grant kept), so it can't be told from a refusal.
 */
export type ChangeFailure =
  | { kind: 'not_controlled' }
  | { kind: 'deleted' }
  | { kind: 'custody_missing' }
  | { kind: 'unknown_car' }
  | { kind: 'refused' }
  | { kind: 'clock_skew' }
  | { kind: 'cancelled' }
  | { kind: 'failed' };

// A WebAuthn prompt the person closed, told by name as PasskeyLogin tells it
// (a DOMException, which isn't always an Error of this realm).
const promptClosed = (error: unknown) =>
  typeof error === 'object' &&
  error !== null &&
  ['NotAllowedError', 'AbortError'].includes(String((error as { name?: unknown }).name));

export const changeFailure = (error: unknown): ChangeFailure => {
  if (error instanceof DeactivatedError) return { kind: 'deleted' };
  if (error instanceof ClockSkewError) return { kind: 'clock_skew' };
  if (error instanceof HeadMovedError) return { kind: 'failed' };
  if (error instanceof DirectoryRejectedError) return { kind: 'refused' };
  if (error instanceof DidNotFoundError) return { kind: 'unknown_car' };
  if (error instanceof UsageError) {
    if (error.code === 'car_deleted') return { kind: 'deleted' };
    if (error.code === 'car_not_controlled') return { kind: 'not_controlled' };
    if (error.code === 'car_unknown') return { kind: 'unknown_car' };
  }
  if (error instanceof PolicyError && error.code === 'custody_key_missing') {
    return { kind: 'custody_missing' };
  }
  if (promptClosed(error)) return { kind: 'cancelled' };
  return { kind: 'failed' };
};

/**
 * Outcomes of the person's doing or the directory's answer, which the screens
 * show and never report to Sentry: a closed passkey prompt, a refusal, a code
 * that isn't one or is out of date, the person's own car or account, an
 * acceptance that doesn't match, a buyer whose account is gone, a sale not
 * landed yet, a second session ended.
 */
const EXPECTED = new Set([
  'cancelled',
  'refused',
  'code_invalid',
  'wrong_car',
  'stale',
  'self',
  'acceptance_invalid',
  'buyer_unavailable',
  'not_yet',
  'signed_out',
]);

/** Whether a failure kind (ChangeFailure, MoveFailure, TransferFailure) is an expected outcome. */
export const isExpected = ({ kind }: { kind: string }): boolean => EXPECTED.has(kind);

/**
 * Whether a custody change's failure may come from the clock, so the next try
 * should measure it again: a refusal, a 409 (an unknown outcome, but its
 * effectiveAt may have been off too), or a sign-in that found the clock off.
 */
export const clockMayBeOff = (error: unknown, failure: { kind: string }): boolean =>
  error instanceof HeadMovedError || ['refused', 'clock_skew'].includes(failure.kind);

/**
 * Runs a custody change; when `remeasure` says its failure may come from the
 * clock, forgets the v2 session, so the next try measures it again.
 */
export const measuringClock = async <T>(
  call: () => Promise<T>,
  remeasure: (error: unknown) => boolean,
): Promise<T> => {
  try {
    return await call();
  } catch (error) {
    if (remeasure(error)) forgetV2Session();
    throw error;
  }
};
