# 🚗 Dimo[LIWD] Web App

This is the DIMO front-end application that powers developer login, vehicle sharing, onboarding, and advanced vehicle flows. The app is tightly integrated with the [Login with DIMO SDK](https://github.com/DIMO-Network/dimo-login-button) and serves as the UI target for popup and redirect flows.

## 🚀 Getting Started

### Dependencies

While mainly light on dependencies, we use an external web3 dependency (turnkey/http), an internal DIMO dependency (transactions SDK), and then some UI packages.

For best results, monitor whether there have been updates to any of these dependencies, as they can cause issues

Install

```
npm install
```

### Run The App

```
npm start
```

The app will run at http://localhost:3000.

### Environment Variables

These env variables are mainly to allow you to switch between dev, production, or local environments when hitting api's, chains, etc

Create a .env file at the root of the project with the following values:

```
REACT_APP_DIMO_ACCOUNTS_URL=https://accounts.dev.dimo.org/api
REACT_APP_DIMO_AUTH_URL=https://auth.dev.dimo.zone
REACT_APP_DIMO_IDENTITY_URL=https://identity-api.dev.dimo.zone/query
REACT_APP_DEVICES_API_URL=http://0.0.0.0:8080/https://devices-api.dev.dimo.zone/v1
REACT_APP_DEVICE_DEFINITIONS_URL=https://device-definitions-api.dev.dimo.zone
REACT_APP_POLYGON_RPC_URL=https://polygon-amoy.g.alchemy.com/v2/-0PsUljNtSdA31-XWj-kL_L1Mx2ArYfS
REACT_APP_ZERODEV_BUNDLER_URL=https://rpc.zerodev.app/api/v2/bundler/<zero-dev-api-key>
REACT_APP_ZERODEV_PAYMASTER_URL=https://rpc.zerodev.app/api/v2/paymaster/<zero-dev-api-key>
REACT_APP_ENVIRONMENT=dev
REACT_APP_SMARTCAR_CLIENT_ID=f0378698-ab62-40ca-ae37-5e7fd9cab711
REACT_APP_TESLA_CLIENT_ID=194119ca43c7-4528-9415-3116fb5868cd
REACT_APP_TESLA_REDIRECT_URI=http://localhost:3000/v1
REACT_APP_TESLA_VIRTUAL_KEY_URL=https://www.tesla.com/_ak/auth.dev.drivedimo.com
REACT_APP_RPCID_URL=localhost
REACT_APP_DAUTH_URL=https://dauth.dev.dimo.zone
REACT_APP_DID_DIRECTORY_URL=https://did.dev.dimo.zone
REACT_APP_TURNKEY_PARENT_ORG_ID=<turnkey-parent-org-id>
# v2 cars, and (with the dauth and directory URLs above) app DIDs. Unset keeps both off.
REACT_APP_ORG_HOST_URL=https://org-host.const1.dimo.xyz
# v2 car details (names); either unset skips them.
REACT_APP_DIN_URL=https://din-attest.const1.dimo.xyz
REACT_APP_DQ_URL=https://dq.const1.dimo.xyz
# Optional: canopy-oracle, which imports the connected insurer's documents into the
# user's glovebox. Unset, the insurance import on the document consent screen is hidden.
REACT_APP_CANOPY_ORACLE_URL=
# Optional: Canopy Connect link alias for insurance import. Outside prod it
# defaults to DIMO's link (digital-infrastructure-inc); in prod the import is hidden unless set.
REACT_APP_CANOPY_PUBLIC_ALIAS=
# Optional: per-OEM white-labeled Canopy links, keyed by console-api brand name
# (case-insensitive). A `canopyAlias` on the brand record takes precedence.
REACT_APP_CANOPY_BRAND_ALIASES={"Toyota":"dimo-toyota","Ford":"dimo-ford"}
# Optional: the DIMO marketplace's USDC approval, read out in words on the transaction
# screen (src/utils/marketplaceApproval.ts). Operator addresses a shop may approve,
# comma-separated; unset or empty, every transaction shows the generic screen.
REACT_APP_MARKETPLACE_OPERATORS=
# Outside prod only: the USDC contract on Amoy, e.g. Circle's
# 0x41E94Eb019C0762f9Bfcf9Fb1E58725BfB0e7582. Prod always uses Polygon native USDC.
REACT_APP_MARKETPLACE_TESTNET_USDC=
```

Passkey sign-in without typing an email, the passkey offer after a code sign-in (and the phone offer, where the v2 sends below are configured), text-message codes, the new-browser sign-in notice, Google/Apple sign-up proof, the connected-apps page (`entryState=CONNECTED_APPS`) and sends through accounts v2 are always on: there are no feature flags.

Every account call is to accounts v2; nothing calls v1's `/account` or `/auth` routes. `src/services/v2/accountSession.ts` makes its calls through the transactions SDK. `codeSignIn.ts` sends the three code calls with plain fetch, so Turnkey's crypto stays off the first screen; Turnkey's OTP_LOGIN_V2 checks that the verification token is bound to the signing key. They need accounts #76's `POST /v2/email-codes` (and `/verify`), `POST /v2/login/email`, `POST /v2/accounts`, `GET /v2/me`, `POST /v2/me/passkeys`, `POST /v2/me/deploy` and `POST /v2/me/sign-ins`, allowing the `Authorization` header (CORS); the `/me` calls send the Turnkey session JWT as Bearer. There is no lookup before the code: a code for an email with no account leads to sign-up. Google and Apple only give the email, which then gets its code.

Passkey sign-in (the button, the email field's autofill, and a remembered passkey account) is Turnkey's STAMP_LOGIN against DIMO's parent organization, then `GET /v2/me`; it needs `REACT_APP_TURNKEY_PARENT_ORG_ID`. Without it, passkey sign-in isn't offered and every sign-in is by code. A passkey session's key stays in memory and only the passkey marker is stored (a code session's key is stored, so its account can resume silently). A sign-up signs in the same way with its first session, and a reload asks for its new passkey.

The accounts v2 sends (`src/services/v2/accountsV2.ts`) also need three settings: `REACT_APP_DAUTH_URL` (dauth, where the wallet signs in), `REACT_APP_DID_DIRECTORY_URL` (the DID directory) and `REACT_APP_TURNKEY_PARENT_ORG_ID` (DIMO's Turnkey parent organization). They use the origin of `REACT_APP_DIMO_ACCOUNTS_URL` (the SDK adds `/api/v2`) and `REACT_APP_POLYGON_RPC_URL`, on chain 137 when `REACT_APP_ENVIRONMENT=prod` and 80002 otherwise. With any of the five unset, v2 is unavailable (`config_missing`) and transactions go through the wallet signer. A passkey sign-in opens its Turnkey session as an API-key session after one passkey prompt, so one session stamper serves the wallet signer and the v2 sends; nothing more is stored in the browser, and the session key stays in memory.

Check the services the v2 sends talk to:

- dauth's `SIGNIN_CORS_ORIGINS` includes the login's origin (for example `https://login.dev.dimo.org`). Without it the browser blocks the sign-in, v2 is `v2_down`, and every transaction quietly goes through the wallet signer.
- dauth's `SIGNIN_ALLOWED_AUDIENCES` includes the accounts URL's origin (for example `https://accounts.dev.dimo.org`). Without it dauth refuses the sign-in, with the same quiet fallback.
- accounts' `V2_GAS_SPONSORED_CHAIN_IDS`, when set, includes the chain (137 in prod, 80002 otherwise); unset, it covers every supported chain but Ethereum mainnet. Without the chain the gas proxy refuses the send itself, and the transaction fails outright: once a v2 send has started, its errors are never retried through the wallet signer.

Which path sent a transaction shows in the browser console, and in Sentry as a breadcrumb (no event of its own): `Sent through accounts v2: UserOperation <userOpHash> via <provider>` after a v2 send lands, or `Sent through the wallet signer: accounts v2 unavailable (<reason>)` when v2 couldn't serve the account. A v2 send with no answer after 240 s is stopped and reported as pending: the SDK sends nothing more, so a signature that comes later is dropped, but an operation the bundler already took may still land, so it is never retried automatically. A signing screen renews a passkey session that has less than 3 minutes left (its one prompt comes then), but a user who waits more than about 8 minutes on a signing screen before approving can still drop back to the wallet signer.

Users whose account still holds a phone number stay on the wallet signer: accounts refuses their DID claim until the phone is removed (`claim_refused`), and the login doesn't remove it until that step is approved.

### Cars, sharing and app DIDs on the org host

Accounts v2 cars (`src/services/v2/cars.ts`): the person's own DID is their repository on the org host named by `REACT_APP_ORG_HOST_URL` (surrounding space and trailing slashes are dropped), a car is a `did:dimo` DID whose custody key the login creates in the person's Turnkey sub-org, and a share is a delegation record. They run only with `REACT_APP_ORG_HOST_URL` set, in any environment (`src/utils/v2CarsGate.ts`, a config gate, not a feature flag); unset keeps them off. Requests from an app DID (below) also need `REACT_APP_DAUTH_URL` and `REACT_APP_DID_DIRECTORY_URL`. Prod sets none of the three. The gate used to need `REACT_APP_ENVIRONMENT` `dev`, `development` or `local` too, only because an app DID's redirect URIs weren't checked; they now are, against the app's published profile.

Where they run, a share request (`entryState=VEHICLE_MANAGER`) whose `clientId` is a DID goes to the v2 share screen. `grantee` names who gets access (a DID; the `clientId` when unset) and `abilities` what it may read, comma-separated (`telemetry:read`, `location:precise`, `location:approximate`, `events:read`, `documents:read`, `raw:read`). Without `abilities`, the v1 `permissions` are mapped: non-location data to `telemetry:read`, current and all-time location to `location:precise`, approximate location to `location:approximate`, raw data to `raw:read`. Any other permission, commands above all, is refused by name. When the request names a grantee other than the app, the grant is limited to that app (`clientId`); a grant to the app itself names no app, since the app exchanging it is the caller. Each grant ends at `expirationDate` when the request names one, and the screen shows that date (or no end date) before anything is shared. The app gets only the share result: the shared car DIDs as `sharedVehicles` and their grant URIs as `grants` (comma-separated in a redirect, arrays in the `authResponse` message). It never gets a dex token or the account's wallet; when the request sends the app's key (`jkt`), it also gets a sign-in code (below). If a share stops partway, the error names the cars already shared, and Cancel then answers with those cars and their grants instead of a cancellation. The first visit opens the person's repository; the screen lists their cars, adds one, finishes one whose DID wasn't submitted, and shows who can reach a car now with Stop sharing for the person's own grants (a grant that gives nothing now, such as one past its end, isn't listed).

With `REACT_APP_DIN_URL` (din's attestation listener, the din-attest origin) and `REACT_APP_DQ_URL` both set (surrounding space and trailing slashes are dropped), v2 cars have details (`src/services/v2/carDetails.ts`). Add a vehicle opens a screen ported from DIMO Driver's onboarding: find the car by make, model and year (the device-definitions search, 250 ms after typing stops, a page at a time), or enter its VIN (17 characters, check digit checked on North American VINs) and then still pick the make, model and year, since v2 doesn't decode VINs. The name starts as the picked vehicle's and can be changed (1–100 characters). Once the car exists, its details go to din as a `dimo.document.thing.definition` CloudEvent (`POST {din}/v2/documents`), and the car lists read them back from dq (`latestCloudEvent` at `{dq}/query`). Each call carries an access token from dauth's `POST {dauth}/exchange` (`documents:write` for din, `documents:read` for dq), DPoP-bound to the v2 session's key; the wallet signs in to dauth for that with `{dauth}/exchange` as the audience. The lists show a car's name with its make, model and year under it. A car whose details can't be read shows its short DID, and the failure goes to Sentry without the name or VIN. A save that fails keeps the car and offers Try again. With either URL unset, nothing is sent to dauth's exchange, din or dq, and Add a vehicle adds a car at once, as before. Before setting them, check that dauth allows the login's origin on `/exchange` (CORS) and has `din` and `dq` in its exchange audiences, and that din and dq allow the login's origin.

An app DID has no developer license: its DID document is its registration. It publishes its name (service `dimo_app`, type `DimoApp`) and up to ten redirect URIs (`dimo_redirect_1` to `dimo_redirect_10`, type `DimoRedirectUri`), which the login reads through `REACT_APP_DID_DIRECTORY_URL` with the SDK's `appProfile` (`src/services/v2/appProfile.ts`, loaded only for a DID `clientId`). The request's `redirectUri` must be exactly one of the published URIs, compared as raw strings (nothing is normalized), and the caller must still be the redirect URI's origin. No profile, a profile that breaks did-directory's rules, or a redirect URI the app didn't publish shows the error screen, saying which; a directory that doesn't answer (within 10 s) says the app couldn't be checked, to start again. Every screen that names the app, the share screen included, uses its published name. A DID `clientId` may ask for a share (`entryState=VEHICLE_MANAGER`) or a plain login (`EMAIL_INPUT`); any other entry state is refused as invalid credentials, with nothing looked up.

A plain login from an app DID (Login with DIMO for app DIDs) needs `jkt`, the RFC 7638 thumbprint of the app's DPoP key (43 base64url characters), sent with `clientId` (the URL or `AUTH_INIT`; an action message can't set it); without a valid one the error screen says so. A share may send one; one that is sent must be valid. Signing in opens the person's Turnkey session and the accounts v2 session (claiming the person's DID first if the account has none), but never the DIMO auth server (dex), which knows no DID as a client: no app token is made, stored or sent, and no email is asked for. Then the person's `#wallet` key signs a dauth `/signin` challenge for the app alone (audience the app's DID, scope `read`, the app's `jkt`) with the SDK's `appSignInCode`, and the app gets the result as `signInCode`, the way a v1 login gets its token but in the redirect's fragment by default: in the query only when the request sets `responseMode=query`, since a code in a query lands in server, CDN and analytics logs. `dimoState` goes with it, and in the `authResponse` message (to the redirect URI's origin) too. The screen names the app beside its redirect host, since a look-alike name can't be refused. A share with `jkt` makes the code once the cars are shared and sends it with `sharedVehicles` and `grants` (those stay in the query); the request card says which app it also signs the person in to, by name and redirect host, which matters when `grantee` is another DID: the code is always for the `clientId`. The app's backend redeems the code with the SDK's `redeemSignInCode` and the key whose thumbprint it sent, once, within 5 minutes, for a dauth token whose subject is the person's DID. A code that can't be made says so and offers Try again (a share keeps the cars shared meanwhile); dauth refusing the app offers only Cancel. This needs a dauth that takes an app DID as a `/signin` audience and a directory that validates app profiles. Before setting `REACT_APP_ORG_HOST_URL`, check that dauth's `SIGNIN_ALLOWED_AUDIENCES` includes the org host URL as the login uses it, which is `REACT_APP_ORG_HOST_URL` without surrounding space and without a trailing slash, and that the org host's `IDENTITY_AUDIENCE` (and `PUBLIC_URL`, when set) is that same URL, also without a trailing slash.

