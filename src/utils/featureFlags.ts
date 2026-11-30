/**
 * Features that ship dark. Each is on only when its variable is set to exactly
 * `true` at build time (see README). Every flag is read as the literal
 * `process.env.REACT_APP_*` the build inlines, on each call, so tests can set it.
 */

/** The connected-apps page (`entryState=CONNECTED_APPS`). */
export const connectedAppsEnabled = () => process.env.REACT_APP_CONNECTED_APPS === 'true';

/** The offer to add a passkey after an email-code sign-in (PASSKEY_OFFER). */
export const passkeyOfferEnabled = () => process.env.REACT_APP_PASSKEY_OFFER === 'true';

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

/**
 * Cars and sharing on the org host (accounts v2, phase 1): the person's own
 * repository, cars as did:dimo DIDs, and share requests from an app DID. Dev
 * only: it needs v2 sessions and REACT_APP_ORG_HOST_URL, and stays off in
 * prod, since an app DID's redirect URIs aren't checked until phase 3.
 */
export const v2CarsEnabled = () =>
  process.env.REACT_APP_V2_CARS === 'true' &&
  accountsV2SendsEnabled() &&
  process.env.REACT_APP_ENVIRONMENT !== 'prod' &&
  !!process.env.REACT_APP_ORG_HOST_URL?.trim();
