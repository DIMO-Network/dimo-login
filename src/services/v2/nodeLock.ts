/**
 * nodeLock.ts
 *
 * One tab at a time for a car: connecting and stopping each make several writes
 * at three services, and two tabs in between each other's could give a car two
 * DIDs, or publish an address after the person stopped. Web Locks hold across
 * this browser's tabs and let go by themselves when a tab closes.
 *
 * Every browser the login supports has them, on https. Where they're missing,
 * connecting is refused, since nothing else keeps two tabs apart for certain.
 * Stopping still runs, queued within the page: it only takes things away, and
 * with no tab able to connect it has nobody to race.
 */

export class CarLockError extends Error {
  /** `busy`: another tab holds the car. `unsupported`: no Web Locks here. */
  readonly reason: 'busy' | 'unsupported';
  constructor(reason: CarLockError['reason']) {
    super(`The car is locked (${reason})`);
    this.name = 'CarLockError';
    this.reason = reason;
  }
}

/** How long to wait for another tab. A tab that has hung keeps its locks. */
export const LOCK_WAIT_MS = 60_000;

const queued = new Map<string, Promise<unknown>>();

const inThisPage = <T>(name: string, run: () => Promise<T>): Promise<T> => {
  const before = queued.get(name) ?? Promise.resolve();
  const mine = before.catch(() => undefined).then(run);
  queued.set(name, mine);
  return mine;
};

/** The lock wasn't free at once. */
const HELD = Symbol('held');

/**
 * Runs `run` while no other tab runs anything under `name`. `onHeld` is told when
 * another tab has it and this one waits.
 */
export const withCarLock = async <T>(
  name: string,
  run: () => Promise<T>,
  {
    withoutLocks = 'refuse',
    onHeld,
  }: { withoutLocks?: 'refuse' | 'page'; onHeld?: () => void } = {},
): Promise<T> => {
  const locks = (navigator as Partial<Navigator>).locks;
  if (!locks) {
    if (withoutLocks === 'page') return inThisPage(name, run);
    throw new CarLockError('unsupported');
  }
  if (onHeld) {
    const first = await locks.request(
      name,
      { ifAvailable: true },
      (lock): Promise<T | typeof HELD> => (lock ? run() : Promise.resolve(HELD)),
    );
    if (first !== HELD) return first;
    onHeld();
  }
  const waiting = new AbortController();
  const timer = setTimeout(() => waiting.abort(), LOCK_WAIT_MS);
  let running = false;
  try {
    return (await locks.request(name, { signal: waiting.signal }, () => {
      running = true;
      clearTimeout(timer);
      return run();
    })) as T;
  } catch (error) {
    if (!running && waiting.signal.aborted) throw new CarLockError('busy');
    throw error;
  } finally {
    clearTimeout(timer);
  }
};