Importing insurance from the insurer (Canopy Connect, on the `ACCOUNT_MANAGER` consent screen) shows only when `REACT_APP_CANOPY_ORACLE_URL` is set and a Canopy link alias resolves for the app's OEM. The alias is the first of these that is a plain slug (letters, digits and `-`): the brand record's `canopyAlias` from console-api, the brand's entry in `REACT_APP_CANOPY_BRAND_ALIASES`, `REACT_APP_CANOPY_PUBLIC_ALIAS`, then `digital-infrastructure-inc` outside prod. Canopy's script loads from `cdn.usecanopy.com` only when the user starts the import (see `docs/security-headers.md`).

🗂️ Folder Structure Overview

```
src/
├── assets/images           # Logos, thumbnails, icons
├── components/             # Feature-based React components
│   ├── Auth
│   ├── Vehicles
│   ├── Connections
│   ├── AdvancedTransaction
│   ├── Shared
│   └── Icons
├── context/                # React Contexts for global state
├── enums/                  # App-wide enums + config constants
├── hooks/                  # Reusable custom hooks
├── models/                 # Types for API requests/responses
├── services/               # SDK/API integration logic
├── stores/                 # Centralized global stores (e.g. auth)
├── types/                  # TS type definitions
└── utils/                  # Reusable helpers (auth, crypto, dates, etc)
```

