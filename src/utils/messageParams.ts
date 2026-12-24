/**
 * messageParams.ts
 *
 * Defense-in-depth schema enforcement for inbound SDK postMessage payloads.
 *
 * `handleAuthInitMessage` receives `event.data` from the relying party and
 * spreads it into `devCredentialsState`. Without filtering, any sender could
 * write arbitrary keys — including internal control flags (`waitingForDevLicense`,
 * `invalidCredentials`) or the resolved `oemBrand` record — straight into state,
 * bypassing the values the app computes itself.
 *
 * This allowlist pins the inbound message to the keys the app actually acts on:
 * the `specialSetters` in `useParamsHandler` plus the generic param fields in
 * `types/params.ts`. Internal/computed fields (`waitingForParams`,
 * `waitingForDevLicense`, `invalidCredentials`, `devLicenseAlias`, `oemBrand`)
 * are deliberately excluded — they are never accepted from the wire.
 *
 * Verified against the login-with-dimo SDK (sdk/src/utils/eventHandler.ts):
 *   AUTH_INIT message → clientId, redirectUri, entryState, forceEmail,
 *                       emailRequest, brandName, altTitle, tosUrl,
 *                       privacyPolicyUrl, language, prompt, loginHint
 *                       (older SDKs also send apiKey: never accepted, no
 *                       secret belongs in this message)
 *   redirect query      → the same, plus dimoState and responseMode
 *   action message    → DimoActionPayload: permissionTemplateId, vehicles,
 *                       vehicleMakes, onboarding, expirationDate, utm,
 *                       powertrainTypes, permissions, cloudEvent (documents),
 *                       transactionData, messageData
 * Every SDK-sent key is covered below. The remaining keys (configCID, region,
 * vehicleTokenIds, *SectionDescription) are app-side params from the
 * config-CID/configurationId flows or special-setter aliases (vehicles →
 * vehicleTokenIds), not sent over postMessage but kept as legitimate state.
 */

export const ALLOWED_MESSAGE_PARAM_KEYS = new Set<string>([
  // Identity / routing  (SDK AUTH_INIT: clientId, redirectUri, entryState)
  'clientId',
  'redirectUri',
  'utm',
  'configCID',
  'entryState',
  'brandName',
  // UI behavior  (SDK AUTH_INIT: altTitle, forceEmail, emailRequest, tosUrl, privacyPolicyUrl, language, prompt, loginHint)
  'altTitle',
  'forceEmail',
  'emailRequest',
  'tosUrl',
  'privacyPolicyUrl',
  'language',
  'prompt',
  'loginHint',
  'newVehicleSectionDescription',
  'shareVehiclesSectionDescription',
  // Vehicle sharing flow  (SDK action payload)
  'permissionTemplateId',
  'permissions',
  'vehicles',
  'vehicleTokenIds',
  'vehicleMakes',
  'powertrainTypes',
  'expirationDate',
  'region',
  'onboarding',
  'cloudEvent',
  // A v2 share request from an app DID
  'grantee',
  'abilities',
  // Advanced transaction / sign message flows  (SDK action payload)
  'transactionData',
  'messageData',
  // Developer license provisioning flow (key rotation)
  'existingTokenId',
  'existingClientId',
  // Redirect mode: the SDK's nonce, echoed on the way back (backToThirdParty),
  // and where the session goes on the way back (query or fragment)
  'dimoState',
  'responseMode',
  // An app DID's sign-in: the thumbprint of the app's DPoP key (LIWD)
  'jkt',
]);

/**
 * Who is asking and where answers go. Set by AUTH_INIT (or the URL) only: an
 * action message comes later and is never allowed to repoint the flow.
 */
export const CALLER_PARAM_KEYS = new Set<string>([
  'clientId',
  'redirectUri',
  'configCID',
  // The key an app DID's sign-in code is bound to.
  'jkt',
]);

/**
 * Returns a copy of `params` containing only allowlisted keys. Unknown keys and
 * internal control flags are dropped.
 */
export function filterMessageParams(
  params: Record<string, unknown>,
): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(params).filter(([key]) => ALLOWED_MESSAGE_PARAM_KEYS.has(key)),
  );
}
