/**
 * Where cars and sharing on the org host (accounts v2, phase 1) may run. Not a
 * feature flag: a security gate. An app DID's redirect URIs aren't checked
 * until phase 3, so a DID share request is taken only in a development
 * environment. Read as the literal `process.env.REACT_APP_*` the build
 * inlines, on each call, so tests can set it.
 */
import type { UiStates } from '../enums/state';

/** The only environments cars and sharing may run in: anything else, unset included, is off. */
const V2_CARS_ENVIRONMENTS = ['dev', 'development', 'local'];

/**
 * Whether cars and sharing on the org host may run here: the person's own
 * repository, cars as did:dimo DIDs, and share requests from an app DID.
 * Failing closed: it needs a REACT_APP_ENVIRONMENT in V2_CARS_ENVIRONMENTS and
 * REACT_APP_ORG_HOST_URL.
 */
export const v2CarsAllowed = () =>
  V2_CARS_ENVIRONMENTS.includes(process.env.REACT_APP_ENVIRONMENT ?? '') &&
  !!process.env.REACT_APP_ORG_HOST_URL?.trim();

// UiStates.VEHICLE_MANAGER, checked against the enum as a type: importing the
// enum's value here would cost the first screen about 0.1 KiB gzipped.
const SHARE_ENTRY_STATE: `${UiStates.VEHICLE_MANAGER}` = 'VEHICLE_MANAGER';

/**
 * A share request from an app DID (design 4.6), the one thing a DID clientId
 * may ask for: its redirect URI is unverified until phase 3, so it gets the
 * share result alone, never a login, and the DID never goes to dex.
 */
export const v2ShareRequest = (clientId?: string | null, entryState?: string) =>
  v2CarsAllowed() && !!clientId?.startsWith('did:') && entryState === SHARE_ENTRY_STATE;
