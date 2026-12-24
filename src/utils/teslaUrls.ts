/** The two addresses connecting a Tesla leaves for, and the one it comes back to. */
import { AuthProvider } from './authUrls';
import { getAppUrl } from './urlHelpers';

const isTeslas = ({ protocol, hostname }: URL) =>
  protocol === 'https:' && /(^|\.)tesla\.com$/.test(hostname);

/** Where Tesla sends people back. Registered in DIMO's Tesla apps, /v1 included. */
export const getTeslaRedirectUri = () => `${window.location.origin}/v1`;

const TESLA_SCOPES = [
  'openid',
  'offline_access',
  'user_data',
  'vehicle_device_data',
  'vehicle_cmds',
  'vehicle_charging_cmds',
  'vehicle_location',
];

// The page may have come from Tesla or the checkout itself by now, so the app
// is read from the flow. Its origin is all a return uses.
const teslaState = (flowRef: string) =>
  JSON.stringify({
    provider: AuthProvider.TESLA,
    flowRef,
    referrer: getAppUrl().origin,
  });

/**
 * Tesla's sign-in, with the client the oracle named. Tesla asks again for
 * permissions left out before; `anotherAccount` asks who's signing in, too.
 */
export const teslaAuthorizeUrl = (
  { authUrl, clientId }: { authUrl: string; clientId: string },
  flowRef: string,
  { anotherAccount = false } = {},
): string => {
  const url = new URL(authUrl);
  if (!isTeslas(url)) {
    throw new Error('The Tesla sign-in address is not Tesla’s');
  }
  url.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: getTeslaRedirectUri(),
    response_type: 'code',
    scope: TESLA_SCOPES.join(' '),
    prompt_missing_scopes: 'true',
    ...(anotherAccount && { prompt: 'login' }),
    state: teslaState(flowRef),
  }).toString();
  return url.toString();
};

/** Where the plan's checkout sends people back; the backend adds the outcome. */
export const teslaCheckoutReturnUrl = (flowRef: string): string =>
  `${getTeslaRedirectUri()}?${new URLSearchParams({ state: teslaState(flowRef) })}`;

/** Tesla's page for adding DIMO's virtual key, if the oracle named one of Tesla's. */
export const teslaKeyUrl = (virtualKeyUrl: string): string | null => {
  try {
    const url = new URL(virtualKeyUrl);
    return isTeslas(url) ? url.toString() : null;
  } catch {
    return null;
  }
};
