/**
 * passkeyPrompt.ts
 *
 * A Turnkey stamper over this site's passkeys, for passkey sign-in (STAMP_LOGIN
 * against DIMO's parent organization). It signs a request with whichever
 * passkey the person picks, exactly as @turnkey/webauthn-stamper's
 * WebauthnStamper does: the challenge is the request body's SHA-256 in hex, as
 * text, and the stamp is the X-Stamp-Webauthn header. Unlike WebauthnStamper
 * it can also offer the passkeys in the email field's autofill list (WebAuthn
 * conditional mediation) for as long as a signal lets it wait.
 *
 * The prompt opens before anything is awaited, so a click can open it: Safari
 * opens one only while the click is being handled. Part of the wallet chunk.
 */
import { sha256, stringToBytes } from 'viem';

import { base64UrlToBytes, bytesToBase64Url } from '../../utils/base64url';

const STAMP_HEADER_NAME = 'X-Stamp-Webauthn';
// As long as the passkey screens wait for their prompt.
const PROMPT_TIMEOUT_MS = 60_000;

export type PasskeyPromptOptions = {
  /** Offer the passkeys in the email field's autofill list instead of a prompt. */
  conditional?: boolean;
  /** Ends the wait (an AbortError). */
  signal?: AbortSignal;
  /** The passkeys (base64url credential IDs) to offer; none offers all of this site's. */
  allowCredentials?: string[];
};

/** WebauthnStamper's challenge for a request body: the hex SHA-256, as UTF-8 bytes. */
export const passkeyChallenge = (payload: string): Uint8Array<ArrayBuffer> =>
  new TextEncoder().encode(sha256(stringToBytes(payload)).slice(2));

export class PasskeyPromptStamper {
  constructor(private readonly options: PasskeyPromptOptions = {}) {}

  /**
   * Rejects with the prompt's DOMException when it is closed or times out
   * (NotAllowedError, AbortError).
   */
  async stamp(payload: string) {
    const { conditional = false, signal, allowCredentials = [] } = this.options;
    const credential = (await navigator.credentials.get({
      ...(conditional && { mediation: 'conditional' as const }),
      ...(signal && { signal }),
      publicKey: {
        rpId: process.env.REACT_APP_RPCID_URL,
        challenge: passkeyChallenge(payload),
        allowCredentials: allowCredentials.map((id) => ({
          id: base64UrlToBytes(id),
          type: 'public-key' as const,
        })),
        userVerification: 'preferred',
        ...(!conditional && { timeout: PROMPT_TIMEOUT_MS }),
      },
    })) as PublicKeyCredential | null;
    if (!credential) throw new DOMException('No passkey was used', 'NotAllowedError');
    const response = credential.response as AuthenticatorAssertionResponse;
    return {
      stampHeaderName: STAMP_HEADER_NAME,
      stampHeaderValue: JSON.stringify({
        authenticatorData: bytesToBase64Url(response.authenticatorData),
        clientDataJson: bytesToBase64Url(response.clientDataJSON),
        credentialId: credential.id,
        signature: bytesToBase64Url(response.signature),
      }),
    };
  }
}

/**
 * Whether this browser can offer passkeys in a field's autofill list
 * (WebAuthn conditional mediation). Never throws.
 */
export const conditionalMediationAvailable = async (): Promise<boolean> => {
  try {
    return (
      (await window.PublicKeyCredential?.isConditionalMediationAvailable?.()) === true
    );
  } catch {
    return false;
  }
};
