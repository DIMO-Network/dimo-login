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
REACT_APP_CONNECTED_APPS=false
REACT_APP_PASSKEY_OFFER=false
REACT_APP_PASSKEY_FIRST=false
REACT_APP_SIGN_IN_NOTICE=false
REACT_APP_SIGN_UP_PROOF=false
REACT_APP_ACCOUNTS_V2_SENDS=false
# Dev only: on only when REACT_APP_ENVIRONMENT is dev, development or local.
REACT_APP_V2_CARS=false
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
```

Features that ship dark are off unless their variable is exactly `true` at build time (`src/utils/featureFlags.ts`):

- `REACT_APP_CONNECTED_APPS`: the connected-apps page, `entryState=CONNECTED_APPS` (see `docs/flows.md`).
- `REACT_APP_PASSKEY_OFFER`: the offer to add a passkey after an email-code sign-in (`PASSKEY_OFFER`), v1 or v2. Needs the accounts API's `POST /account/authenticator`. After a v2 code sign-in (an account that moved to v2) it also needs `POST /v2/login/email` to answer `hasPasskey` and `credentialIds`; an accounts API without them gets no offer.
- `REACT_APP_PASSKEY_FIRST`: signing in with a passkey without typing an email: the "Sign in with a passkey" button, passkey autofill on the email field (in browsers with conditional mediation), and "Use a passkey instead" on a moved account's code screen. Not when embedded. Needs the accounts API's `GET /account/passkey-challenge` and `POST /account/by-passkey`, so its `PASSKEY_LOOKUP_ENABLED`, `WEBAUTHN_RP_ID` (the login's `REACT_APP_RPCID_URL`) and `WEBAUTHN_ALLOWED_ORIGINS` (the login's origin). Passkeys the accounts API never recorded aren't found this way, and the error says to enter the email.
- `REACT_APP_SIGN_IN_NOTICE`: tell the accounts API about an account's first sign-in on this browser (`POST /account/sign-in-notice`), which may email the account.
- `REACT_APP_SIGN_UP_PROOF`: when Google or Apple sign-up creates an account, send the provider's token to `POST /account` as `Authorization: Bearer`, the proof the accounts API asks for once its `ACCOUNT_CREATE_REQUIRE_PROOF` is on. Turn it on only after the accounts API that allows the `Authorization` header (CORS) is live: before that the browser refuses the request and Google/Apple sign-up fails. Turn it on before the accounts API starts requiring proof.
- `REACT_APP_ACCOUNTS_V2_SENDS`: send transactions through the accounts v2 API. This step only changes the session: a passkey sign-in opens its Turnkey session as an API-key session after one passkey prompt (the same prompt count as today), so one session stamper serves the wallet signer and the v2 sends. Nothing more is stored in the browser; the session key stays in memory.

The accounts v2 sends (`src/services/v2/accountsV2.ts`) also need three settings: `REACT_APP_DAUTH_URL` (dauth, where the wallet signs in), `REACT_APP_DID_DIRECTORY_URL` (the DID directory) and `REACT_APP_TURNKEY_PARENT_ORG_ID` (DIMO's Turnkey parent organization). They use the origin of `REACT_APP_DIMO_ACCOUNTS_URL` (the SDK adds `/api/v2`) and `REACT_APP_POLYGON_RPC_URL`, on chain 137 when `REACT_APP_ENVIRONMENT=prod` and 80002 otherwise. With any of the five unset, v2 is unavailable (`config_missing`) even with the flag on, and transactions are sent as before.

Before turning the flag on, check the services it talks to:

- dauth's `SIGNIN_CORS_ORIGINS` includes the login's origin (for example `https://login.dev.dimo.org`). Without it the browser blocks the sign-in, v2 is `v2_down`, and every transaction quietly goes through the wallet signer.
- dauth's `SIGNIN_ALLOWED_AUDIENCES` includes the accounts URL's origin (for example `https://accounts.dev.dimo.org`). Without it dauth refuses the sign-in, with the same quiet fallback.
- accounts' `V2_GAS_SPONSORED_CHAIN_IDS`, when set, includes the chain (137 in prod, 80002 otherwise); unset, it covers every supported chain but Ethereum mainnet. Without the chain the gas proxy refuses the send itself, and the transaction fails outright: once a v2 send has started, its errors are never retried through the wallet signer.

Which path sent a transaction shows in the browser console, and in Sentry as a breadcrumb (no event of its own): `Sent through accounts v2: UserOperation <userOpHash> via <provider>` after a v2 send lands, or `Sent through the wallet signer: accounts v2 unavailable (<reason>)` when v2 couldn't serve the account. With the flag off neither line is written. A v2 send with no answer after 240 s is stopped and reported as pending: the SDK sends nothing more, so a signature that comes later is dropped, but an operation the bundler already took may still land, so it is never retried automatically. With the flag on, a signing screen renews a passkey session that has less than 3 minutes left (its one prompt comes then), but a user who waits more than about 8 minutes on a signing screen before approving can still drop back to the wallet signer.

