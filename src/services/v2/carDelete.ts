/**
 * carDelete.ts
 *
 * Deleting a car the person controls (v2), soft or hard, by the SDK's
 * deleteCar: soft ends live access and keeps the car's history up to the
 * deletion for the apps it was shared with; hard refuses everyone, the person
 * included, everything from the person's ownership (the final era), and its
 * stored data is erased. Both are final, and soft can't become hard later.
 * Hard also reaches back across the person's own earlier eras (a revoke_since)
 * and across a sale whose seller let the new owner delete their data, and
 * stops at an era a protected sale or the genesis opened: the preview and the
 * result list those eras (priorErasErased), which may be an earlier owner's,
 * and the person's own earlier eras it doesn't reach (priorErasRetained).
 * Loaded with the delete screen only.
 *
 * The tombstone's time follows dauth's clock already: the context's `now` is
 * the device clock plus the v2 session's clockOffsetMs (cars.ts), and deleteCar
 * adds its own `clockOffsetMs` to that `now`, so none is passed here, or the
 * offset would count twice. A time refused (clock_skew) forgets the v2
 * session, whose offset may predate a change of the device clock, so the next
 * try signs in again and measures it afresh.
 */
import {
  CarDeleteIncompleteError,
  type CarDeleteMode,
  type CarDeletePreview,
  type CarDeletion,
  ClockSkewError,
  DeactivatedError,
  deleteCar as sdkDeleteCar,
  type PendingCarDeletion,
  PolicyError,
  previewCarDelete,
  resumeCarDelete,
  UsageError,
} from '@dimo-network/transactions/accounts';

import { forgetV2Session, type V2User } from './accountsV2';
import { openContext } from './cars';

export type { CarDeleteMode, CarDeletePreview, CarDeletion };

/**
 * Deletions signed here but not known to be applied, by person and car, for
 * resumeDelete. The signed tombstone deactivates the car for whoever submits
 * it (a bearer credential), so it stays in module memory, as the org host
 * sessions do: never in storage (shareProgress keeps nothing that signs), and
 * never reported (the SDK keeps it off the error's enumerable fields). It
 * outlives the screen, so the person sent to sign in can finish it on coming
 * back; a reload forgets it, and the car then reads as it really is.
 */
const pending = new Map<string, PendingCarDeletion>();
const pendingKey = (user: V2User, car: string) => `${user.subOrganizationId} ${car}`;

/**
 * A deletion of `car` signed here but not confirmed, if any (resumeDelete
 * finishes it): its mode, and what it found of earlier eras (the ones it also
 * erases, and the person's own it keeps), for the screen that offers to finish
 * it. Never the signed tombstone. One an older SDK kept, without the eras it
 * erases, erases none (as resuming it reads).
 */
export const pendingDelete = (
  user: V2User,
  car: string,
):
  | (Pick<PendingCarDeletion, 'mode' | 'priorErasRetained'> & {
      priorErasErased: number[];
    })
  | undefined => {
  const kept = pending.get(pendingKey(user, car));
  return (
    kept && {
      mode: kept.mode,
      priorErasRetained: kept.priorErasRetained,
      priorErasErased: kept.priorErasErased ?? [],
    }
  );
};

/** Runs a car call; a time refused forgets the v2 session, so the next try measures the clock again. */
const measuringClock = async <T>(call: () => Promise<T>): Promise<T> => {
  try {
    return await call();
  } catch (error) {
    if (deleteFailure(error).kind === 'clock_skew') forgetV2Session();
    throw error;
  }
};

/**
 * Keeps the pending deletion when the outcome is unknown (car_delete_incomplete),
 * and forgets it once the car's fate is known: deleted (by this tombstone or
 * another), refused for good (stale, clock skew), or not the person's.
 */
const settle = async (
  user: V2User,
  car: string,
  run: () => Promise<CarDeletion>,
): Promise<CarDeletion> => {
  const key = pendingKey(user, car);
  try {
    const deletion = await measuringClock(run);
    pending.delete(key);
    return deletion;
  } catch (error) {
    const { kind } = deleteFailure(error);
    if (error instanceof CarDeleteIncompleteError) {
      if (error.code === 'car_delete_incomplete') pending.set(key, error.pending);
      else pending.delete(key);
    } else if (kind === 'already' || kind === 'not_controlled') {
      pending.delete(key);
    }
    throw error;
  }
};

