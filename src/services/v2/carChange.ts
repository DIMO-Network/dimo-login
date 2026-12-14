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
 * - `refused`: the directory refused the custody change in a way that proves
 *   it didn't apply (provesNotApplied: a 400 after its prev check, such as a
 *   time that didn't match its clock, or a full log): this attempt didn't;
 * - `clock_skew`: a sign-in found the device clock more than 24 h off;
 * - `cancelled`: the person closed a passkey prompt (useCarSession);
 * - `failed`: anything else, whose outcome may be unknown. A 409
 *   (HeadMovedError) is one: the head moved, perhaps to an earlier attempt of
 *   this change that landed while the directory's reads lag (sellCar rethrows
 *   that case with the summary grant kept), so it can't be told from a refusal.
 *   So is any other 4xx (a proxy's 408, a 400 answered before the prev check):
 *   the SDK rethrows those as unknown outcomes when its re-read fails or lags.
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

// The directory's refusals that prove an operation didn't land, as the SDK's
// refusalProvesNoSale reads them (its sale and move submits): a 400 its prev
// check let through (bad signature, or a transition it refuses, such as a
// stale effectiveAt) or a 422 for a full log. A deactivated 400 proves it
// only when the log ends in the tombstone, which the screens don't read: it
// stays unknown here.
const AFTER_PREV_400 = /^invalid (signature|transition): /;
const LOG_FULL_422 = /^operation log is full/;
const DEACTIVATED_400 = 'invalid transition: DID has been deactivated';

/** Whether a directory refusal proves the operation didn't land (refusalProvesNoSale). */
export const provesNotApplied = (error: unknown): boolean =>
  error instanceof DirectoryRejectedError &&
  error.message !== DEACTIVATED_400 &&
  ((error.status === 400 && AFTER_PREV_400.test(error.message)) ||
    (error.status === 422 && LOG_FULL_422.test(error.message)));

/**
 * A WebAuthn prompt the person closed, told by name as PasskeyLogin tells it
 * (a DOMException, which isn't always an Error of this realm).
 */
export const isPromptClosed = (error: unknown): boolean =>
  typeof error === 'object' &&
  error !== null &&
  ['NotAllowedError', 'AbortError'].includes(String((error as { name?: unknown }).name));

export const changeFailure = (error: unknown): ChangeFailure => {
  if (error instanceof DeactivatedError) return { kind: 'deleted' };
  if (error instanceof ClockSkewError) return { kind: 'clock_skew' };
  if (error instanceof HeadMovedError) return { kind: 'failed' };
  if (error instanceof DirectoryRejectedError) {
    return { kind: provesNotApplied(error) ? 'refused' : 'failed' };
  }
  if (error instanceof DidNotFoundError) return { kind: 'unknown_car' };
  if (error instanceof UsageError) {
    if (error.code === 'car_deleted') return { kind: 'deleted' };
    if (error.code === 'car_not_controlled') return { kind: 'not_controlled' };
    if (error.code === 'car_unknown') return { kind: 'unknown_car' };
  }
  if (error instanceof PolicyError && error.code === 'custody_key_missing') {
    return { kind: 'custody_missing' };
  }
  if (isPromptClosed(error)) return { kind: 'cancelled' };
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
 * should measure it again: any directory refusal or 409 (an unknown one too:
 * its effectiveAt may have been off), or a sign-in that found the clock off.
 */
export const clockMayBeOff = (error: unknown, failure: { kind: string }): boolean =>
  error instanceof HeadMovedError ||
  error instanceof DirectoryRejectedError ||
  ['refused', 'clock_skew'].includes(failure.kind);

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
