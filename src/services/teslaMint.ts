/**
 * teslaMint.ts
 *
 * Creates (or reconnects) a car on DIMO through tesla-oracle, and picks up one
 * that was left half done: verify says when only the last step is missing.
 *
 * Each run signs and sends at most one mint. An answer that gets lost is never
 * followed by a second send: the mint may have gone through, so the run asks
 * the oracle what happened instead.
 */
import { assertMintPayload, type MintPayload } from '../utils/teslaMintPayload';
import {
  finalizeCar,
  getCarStatuses,
  getMintPayload,
  getMintStatus,
  submitMint,
  TeslaOracleError,
  teslaReason,
  verifyCar,
} from './teslaOracleService';

/** A mint takes seconds as a rule, and minutes when the chain is busy. */
const POLL_MS = 5_000;
const MAX_POLLS = 72;
const FINALIZE_TRIES = 3;

export type MintPhase = 'preparing' | 'signing' | 'creating' | 'finishing';

/** The chain refused the mint. Trying again is safe. */
export class MintFailedError extends Error {
  name = 'MintFailedError';
}

/** Not done after six minutes. It may still finish: trying again picks it up. */
export class MintSlowError extends Error {
  name = 'MintSlowError';
}

const wait = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    signal.throwIfAborted();
    const stop = () => {
      clearTimeout(timer);
      reject(signal.reason as Error);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', stop);
      resolve();
    }, ms);
    signal.addEventListener('abort', stop, { once: true });
  });

/** Errors a later poll may not see: no answer, or a gateway's. */
const isPassing = (error: unknown) =>
  ['network', 'tesla_unavailable', 'unknown'].includes(teslaReason(error) ?? '');

const connectedTokenId = async (vin: string, jwt: string) => {
  const statuses = await getCarStatuses([vin], jwt).catch(() => null);
  const car = statuses?.[vin];
  return car?.status === 'connected' ? car.tokenId : undefined;
};

const waitForMint = async (vin: string, jwt: string, signal: AbortSignal) => {
  let failures = 0;
  for (let poll = 0; poll < MAX_POLLS; poll++) {
    await wait(POLL_MS, signal);
    try {
      const status = await getMintStatus(vin, jwt);
      if (status === 'success') return;
      // Until the new mint starts, a car whose last one failed still says so.
      failures = status === 'failure' ? failures + 1 : 0;
      if (failures === 2) throw new MintFailedError('The mint failed');
    } catch (error) {
      if (!isPassing(error)) throw error;
    }
  }
  throw new MintSlowError('The mint is taking long');
};

const finalize = async (vin: string, jwt: string, signal: AbortSignal) => {
  for (let attempt = 1; ; attempt++) {
    try {
      return await finalizeCar(vin, jwt);
    } catch (error) {
      signal.throwIfAborted();
      // Finalizing uses up the Tesla sign-in, so once it has worked, a retry
      // after a lost answer is refused. The car's status tells.
      const tokenId = await connectedTokenId(vin, jwt);
      if (tokenId) return tokenId;
      const again = isPassing(error) || teslaReason(error) === 'owner_not_confirmed';
      if (!again || attempt === FINALIZE_TRIES) throw error;
      await wait(POLL_MS, signal);
    }
  }
};

/** Resolves with the car's vehicle token ID. */
export const createCar = async ({
  vin,
  vehicleTokenId,
  owner,
  jwt,
  sign,
  signal,
  onPhase,
}: {
  vin: string;
  /** Reconnects this car of theirs instead of making a new one. */
  vehicleTokenId?: number;
  owner: string;
  jwt: string;
  sign: (payload: MintPayload) => Promise<string>;
  signal: AbortSignal;
  onPhase: (phase: MintPhase) => void;
}): Promise<number> => {
  onPhase('preparing');
  let next: 'mint' | 'finalize';
  try {
    next = await verifyCar(vin, vehicleTokenId, jwt);
  } catch (error) {
    if (teslaReason(error) !== 'vin_not_onboardable') throw error;
    // Also what a car says once it's connected, from another tab perhaps.
    const tokenId = await connectedTokenId(vin, jwt);
    if (!tokenId) throw error;
    return tokenId;
  }
  signal.throwIfAborted();

  if (next === 'mint') {
    const payload = await getMintPayload(vin, jwt);
    assertMintPayload(payload, { owner, vehicleTokenId });
    signal.throwIfAborted();
    onPhase('signing');
    const signature = await sign(payload);
    signal.throwIfAborted();
    onPhase('creating');
    try {
      await submitMint(vin, payload, signature, jwt);
    } catch (error) {
      // No answer, or a gateway's: it may have been sent.
      const lost =
        error instanceof TeslaOracleError &&
        (error.reason === 'network' || error.reason === 'tesla_unavailable');
      if (!lost) throw error;
    }
    await waitForMint(vin, jwt, signal);
  }

  onPhase('finishing');
  return finalize(vin, jwt, signal);
};