/**
 * What deleting `car` in `mode` would do, read-only: the car's state (only
 * `active` can be deleted) and, for hard, the earlier eras it also erases and
 * the person's earlier eras of it that keep their history (null when that
 * couldn't be checked).
 */
export const previewDelete = async (
  user: V2User,
  car: string,
  mode: CarDeleteMode,
): Promise<CarDeletePreview> =>
  measuringClock(async () => previewCarDelete(await openContext(user), { car, mode }));

/** Deletes `car` in `mode`, signing a fresh tombstone. Throws what deleteCar throws. */
export const deleteCar = async (
  user: V2User,
  car: string,
  mode: CarDeleteMode,
): Promise<CarDeletion> => {
  const ctx = await openContext(user);
  return settle(user, car, () => sdkDeleteCar(ctx, { car, mode }));
};

/**
 * Finishes the deletion of `car` signed here before, without signing again.
 * Throws what resumeCarDelete throws, or Error when none is pending.
 */
export const resumeDelete = async (user: V2User, car: string): Promise<CarDeletion> => {
  const ctx = await openContext(user);
  const signed = pending.get(pendingKey(user, car));
  if (!signed) throw new Error('No car deletion is pending');
  return settle(user, car, () => resumeCarDelete(ctx, signed));
};

/**
 * Why a deletion (or its preview) didn't happen, for the screen:
 * - `incomplete`: signed and sent, not confirmed (it may have applied):
 *   resumeDelete;
 * - `stale`: this tombstone can never apply (another request may have
 *   deleted the car; the next preview tells): start again (deleteCar signs a
 *   fresh tombstone, after a fresh preview);
 * - `already`: the car was deleted already, in `mode` when known;
 * - `clock_skew`: the time couldn't be matched with the servers' (the
 *   directory refused the tombstone's, or a sign-in found the device clock
 *   more than 24 h off): nothing applied;
 * - `not_controlled`: the person's control of the car ended (sold);
 * - `custody_missing`: no custody key of the person's is the car's (it was
 *   sold, or its key moved): nothing was signed;
 * - `unknown_car`: the person's records have no opening for the car;
 * - `cancelled`: the person closed a passkey prompt (useCarSession);
 * - `failed`: anything else, before anything was signed or sent.
 */
export type DeleteFailure =
  | { kind: 'incomplete' }
  | { kind: 'stale' }
  | { kind: 'already'; mode?: CarDeleteMode }
  | { kind: 'clock_skew' }
  | { kind: 'not_controlled' }
  | { kind: 'custody_missing' }
  | { kind: 'unknown_car' }
  | { kind: 'cancelled' }
  | { kind: 'failed' };

// A WebAuthn prompt the person closed, told by name as PasskeyLogin tells it
// (a DOMException, which isn't always an Error of this realm).
const promptClosed = (error: unknown) =>
  typeof error === 'object' &&
  error !== null &&
  ['NotAllowedError', 'AbortError'].includes(String((error as { name?: unknown }).name));

export const deleteFailure = (error: unknown): DeleteFailure => {
  if (error instanceof CarDeleteIncompleteError) {
    if (error.code === 'car_delete_incomplete') return { kind: 'incomplete' };
    if (error.code === 'car_delete_clock_skew') return { kind: 'clock_skew' };
    return error.appliedMode
      ? { kind: 'already', mode: error.appliedMode }
      : { kind: 'stale' };
  }
  if (error instanceof DeactivatedError) return { kind: 'already' };
  if (error instanceof ClockSkewError) return { kind: 'clock_skew' };
  if (error instanceof UsageError) {
    if (error.code === 'car_deleted') return { kind: 'already' };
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
 * A preview whose car can't be deleted, as the failure deleteCar would meet:
 * deleted already (in the mode its state says), sold, moved to another of the
 * person's accounts or not theirs yet (incoming), or unknown to the directory
 * (`failed`: the preview can be read again). Null for an active car.
 */
export const previewFailure = ({ state }: CarDeletePreview): DeleteFailure | null => {
  switch (state) {
    case 'active':
      return null;
    case 'deleted-soft':
      return { kind: 'already', mode: 'soft' };
    case 'deleted-hard':
      return { kind: 'already', mode: 'hard' };
    case 'sold':
    case 'moved':
    case 'incoming':
      return { kind: 'not_controlled' };
    default:
      return { kind: 'failed' };
  }
};
