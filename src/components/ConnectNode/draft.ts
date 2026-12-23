import type { ConnectedVehicle } from '../../services/v2/nodeRelay';

/**
 * Where a person is on /connect-node, kept while they sign in again: that
 * unmounts the page, and they shouldn't have to find their car once more. In
 * this page's memory only, and for the same person only. It chooses and shows
 * again; it never confirms, so nothing is signed or sent before another click.
 */
type Draft = {
  /** The person's sub-organization. */
  person: string;
  /** The vehicle chosen for the connect link's node. */
  chosen?: number;
  /** The half-made connection being finished. */
  finishing?: ConnectedVehicle;
  /** They were sent to sign in from here. */
  interrupted?: boolean;
};

let draft: Draft | null = null;

export const readDraft = (person: string): Omit<Draft, 'person'> =>
  draft?.person === person ? draft : {};

export const updateDraft = (person: string, change: Omit<Draft, 'person'>): void => {
  draft = { ...readDraft(person), ...change, person };
};

export const clearDraft = (): void => {
  draft = null;
};