## 🧠 Architecture Overview

### State Management

The app uses both local component state and global React Contexts:

- `AuthContext` – Authenticated user (JWT, email, wallet)

- `DevCredentialsContext` – Client ID, redirect URI, utm, dev licence alias etc

- `UIManagerContext` – UI state, error/loading states, and componentData (used to replace prop drilling)

- `OraclesContext` – (WIP) Manages developer oracle data

### Navigation

As this app initially started with just 2 view, there was no need for router-based navigation

We don’t use React Router. Instead, the app uses a uiState enum to render views conditionally:

`App.tsx`

```
{uiState === UiStates.OTP_INPUT && <OtpInput email={email} />}
{uiState === UiStates.VEHICLE_MANAGER && <VehicleManager />}
{uiState === UiStates.TRANSACTION_SUCCESS && <SuccessfulTransaction />}
```

The current `uiState` is stored in UIManagerContext and updated as the user progresses through a flow, through a state setter.

### SDK Integration

The app receives incoming data from the Login with DIMO SDK, either:

- via postMessage (popup mode)
- or via query params (redirect mode)

Once parsed, this data populates contexts and configures the UI State.

In addition, the app is also responsible for returning back to the parent app. This is done through a `backToThirdParty` function, which either closes the popup, or redirects back to the parent

## ⚙️ Dev Tips

### Parsing SDK Payload

- Most of this logic can be found in DevCredentialsContext, it covers the various ways we receive data, either as properties within the state URL Param, through messages, or through the url params themselves

### Utilizing the URL

- To test app changes, instead of relying on the SDK to drill props, you can simply update the redirect URI params to mimic the states that the SDK would initialize
- This can be done by configuring the entryState, params etc in the URL

## Conventions

- React Components, Context files are named with PascalCase
- Other files are named with camelCase
- React Classes/Contexts are named with PascalCase
- Methods/Variables are named with camelCase
- Positional Params are used for any functions that take 3 or less inputs, object params used otherwise

## Related Docs

- Guides/Docs to walk through common things tbd
