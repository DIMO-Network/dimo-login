/**
 * frameGuard.ts
 *
 * Steps that sign something, or send a transaction, don't run inside another
 * site's frame. Embedded (isEmbed), the login is a frame the embedding page
 * draws over and around, so it can't show that a click on Share, Approve or
 * Sign was meant for it. Sign-in still works embedded; a step that signs offers
 * a window of its own instead, where the person sees the whole page.
 */
import { UiStates } from '../enums';
import { isEmbed } from './isEmbed';

/**
 * The screens that sign, or lead straight to one that signs on its own
 * (MintVehicle signs as it opens). An app may name any of them as its entry
 * state, so each one is listed, not only the first of a flow.
 */
export const SIGNING_STATES: ReadonlySet<string> = new Set<string>([
  UiStates.VEHICLE_MANAGER,
  UiStates.MANAGE_VEHICLE,
  UiStates.ADD_VEHICLE,
  UiStates.COMPATIBILITY_CHECK,
  UiStates.CONNECT_DEVICE,
  UiStates.CONNECT_TESLA,
  UiStates.MINT_VEHICLE,
  UiStates.ACCOUNT_MANAGER,
  UiStates.ADVANCED_TRANSACTION,
  UiStates.SIGN_MESSAGE,
  UiStates.PROVISION_DEVELOPER_LICENSE,
  UiStates.CONNECTED_APPS,
  UiStates.CONNECT_NODE,
]);

/** Whether this page is embedded and one of `states` is a step that signs. */
export const signingInFrame = (...states: (string | null | undefined)[]): boolean =>
  isEmbed() && states.some((state) => Boolean(state) && SIGNING_STATES.has(state!));

/**
 * Steps that can't go on in a window of their own: provisioning hands its key
 * to the page that opened or embeds the login, which a new window doesn't have.
 * A transaction or a signature from a link needs the app's page as its referrer
 * (linkRequester), and the new window opens with none, so the app opens those
 * in a popup or by redirect itself. The connect page can't be framed at all
 * (vercel.json); where that header is missing, it offers no link from here.
 */
const NO_OWN_WINDOW: ReadonlySet<string> = new Set<string>([
  UiStates.PROVISION_DEVELOPER_LICENSE,
  UiStates.CONNECTED_APPS,
  UiStates.ADVANCED_TRANSACTION,
  UiStates.SIGN_MESSAGE,
  UiStates.CONNECT_NODE,
]);

// Values the SDK's redirect mode sends as JSON (encoded once more), which the
// login reads back the same way (useParamsHandler).
const JSON_PARAMS = new Set(['transactionData', 'messageData', 'cloudEvent']);

// The settings the embedding page sent (AUTH_INIT, then its action data),
// already filtered to the keys the login accepts. One flow per page.
let embedParams: Record<string, unknown> = {};

/** Keeps the settings an accepted message brought, for ownWindowUrl. */
export const rememberEmbedParams = (params: Record<string, unknown>) => {
  embedParams = { ...embedParams, ...params };
};

/** Forgets them (tests). */
export const resetEmbedParams = () => {
  embedParams = {};
};

const toQuery = (params: Record<string, unknown>): URLSearchParams | null => {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    if (JSON_PARAMS.has(key) && typeof value !== 'string') {
      try {
        query.append(key, encodeURIComponent(JSON.stringify(value)));
      } catch {
        // Not JSON (a bigint, say): the step can't be carried over whole.
        return null;
      }
    } else if (Array.isArray(value)) {
      value.forEach((item) => query.append(key, String(item)));
    } else if (typeof value !== 'object') {
      query.append(key, String(value));
    }
  }
  return query;
};

/**
 * The same step as a page of its own (the SDK's redirect mode): the address
 * the embedded page was opened at when it carried the settings, or else one
 * made from the settings the embedding page sent. The answer then comes back
 * to the redirect URI in that window. Null when the step can't be carried over.
 */
export const ownWindowUrl = (entryState: string | null | undefined): string | null => {
  if (entryState && NO_OWN_WINDOW.has(entryState)) return null;
  const base = `${window.location.origin}/`;
  if (Object.keys(embedParams).length === 0) {
    const search = new URLSearchParams(window.location.search);
    const configured = ['clientId', 'configCID', 'configurationId'].some((key) =>
      search.has(key),
    );
    return configured ? `${base}${window.location.search}` : null;
  }
  const query = toQuery({
    ...embedParams,
    entryState: entryState ?? embedParams.entryState,
  });
  if (!query || !query.has('clientId') || !query.has('redirectUri')) return null;
  return `${base}?${query.toString()}`;
};
