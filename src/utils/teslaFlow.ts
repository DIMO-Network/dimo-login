/**
 * teslaFlow.ts
 *
 * Connecting a Tesla leaves this page twice, for Tesla's sign-in and for the
 * plan's checkout, and can take minutes in between. This keeps what's needed to
 * go on from the same step afterwards, or after a reload. The answers themselves are
 * read in teslaReturn.ts.
 */
import type { TeslaCar } from '../services/teslaOracleService';
import { hasTeslaReturn, takeTeslaReturn } from './teslaReturn';

/** Whose progress it is: the account, and the app it's for. */
export interface TeslaFlowOwner {
  owner?: string | null;
  clientId?: string | null;
}

export interface TeslaProgress {
  /** The car looked up on Add a vehicle, to pick in the list. */
  wanted?: { vin?: string; definitionId?: string };
  /** The car chosen. `tokenId`: it's on DIMO already, disconnected. */
  car?: TeslaCar & { tokenId?: number };
  /** The car's vehicle token ID once it's connected. */
  tokenId?: number;
  /** Goes on without what the car still needs; its data starts later. */
  later?: boolean;
  /** The checkout was completed. The plan can take a moment to show. */
  paid?: boolean;
}

const PROGRESS_KEY = 'dimo_login_tesla';
const MAX_AGE_MS = 60 * 60 * 1000;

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
    return saved && saved.for === ownerKey(who) && Date.now() - saved.at < MAX_AGE_MS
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

/** Whether the vehicle list should go on to the Tesla step it was left at. */
export const shouldResumeTesla = (who: TeslaFlowOwner): boolean =>
  resumable &&
  ownerKey(who) !== null &&
  (hasTeslaReturn() || readTeslaProgress(who) !== null);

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

export const getConnectedCar = (): ConnectedCar | null => connectedCar;

/** Back to how a page load starts (tests). */
export const resetTeslaFlow = (): void => {
  takeTeslaReturn();
  resumable = true;
  connectedCar = null;
  clearTeslaProgress();
};
