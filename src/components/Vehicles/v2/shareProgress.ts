import type { SharedCar } from '../../../services/v2/cars';

const PREFIX = 'dimo-login.v2-shared:';

/**
 * The cars a share request has granted so far, kept in this tab's
 * sessionStorage until the request is answered (shared, or cancelled). The
 * code step (useCarSession) unmounts the share screen, and the one it comes
 * back to must neither share those cars again nor answer "cancelled" while
 * their grants are live. Keyed to the person as well as the request, so
 * someone else signing in for the same request in this tab starts from
 * nothing. Only car DIDs and grant URIs, nothing that signs.
 * Where storage can't be used (blocked, full), nothing is kept and the screen
 * works as before.
 */
export const shareProgressKey = (request: {
  /** The person's sub-organization. */
  person: string;
  dimoState?: string;
  clientId: unknown;
  redirectUri: string;
  to: string;
  abilities: readonly string[];
}): string =>
  PREFIX +
  JSON.stringify([
    request.person,
    request.dimoState ?? null,
    String(request.clientId),
    request.redirectUri,
    request.to,
    [...request.abilities].sort(),
  ]);

const isSharedCar = (value: unknown): value is SharedCar => {
  const car = value as Partial<SharedCar> | null;
  return (
    typeof car === 'object' &&
    car !== null &&
    typeof car.car === 'string' &&
    typeof car.uri === 'string' &&
    typeof car.pending === 'boolean'
  );
};

/** What the request granted before, or none. */
export const readSharedCars = (key: string): SharedCar[] => {
  try {
    const stored: unknown = JSON.parse(sessionStorage.getItem(key) ?? '[]');
    return Array.isArray(stored) && stored.every(isSharedCar) ? stored : [];
  } catch {
    return [];
  }
};

export const saveSharedCars = (key: string, shared: SharedCar[]): void => {
  try {
    sessionStorage.setItem(key, JSON.stringify(shared));
  } catch {
    // Kept for this screen only.
  }
};

/** Once the request is answered. */
export const clearSharedCars = (key: string): void => {
  try {
    sessionStorage.removeItem(key);
  } catch {
    // Nothing was kept.
  }
};
