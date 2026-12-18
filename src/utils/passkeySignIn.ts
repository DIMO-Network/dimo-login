import { isEmbed } from './isEmbed';

/**
 * Passkey sign-in is STAMP_LOGIN against DIMO's Turnkey parent organization,
 * so it needs that organization's ID (REACT_APP_TURNKEY_PARENT_ORG_ID). Without
 * it every sign-in is by code. First-screen safe.
 */
export const passkeySignInConfigured = (): boolean =>
  Boolean(process.env.REACT_APP_TURNKEY_PARENT_ORG_ID);

/** Where the browser can use a passkey and passkey sign-in is set up. */
export const canSignInWithPasskey = (): boolean =>
  Boolean(window.PublicKeyCredential) && passkeySignInConfigured();

/**
 * Where to offer "Sign in with a passkey" (and the email field's autofill):
 * as canSignInWithPasskey, and not embedded, since the embedding page may not
 * allow the passkey prompt.
 */
export const passkeySignInOffered = (): boolean => canSignInWithPasskey() && !isEmbed();
