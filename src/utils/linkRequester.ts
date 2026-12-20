/**
 * linkRequester.ts
 *
 * A link (query string or configCID) can carry a transaction to send, or a
 * message to sign, in an app's name. Its clientId and redirectUri are public
 * (on chain), so anyone can write one for any app, and the login would show
 * that app's name over a call the app never asked for. The answer only goes
 * to the app, but a transaction's effect is on chain, so the linker doesn't
 * need it.
 *
 * For those two flows the page that sent the person here must be the app's
 * own: the SDK's redirect mode navigates from the app's site, so the referrer
 * is the redirect URI's origin. Popup and embedded apps send the request by
 * postMessage and are checked by their window instead (DevCredentialsContext).
 */
import { originOf } from './urlHelpers';

/** Keys that make a link ask for a transaction or a signature. */
const ACTION_KEYS = ['transactionData', 'messageData'] as const;

/** Whether a link's params ask for a transaction or a signature. */
export const linkCarriesAction = (params: Record<string, unknown> | null | undefined) =>
  Boolean(params) &&
  ACTION_KEYS.some((key) => {
    const value = params![key];
    return value !== undefined && value !== null && value !== '';
  });

/**
 * The origin of the page that sent the person here, or 'unknown' with none
 * (a link opened from an email, a chat, a custom-scheme app or a page with
 * Referrer-Policy: no-referrer).
 */
export const linkRequesterOrigin = (): string => originOf(document.referrer) ?? 'unknown';
