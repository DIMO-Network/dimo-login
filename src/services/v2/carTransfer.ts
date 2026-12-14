/**
 * carTransfer.ts
 *
 * Selling a car, or transferring it to someone else (v2, design L1 and L2),
 * by the SDK's three steps on two devices with two short codes: the seller's
 * transfer code (startTransfer), the buyer's acceptance code (acceptTransfer,
 * which writes the buyer's opening, so the car lists `incoming` until the
 * sale lands), then the seller's sale (sellCar) with the seller's one choice,
 * whether the new owner may delete the seller's data from before the sale
 * (`erasable`; no keeps it). The sale gives the buyer a summary of the
 * seller's eras (`summary:read`), never their raw data. The buyer polls
 * claimCar until the car is theirs. A code is read without whitespace (base64url
 * has none), so one pasted with a line break in it still reads. sellCar
 * is resumable: called again after an unknown outcome, it finishes the sale
 * and reuses its summary grant. Loaded with the sale and receive screens only.
 */
import {
  acceptTransfer,
  type CarEntry,
  type CarSale,
  claimCar as sdkClaimCar,
  decodeTransferAcceptance,
  decodeTransferStart,
  encodeTransferAcceptance,
  encodeTransferStart,
  PolicyError,
  sellCar as sdkSellCar,
  startTransfer,
  SummaryGrantNotRevokedError,
  type TransferAcceptance,
  type TransferStart,
  UsageError,
} from '@dimo-network/transactions/accounts';

import type { V2User } from './accountsV2';
import {
  changeFailure,
  type ChangeFailure,
  clockMayBeOff,
  measuringClock,
} from './carChange';
import { openContext } from './cars';

export type { CarSale, TransferAcceptance, TransferStart };

/** A code as pasted, without the spaces and line breaks a message or a copy may add. */
const pastedCode = (code: string) => code.replace(/\s+/g, '');

/** The seller's first step: checks control and gives the transfer code for the buyer. */
export const startSale = async (user: V2User, car: string): Promise<string> =>
  encodeTransferStart(await startTransfer(await openContext(user), car));

/**
 * The buyer's acceptance code, read for `car` without a call: UsageError
 * `transfer_code_invalid` when it isn't one, `transfer_car_mismatch` when
 * it's for another car (sellCar refuses that too).
 */
export const readAcceptance = (car: string, code: string): TransferAcceptance => {
  const acceptance = decodeTransferAcceptance(pastedCode(code));
  if (acceptance.car !== car) {
    throw new UsageError('transfer_car_mismatch', 'The acceptance is for another car');
  }
  return acceptance;
};

/**
 * Sells `car` to the acceptance's buyer, with the seller's choice. The sale
 * it returns records the choice that landed (`priorEra`), which can be an
 * earlier attempt's, and `summaryGrant` null when the buyer's summary access
 * is gone since. Throws as sellCar.
 */
export const sellCar = async (
  user: V2User,
  car: string,
  acceptance: TransferAcceptance,
  erasable: boolean,
): Promise<CarSale> => {
  const ctx = await openContext(user);
  return measuringClock(
    () => sdkSellCar(ctx, car, acceptance, { erasable }),
    (error) => {
      const failure = transferFailure(error);
      return failure.kind === 'grant_kept' || clockMayBeOff(error, failure);
    },
  );
};

// The choice an attempt was sent with whose outcome is unknown, by car and the
// buyer's opening (its commitment: what sellCar finds a landed sale by), for
// as long as the page lives: a screen opened again (or remounted) with the
// same acceptance code keeps that choice.
const unknownSales = new Map<string, boolean>();
const saleKey = (car: string, acceptance: TransferAcceptance) =>
  `${car} ${acceptance.commitment}`;

/** The choice an unknown-outcome sale of `car` to this acceptance was sent with, if any. */
export const unknownSaleChoice = (
  car: string,
  acceptance: TransferAcceptance,
): boolean | undefined => unknownSales.get(saleKey(car, acceptance));

/** Keeps the choice of a sale whose outcome is unknown, until forgetUnknownSale. */
export const rememberUnknownSale = (
  car: string,
  acceptance: TransferAcceptance,
  erasable: boolean,
): void => {
  unknownSales.set(saleKey(car, acceptance), erasable);
};