Users whose account still holds a phone number stay on the wallet signer: accounts refuses their DID claim until the phone is removed (`claim_refused`), and the login doesn't remove it until that step is approved.

### Cars and sharing on the org host (dev only)

`REACT_APP_V2_CARS=true` turns on accounts v2 cars (`src/services/v2/cars.ts`): the person's own DID is their repository on the org host named by `REACT_APP_ORG_HOST_URL` (surrounding space and trailing slashes are dropped), a car is a `did:dimo` DID whose custody key the login creates in the person's Turnkey sub-org, and a share is a delegation record. It is on only together with `REACT_APP_ACCOUNTS_V2_SENDS=true` and `REACT_APP_ORG_HOST_URL`, and only when `REACT_APP_ENVIRONMENT` is `dev`, `development` or `local`. Anything else, unset included, keeps it off.

With it on, a share request (`entryState=VEHICLE_MANAGER`) whose `clientId` is a DID goes to the v2 share screen. `grantee` names who gets access (a DID; the `clientId` when unset) and `abilities` what it may read, comma-separated (`telemetry:read`, `location:precise`, `location:approximate`, `events:read`, `documents:read`, `raw:read`). Without `abilities`, the v1 `permissions` are mapped: non-location data to `telemetry:read`, current and all-time location to `location:precise`, approximate location to `location:approximate`, raw data to `raw:read`. Any other permission, commands above all, is refused by name. When the request names a grantee other than the app, the grant is limited to that app (`clientId`); a grant to the app itself names no app, since the app exchanging it is the caller. Each grant ends at `expirationDate` when the request names one, and the screen shows that date (or no end date) before anything is shared. The app gets only the share result: the shared car DIDs as `sharedVehicles` and their grant URIs as `grants` (comma-separated in a redirect, arrays in the `authResponse` message). It never gets a token, a code or the account's wallet. If a share stops partway, the error names the cars already shared, and Cancel then answers with those cars and their grants instead of a cancellation. The first visit opens the person's repository; the screen lists their cars, adds one, finishes one whose DID wasn't submitted, and shows who can reach a car now with Stop sharing for the person's own grants (a grant that gives nothing now, such as one past its end, isn't listed).

With `REACT_APP_DIN_URL` (din's attestation listener, the din-attest origin) and `REACT_APP_DQ_URL` both set (surrounding space and trailing slashes are dropped), v2 cars have details (`src/services/v2/carDetails.ts`, the car details contract in accounts `docs/superpowers/specs/2026-12-01-v2-car-details-contract.md`). Add a vehicle opens a screen ported from DIMO Driver's onboarding: find the car by make, model and year (the device-definitions search, 250 ms after typing stops, a page at a time), or enter its VIN (17 characters, check digit checked on North American VINs) and then still pick the make, model and year, since v2 doesn't decode VINs. The name starts as the picked vehicle's and can be changed (1–100 characters). Once the car exists, its details go to din as a `dimo.document.thing.definition` CloudEvent (`POST {din}/v2/documents`), and the car lists read them back from dq (`latestCloudEvent` at `{dq}/query`). Each call carries an access token from dauth's `POST {dauth}/exchange` (`documents:write` for din, `documents:read` for dq), DPoP-bound to the v2 session's key; the wallet signs in to dauth for that with `{dauth}/exchange` as the audience. The lists show a car's name with its make, model and year under it. A car whose details can't be read shows its short DID, and the failure goes to Sentry without the name or VIN. A save that fails keeps the car and offers Try again. With either URL unset, nothing is sent to dauth's exchange, din or dq, and Add a vehicle adds a car at once, as before. Before setting them, check that dauth allows the login's origin on `/exchange` (CORS) and has `din` and `dq` in its exchange audiences, and that din and dq allow the login's origin.

An app DID has no developer license, so none is looked up and no license names its redirect URIs until phase 3: the login only checks that the redirect URI is `https:`, or `http:` on `localhost`, `127.0.0.1` or `[::1]` (never `javascript:`, `data:` or another scheme), and that the caller is the redirect URI's origin. So a DID `clientId` is taken for that share request alone. Any other entry state with a DID `clientId` is refused as invalid credentials. Signing in for it opens the person's Turnkey session and the accounts v2 session, but never the DIMO auth server (dex), which knows no DID as a client: no app token is made, stored or sent. That is why the flag stays off outside development. Before turning it on in dev, check that dauth's `SIGNIN_ALLOWED_AUDIENCES` includes the org host URL as the login uses it, which is `REACT_APP_ORG_HOST_URL` without surrounding space and without a trailing slash, and that the org host's `IDENTITY_AUDIENCE` (and `PUBLIC_URL`, when set) is that same URL, also without a trailing slash.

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
