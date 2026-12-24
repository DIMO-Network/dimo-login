/**
 * teslaReturn.ts
 *
 * Reads the answer Tesla's sign-in, or the plan's checkout, sent the person
 * back with. Both come back to /v1 with a `state` naming a flow this tab saved
 * (flowSnapshot.ts); one without it is someone else's link and is never read.
 *
 * Apart from teslaFlow.ts because the first screen's bundle needs only this.
 */
import { AuthProvider } from './authUrls';
import { readTrustedOAuthReturn } from './flowSnapshot';

/** What Tesla's sign-in, or the checkout, sent the person back with. */
export interface TeslaReturn {
  code?: string;
  /** Tesla's sign-in was cancelled or refused. */
  refused?: boolean;
  checkout?: 'success' | 'cancelled';
}

let returned: TeslaReturn | null = null;

/**
 * Takes a trusted return's answer out of the address bar, for takeTeslaReturn.
 * `state` stays, so a reload finds the app's request again; Tesla's code is
 * good once, and must reach neither the history nor the Google/Apple exchange.
 */
export const captureTeslaReturn = (): void => {
  if (readTrustedOAuthReturn()?.state.provider !== AuthProvider.TESLA) return;
  const params = new URLSearchParams(window.location.search);
  const code = params.get('code');
  const checkout = params.get('checkout');
  if (checkout === 'success' || checkout === 'cancelled') returned = { checkout };
  else if (code) returned = { code };
  else if (params.has('error')) returned = { refused: true };
  else return;
  const state = new URLSearchParams({ state: params.get('state')! });
  window.history.replaceState(null, '', `${window.location.pathname}?${state}`);
};

/** Whether an answer is waiting to be taken. */
export const hasTeslaReturn = (): boolean => returned !== null;

/** The answer this page came back with, once. */
export const takeTeslaReturn = (): TeslaReturn | null => {
  const answer = returned;
  returned = null;
  return answer;
};
