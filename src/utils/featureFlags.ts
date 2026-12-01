/**
 * Features that ship dark. Each is on only when its variable is set to exactly
 * `true` at build time (see README). Every flag is read as the literal
 * `process.env.REACT_APP_*` the build inlines, on each call, so tests can set it.
 */
import type { UiStates } from '../enums/state';

/** The connected-apps page (`entryState=CONNECTED_APPS`). */
export const connectedAppsEnabled = () => process.env.REACT_APP_CONNECTED_APPS === 'true';

/** The offer to add a passkey after an email-code sign-in (PASSKEY_OFFER). */
export const passkeyOfferEnabled = () => process.env.REACT_APP_PASSKEY_OFFER === 'true';

/**
 * "Text me a code instead" on the code screen: a sign-in code by text message
 * to the phone on the account (v1 OTP_TYPE_SMS, or accounts v2's sms channel).
 */
export const smsSignInEnabled = () => process.env.REACT_APP_SMS_SIGN_IN === 'true';

/** "Sign in with a passkey" on the email form, without typing an email. */
export const passkeyFirstEnabled = () => process.env.REACT_APP_PASSKEY_FIRST === 'true';

/** Telling the accounts API about a first sign-in on this browser (signInNotice). */
export const signInNoticeEnabled = () => process.env.REACT_APP_SIGN_IN_NOTICE === 'true';

/**
 * Sending the Google/Apple token as proof of the email when that sign-up
 * creates the account (POST /account). Off, the request is the one the login
 * has always sent. The accounts API allows the Authorization header only from
 * its proof-of-email release on, so a login built with this on before that
 * release is live can't create accounts from Google or Apple at all.
 */
export const signUpProofEnabled = () => process.env.REACT_APP_SIGN_UP_PROOF === 'true';

/**
 * Sending transactions through the accounts v2 API (ACCOUNTS_V2_SENDS). On, a
 * passkey sign-in opens its Turnkey session as an API-key session (one
 * passkey prompt, as today), so one session stamper serves both the wallet
 * signer and the v2 sends. Off, the wallet signer opens its own passkey session.
 */
export const accountsV2SendsEnabled = () =>
  process.env.REACT_APP_ACCOUNTS_V2_SENDS === 'true';

/** The only environments cars and sharing may run in: anything else, unset included, is off. */
const V2_CARS_ENVIRONMENTS = ['dev', 'development', 'local'];

/**
 * Cars and sharing on the org host (accounts v2, phase 1): the person's own
 * repository, cars as did:dimo DIDs, and share requests from an app DID. Dev
 * only, failing closed: it needs v2 sessions, REACT_APP_ORG_HOST_URL and a
 * REACT_APP_ENVIRONMENT in V2_CARS_ENVIRONMENTS, since an app DID's redirect
 * URIs aren't checked until phase 3.
 */
export const v2CarsEnabled = () =>
  process.env.REACT_APP_V2_CARS === 'true' &&
  accountsV2SendsEnabled() &&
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
  v2CarsEnabled() && !!clientId?.startsWith('did:') && entryState === SHARE_ENTRY_STATE;
