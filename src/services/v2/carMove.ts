/**
 * carMove.ts
 *
 * Moving a car to another account of the person's (v2, design L1), by the
 * SDK's moveCar: the person signs in to the other account inside the flow
 * (otherAccount.ts, a second session kept in memory), and the car's current
 * era passes to it with no new era and no data moved, so the whole history
 * stays readable from there; the person's shares of the car are made again
 * from the other account and then revoked here, and apps exchange again once.
 * A move to the signed-in account itself is refused here, before any call, as
 * the SDK refuses it (self_move): the directory can't tell two accounts of one
 * person from two people, so both accounts' consent is the check. moveCar is
 * resumable: after any failure, calling it again finishes what it started and
 * never repeats a share. Once the move landed, a failure is
 * CarMoveIncompleteError (`incomplete`): the car is the other account's, and
 * calling moveCar again with both sessions carries the rest of the shares
 * over. A share the SDK can never carry over is revoked and listed in
 * `dropped`: those apps lost access. Loaded with the move screen only.
 */
import {
  type CarMove,
  CarMoveIncompleteError,
  type DroppedShare,
  moveCar as sdkMoveCar,
  openRepository,
  PolicyError,
  UsageError,
} from '@dimo-network/transactions/accounts';

import { SEND_MARGIN_MS } from '../sessionStamper';
import { signInStepsWithSigner } from '../walletLoader';
import type { V2User } from './accountsV2';
import {
  changeFailure,
  type ChangeFailure,
  clockMayBeOff,
  measuringClock,
} from './carChange';
import { carsContextFor, openContext } from './cars';
import type { V2Code } from './codeSignIn';
import {
  type OtherAccountSession,
  requestOtherAccountCode,
  signInOtherAccount,
} from './otherAccount';

export type { CarMove, DroppedShare, OtherAccountSession };
export { CarMoveIncompleteError };
export { requestOtherAccountCode };

/** The other account's session ends too soon for a move: sign in to it again. */
export class OtherAccountSignedOutError extends Error {
  constructor() {
    super('The other account’s session ends too soon');
    this.name = 'OtherAccountSignedOutError';
  }
}

/** Signs in to the other account with the code sent to `email` (signInOtherAccount). */
export const signInToOtherAccount = async (
  email: string,
  code: V2Code,
): Promise<OtherAccountSession> =>
  signInOtherAccount(email, code, await signInStepsWithSigner());

/** Whether `other` is the signed-in account itself, by the person DID. */
export const isSignedInAccount = async (
  user: V2User,
  other: OtherAccountSession,
): Promise<boolean> => (await openContext(user)).person === other.person;

/**
 * Moves `car` from the signed-in account to `other`: opens the other
 * account's repository (once; a no-op after), then moveCar. Throws
 * OtherAccountSignedOutError when the other account's session has less than
 * SEND_MARGIN_MS left, UsageError `self_move` for the signed-in account
 * itself (both before any call), or what moveCar throws.
 */
export const moveCar = async (
  user: V2User,
  other: OtherAccountSession,
  car: string,
): Promise<CarMove> => {
  if (other.expiresAt - Date.now() < SEND_MARGIN_MS) {
    throw new OtherAccountSignedOutError();
  }
  const from = await openContext(user);
  if (from.person === other.person) {
    throw new UsageError('self_move', 'The other account is the signed-in one');
  }
  const to = await carsContextFor(other);
  return measuringClock(
    async () => {
      await openRepository(to);
      return sdkMoveCar(from, to, car);
    },
    (error) => clockMayBeOff(error, moveFailure(error)),
  );
};

/**
 * Why a move didn't finish, for the screen (ChangeFailure, and):
 * - `self`: the other account is the signed-in one;
 * - `signed_out`: the other account's session ended: sign in to it again;
 * - `incomplete`: the move landed, but not every share was carried over yet
 *   (CarMoveIncompleteError): moving again with both sessions finishes it;
 * - `account_unavailable`: the other account's DID can't take the org host
 *   or its keys (PolicyError `service_conflict` or `rotation_locked`, from
 *   openRepository): no retry helps.
 * A custody acceptance the old account couldn't verify is `refused`: nothing
 * was signed. `failed` may have stopped partway: moving again finishes it.
 */
export type MoveFailure =
  | { kind: 'self' }
  | { kind: 'signed_out' }
  | { kind: 'incomplete' }
  | { kind: 'account_unavailable' }
  | ChangeFailure;

export const moveFailure = (error: unknown): MoveFailure => {
  if (error instanceof CarMoveIncompleteError) return { kind: 'incomplete' };
  if (error instanceof OtherAccountSignedOutError) return { kind: 'signed_out' };
  if (error instanceof UsageError && error.code === 'self_move') return { kind: 'self' };
  if (error instanceof PolicyError && error.code === 'custody_acceptance_invalid') {
    return { kind: 'refused' };
  }
  if (
    error instanceof PolicyError &&
    (error.code === 'service_conflict' || error.code === 'rotation_locked')
  ) {
    return { kind: 'account_unavailable' };
  }
  return changeFailure(error);
};
