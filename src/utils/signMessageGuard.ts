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
 * phrase is always there; CAIP-122 variants ("… with your <chain> account",
 * "… sign in as") share the start. An SACD document is JSON with type
 * "dimo.sacd", which is also looked for in the parsed JSON, where \u escapes
 * no longer hide it.
 */

// The start of EIP-4361's preamble and its CAIP-122 variants.
const SIGN_IN_PHRASE = 'wants you to sign in';
// The SACD document type (generatePermissionsSACDTemplate).
const SACD_TYPE = 'dimo.sacd';

const normalize = (text: string) => text.toLowerCase().replace(/\s+/g, ' ');

// Whether any key or string value in parsed JSON names the SACD type.
const namesSacd = (value: unknown, depth = 0): boolean => {
  if (depth > 32) return true;
  if (typeof value === 'string') return normalize(value).includes(SACD_TYPE);
  if (Array.isArray(value)) return value.some((item) => namesSacd(item, depth + 1));
  if (value && typeof value === 'object') {
    return Object.entries(value).some(
      ([key, item]) => namesSacd(key, depth + 1) || namesSacd(item, depth + 1),
    );
  }
  return false;
};

const parsedJson = (message: string): unknown => {
  const trimmed = message.trim();
  if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) return undefined;
  try {
    return JSON.parse(trimmed);
  } catch {
    return undefined;
  }
};

/** Why a message can't be signed for an app, or null when it can be. */
export const reservedMessageKind = (message: string): 'sign_in' | 'agreement' | null => {
  const text = normalize(message);
  if (text.includes(SIGN_IN_PHRASE)) return 'sign_in';
  if (text.includes(SACD_TYPE) || namesSacd(parsedJson(message))) return 'agreement';
  return null;
};
