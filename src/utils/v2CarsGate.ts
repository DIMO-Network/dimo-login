/**
 * Where cars and sharing on the org host (accounts v2, phase 1) and requests
 * from app DIDs may run. Not a feature flag: a config gate (R5). It used to
 * need a development environment as well (dev, development or local), only
 * because an app DID's redirect URIs weren't checked. They are now: the
 * request's redirectUri must be exactly one the app published in its own DID
 * document (DevCredentialsContext, services/v2/appProfile.ts), as a v1 app's
 * must be one its license names. So the environment list is gone, and the
 * config alone decides. Prod sets none of REACT_APP_ORG_HOST_URL,
 * REACT_APP_DAUTH_URL or REACT_APP_DID_DIRECTORY_URL, so nothing here runs
 * there. Read as the literal `process.env.REACT_APP_*` the build inlines, on
 * each call, so tests can set it.
 */
import type { UiStates } from '../enums/state';

const set = (value: string | undefined) => !!value?.trim();

/**
 * Whether cars and sharing on the org host may run here: the person's own
 * repository and cars as did:dimo DIDs. Failing closed: it needs
 * REACT_APP_ORG_HOST_URL.
 */
export const v2CarsAllowed = () => set(process.env.REACT_APP_ORG_HOST_URL);

/**
 * Whether an app DID may ask for anything here (a share, a sign-in): the org
 * host, plus the directory its profile is read from and the dauth it signs in
 * at. Failing closed: it needs REACT_APP_ORG_HOST_URL, REACT_APP_DAUTH_URL and
 * REACT_APP_DID_DIRECTORY_URL.
 */
export const appDidsAllowed = () =>
  v2CarsAllowed() &&
  set(process.env.REACT_APP_DAUTH_URL) &&
  set(process.env.REACT_APP_DID_DIRECTORY_URL);

/**
 * Whether a person may send a car's data to a node here (/connect-node): cars,
 * the dauth and directory they need, and DIMO's relay, REACT_APP_NODE_RELAY_URL.
 * A setting of its own, so turning cars on doesn't turn this on. Failing
 * closed: without all four the page says it isn't available yet, and nothing
 * signs in or is sent.
 */
export const connectNodeAllowed = () =>
  appDidsAllowed() && set(process.env.REACT_APP_NODE_RELAY_URL);

// UiStates.VEHICLE_MANAGER and EMAIL_INPUT, checked against the enum as a type:
// importing the enum's value here would cost the first screen about 0.1 KiB gzipped.
const SHARE_ENTRY_STATE: `${UiStates.VEHICLE_MANAGER}` = 'VEHICLE_MANAGER';
const LOGIN_ENTRY_STATE: `${UiStates.EMAIL_INPUT}` = 'EMAIL_INPUT';

const appDid = (clientId?: string | null) =>
  appDidsAllowed() && !!clientId?.startsWith('did:');

/**
 * A share request from an app DID (design 4.6): the cars it may read, and,
 * when it sends its key's thumbprint (jkt), a sign-in code with the answer.
 * The DID never goes to dex.
 */
export const v2ShareRequest = (clientId?: string | null, entryState?: string) =>
  appDid(clientId) && entryState === SHARE_ENTRY_STATE;

/**
 * A plain login from an app DID (LIWD, spec §2): the app gets a sign-in code
 * bound to its key (jkt, required), which it redeems at dauth, never a dex
 * token. With v2ShareRequest, the only things a DID clientId may ask for.
 */
export const appDidSignIn = (clientId?: string | null, entryState?: string) =>
  appDid(clientId) && entryState === LOGIN_ENTRY_STATE;

/**
 * Why an app DID's request was refused, for the error screen: no profile in
 * its DID document, a profile that breaks did-directory's rules, a redirectUri
 * it didn't publish, or a missing or malformed jkt.
 */
export type AppDidRefusal =
  'no_profile' | 'invalid_profile' | 'redirect_unlisted' | 'jkt_invalid';
