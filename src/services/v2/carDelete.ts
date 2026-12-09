/**
 * carDelete.ts
 *
 * Deleting a car the person controls (v2), soft or hard, by the SDK's
 * deleteCar: soft ends live access and keeps the car's history up to the
 * deletion for the apps it was shared with; hard refuses everyone, the person
 * included, everything from the person's ownership (the final era), and its
 * stored data is erased. Both are final, and soft can't become hard later. An
 * earlier owner's eras aren't touched. Loaded with the delete screen only.
 *
 * The tombstone's time follows dauth's clock already: the context's `now` is
 * the device clock plus the v2 session's clockOffsetMs (cars.ts), and deleteCar
 * adds its own `clockOffsetMs` to that `now`, so none is passed here, or the
 * offset would count twice.
 */
import {
  CarDeleteIncompleteError,
  type CarDeleteMode,
  type CarDeletePreview,
  type CarDeletion,
  DeactivatedError,
  deleteCar as sdkDeleteCar,
  type PendingCarDeletion,
  previewCarDelete,
  resumeCarDelete,
  UsageError,
} from '@dimo-network/transactions/accounts';

import type { V2User } from './accountsV2';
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

/** The mode of a deletion of `car` signed here but not confirmed, if any: resumeDelete finishes it. */
export const pendingDeleteMode = (user: V2User, car: string): CarDeleteMode | undefined =>
  pending.get(pendingKey(user, car))?.mode;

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
    const deletion = await run();
    pending.delete(key);
    return deletion;
  } catch (error) {
    if (error instanceof CarDeleteIncompleteError) {
      if (error.code === 'car_delete_incomplete') pending.set(key, error.pending);
      else pending.delete(key);
    } else if (deleteFailure(error).kind !== 'failed') {
      pending.delete(key);
    }
    throw error;
  }
};

/**
 * What deleting `car` in `mode` would do, read-only: the car's state (only
 * `active` can be deleted) and, for hard, the person's earlier eras of it that
 * keep their history (null when that couldn't be checked).
 */
export const previewDelete = async (
  user: V2User,
  car: string,
  mode: CarDeleteMode,
): Promise<CarDeletePreview> => previewCarDelete(await openContext(user), { car, mode });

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
 * - `incomplete`: signed and sent, not confirmed: resumeDelete;
 * - `stale`: refused for good with nothing applied: start again (deleteCar
 *   signs a fresh tombstone, after a fresh preview);
 * - `already`: the car was deleted already, in `mode` when known;
 * - `clock_skew`: the device clock is off: nothing applied;
 * - `not_controlled`: the person's control of the car ended (sold);
 * - `failed`: anything else, before anything was signed or sent.
 */
export type DeleteFailure =
  | { kind: 'incomplete' }
  | { kind: 'stale' }
  | { kind: 'already'; mode?: CarDeleteMode }
  | { kind: 'clock_skew' }
  | { kind: 'not_controlled' }
  | { kind: 'failed' };

export const deleteFailure = (error: unknown): DeleteFailure => {
  if (error instanceof CarDeleteIncompleteError) {
    if (error.code === 'car_delete_incomplete') return { kind: 'incomplete' };
    if (error.code === 'car_delete_clock_skew') return { kind: 'clock_skew' };
    return error.appliedMode
      ? { kind: 'already', mode: error.appliedMode }
      : { kind: 'stale' };
  }
  if (error instanceof DeactivatedError) return { kind: 'already' };
  if (error instanceof UsageError) {
    if (error.code === 'car_deleted') return { kind: 'already' };
    if (error.code === 'car_not_controlled') return { kind: 'not_controlled' };
  }
  return { kind: 'failed' };
};

/**
 * A preview whose car can't be deleted, as the failure deleteCar would meet:
 * deleted already (in the mode its state says), sold, or unknown to the
 * directory (`failed`: the preview can be read again). Null for an active car.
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
      return { kind: 'not_controlled' };
    default:
      return { kind: 'failed' };
  }
};
