/**
 * signMessageGuard.ts
 *
 * SIGN_MESSAGE signs an app's text with the same signature (EIP-191 through
 * the smart account, ERC-1271) that DIMO's own logins and agreements use. An
 * app could hand the person a sign-in challenge made for another app, such as
 * dex's web3 login for the developer console, and turn the signature into that
 * app's session for the person. Or it could hand over an SACD agreement, which
 * the login signs only on its own share screen.
 *
 * Those texts are refused. A dex challenge is EIP-4361 (Sign-In with Ethereum)
 * text, and dex checks the signature over the exact challenge, so its fixed
 * phrase is always there. An SACD document is JSON with type "dimo.sacd".
 */

// EIP-4361's fixed preamble, present in every Sign-In with Ethereum message.
const SIWE_PHRASE = 'wants you to sign in with your ethereum account';
// The SACD document type (generatePermissionsSACDTemplate).
const SACD_TYPE = 'dimo.sacd';

/** Why a message can't be signed for an app, or null when it can be. */
export const reservedMessageKind = (message: string): 'sign_in' | 'agreement' | null => {
  const text = message.toLowerCase().replace(/\s+/g, ' ');
  if (text.includes(SIWE_PHRASE)) return 'sign_in';
  if (text.includes(SACD_TYPE)) return 'agreement';
  return null;
};
