/**
 * teslaFlow.ts
 *
 * Connecting a Tesla leaves this page twice, for Tesla's sign-in and for the
 * plan's checkout, and can take minutes in between. This keeps what's needed to
 * go on from the same step afterwards, or after a reload. The answers themselves are
 * read in teslaReturn.ts.
 */
import type { TeslaCar } from '../services/teslaOracleService';
import { takeTeslaReturn } from './teslaReturn';

/** Whose progress it is: the account, and the app it's for. */
export interface TeslaFlowOwner {
  owner?: string | null;
  clientId?: string | null;
}

export interface TeslaProgress {
  /** The car looked up on Add a vehicle, to pick in the list. */
  wanted?: { vin?: string; definitionId?: string };
  /** The car chosen. */
  car?: TeslaCar;
  /** The car's vehicle token ID once it's connected. */
  tokenId?: number;
  /** Goes on without what the car still needs; its data starts later. */
  later?: boolean;
  /** The checkout was completed. The plan can take a moment to show. */
  paid?: boolean;
}

const PROGRESS_KEY = 'dimo_login_tesla';
const HOUR_MS = 60 * 60 * 1000;
/** Once the car is connected, as long as a checkout page can be open and still be paid. */
const maxAge = ({ tokenId }: TeslaProgress) => (tokenId ? 24 * HOUR_MS : HOUR_MS);

const ownerKey = ({ owner, clientId }: TeslaFlowOwner) =>
  owner && clientId ? `${owner}:${clientId}`.toLowerCase() : null;

/** This tab's progress, if it's this account's, for this app, and recent. */
export const readTeslaProgress = (who: TeslaFlowOwner): TeslaProgress | null => {
  try {
    const saved = JSON.parse(sessionStorage.getItem(PROGRESS_KEY) ?? 'null') as {
      for: string;
      at: number;
      progress: TeslaProgress;
    } | null;
    return saved &&
      saved.for === ownerKey(who) &&
      Date.now() - saved.at < maxAge(saved.progress)
      ? saved.progress
      : null;
  } catch {
    return null;
  }
};

export const saveTeslaProgress = (who: TeslaFlowOwner, progress: TeslaProgress): void => {
  const key = ownerKey(who);
  if (!key) return;
  try {
    sessionStorage.setItem(
      PROGRESS_KEY,
      JSON.stringify({ for: key, at: Date.now(), progress }),
    );
  } catch {
    // Without it a reload starts over, and the oracle still knows the car.
  }
};

export const clearTeslaProgress = (): void => {
  try {
    sessionStorage.removeItem(PROGRESS_KEY);
  } catch {
    // Nothing was stored either.
  }
};

// Once per page: Back from the Tesla step has to stay on the vehicle list.
let resumable = true;

/**
 * Whether the vehicle list should go on to the Tesla step it was left at. An
 * answer from Tesla alone isn't enough: leaving always saves progress, so without
 * any the answer belongs to another account.
 */
export const shouldResumeTesla = (who: TeslaFlowOwner): boolean =>
  resumable && readTeslaProgress(who) !== null;

/** The Tesla step is on screen. */
export const markTeslaResumed = (): void => {
  resumable = false;
};

/** Signing in again comes next: go on with the Tesla step after it. */
export const resumeTeslaAfterSignIn = (): void => {
  resumable = true;
};

/** The car just connected, for the vehicle list to tick and name. */
export interface ConnectedCar {
  /** Whose car it is: the next person on this page isn't told about it. */
  owner: string;
  tokenId: number;
  make: string;
  model: string;
  year: number;
  /** Its data was started. Otherwise it waits for something, such as a plan. */
  data: boolean;
}

let connectedCar: ConnectedCar | null = null;

export const setConnectedCar = (car: ConnectedCar): void => {
  connectedCar = car;
};

export const getConnectedCar = (owner?: string | null): ConnectedCar | null =>
  owner && connectedCar?.owner.toLowerCase() === owner.toLowerCase()
    ? connectedCar
    : null;

/** Once it's shared there's nothing left to say about it. */
export const clearConnectedCar = (): void => {
  connectedCar = null;
};

/** Back to how a page load starts (tests). */
export const resetTeslaFlow = (): void => {
  takeTeslaReturn();
  resumable = true;
  connectedCar = null;
  clearTeslaProgress();
};