/**
 * Whether an unknown-outcome sale of `car` is kept, for any acceptance: the
 * sale screen then skips its new transfer code, whose sweep (startTransfer)
 * would revoke the summary grant of a sale that landed but reads late.
 */
export const hasUnknownSale = (car: string): boolean =>
  [...unknownSales.keys()].some((key) => key.startsWith(`${car} `));

/** Forgets every kept sale of `car`: the person starts a new sale of it. */
export const forgetUnknownSales = (car: string): void => {
  for (const key of [...unknownSales.keys()]) {
    if (key.startsWith(`${car} `)) unknownSales.delete(key);
  }
};

/** Forgets it: the sale landed, can't happen, or starts again. */
export const forgetUnknownSale = (car: string, acceptance: TransferAcceptance): void => {
  unknownSales.delete(saleKey(car, acceptance));
};

/**
 * The seller's transfer code, read without a call (so before any session
 * check): UsageError `transfer_code_invalid` when it isn't one.
 */
export const readTransferStart = (code: string): TransferStart =>
  decodeTransferStart(pastedCode(code));

/**
 * The buyer's step: accepts the transfer (readTransferStart) and gives the
 * car, the buyer's own person DID (`to`, which the seller's confirmation
 * shows, for the two to compare) and the acceptance code for the seller.
 * Throws what acceptTransfer throws.
 */
export const receiveCar = async (
  user: V2User,
  start: TransferStart,
): Promise<{ car: string; to: string; code: string }> => {
  const acceptance = await acceptTransfer(await openContext(user), start);
  return {
    car: acceptance.car,
    to: acceptance.to,
    code: encodeTransferAcceptance(acceptance),
  };
};

/** The car once the sale landed; UsageError `not_yet` until then. Throws as claimCar. */
export const claimCar = async (user: V2User, car: string): Promise<CarEntry> =>
  sdkClaimCar(await openContext(user), car);

/**
 * Why a sale step didn't happen, for the screens (ChangeFailure, and):
 * - `code_invalid`: a pasted code isn't one;
 * - `wrong_car`: the acceptance code is for another car;
 * - `stale`: the transfer code's era passed: the seller makes a new one;
 * - `self`: the car is the person's already (the buyer's own car, or the
 *   seller's own acceptance);
 * - `not_yet`: the sale hasn't landed (claimCar: poll again);
 * - `acceptance_invalid`: the acceptance doesn't match this sale (another
 *   era, buyer or proof): the buyer makes a new one;
 * - `buyer_unavailable`: the buyer's account is gone (not in the directory,
 *   or deactivated): the buyer makes an acceptance from an active account;
 * - `grant_kept`: the sale was refused and the buyer's summary grant couldn't
 *   be withdrawn: a new transfer code (startTransfer) withdraws it.
 * `refused` (a 4xx other than 409) may have kept the summary grant (the SDK
 * keeps it when its re-read of the log fails). `failed`, a 409 included, may
 * have landed: selling again finishes it.
 */
export type TransferFailure =
  | { kind: 'code_invalid' }
  | { kind: 'wrong_car' }
  | { kind: 'stale' }
  | { kind: 'self' }
  | { kind: 'not_yet' }
  | { kind: 'acceptance_invalid' }
  | { kind: 'buyer_unavailable' }
  | { kind: 'grant_kept' }
  | ChangeFailure;

const USAGE: Partial<Record<UsageError['code'], TransferFailure['kind']>> = {
  transfer_code_invalid: 'code_invalid',
  transfer_car_mismatch: 'wrong_car',
  transfer_stale: 'stale',
  self_transfer: 'self',
  buyer_unavailable: 'buyer_unavailable',
  not_yet: 'not_yet',
};

export const transferFailure = (error: unknown): TransferFailure => {
  if (error instanceof SummaryGrantNotRevokedError) return { kind: 'grant_kept' };
  if (error instanceof UsageError) {
    const kind = USAGE[error.code];
    if (kind) return { kind } as TransferFailure;
  }
  if (error instanceof PolicyError && error.code === 'custody_acceptance_invalid') {
    return { kind: 'acceptance_invalid' };
  }
  return changeFailure(error);
};
