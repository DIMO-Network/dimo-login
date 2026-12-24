/**
 * DevCredentialsContext.tsx
 *
 * This file provides the DevCredentialsContext and DevCredentialsProvider, which manage global
 * state for developer credentials (clientId, redirectUri) in the application. These credentials
 * are typically provided by the developer when using the SDK
 *
 */

import React, {
  createContext,
  useContext,
  ReactNode,
  useEffect,
  ReactElement,
  useState,
  useRef,
} from 'react';

import { AllParams } from '../types';
import { initKernelSigner } from '../services/walletLoader';
import { Event, EventByUiState, UiStates } from '../enums';
import { fetchConfigFromIPFS } from '../services/ipfsService';
import {
  getDeveloperLicense,
  getLicenseAlias,
  isValidDeveloperLicense,
} from '../services/identityService';
import { captureException } from '@sentry/react';
import { fetchOemBrand, readCachedBrand, type OemBrand } from '../services/brandService';
import { AuthProvider } from '../utils/authUrls';
import { readOAuthState, readTrustedOAuthReturn } from '../utils/flowSnapshot';
import { captureTeslaReturn } from '../utils/teslaReturn';
import { reportRefusal } from '../utils/reportRefusal';
import { message, type Text } from '../i18n';
import { useParamsHandler } from '../hooks/useParamsHandler';
import { getDefaultExpirationDate } from '../utils/dateUtils';
import { sendMessageToReferrer } from '../utils/messageHandler';
import { isStandalone } from '../utils/isStandalone';
import { getEmbedderOrigin, isEmbed } from '../utils/isEmbed';
import { rememberEmbedParams } from '../utils/frameGuard';
import { linkCarriesAction, linkRequesterOrigin } from '../utils/linkRequester';
import { originOf, readHistoryState, removeQueryParam } from '../utils/urlHelpers';
import { normalizeLoginHint } from '../utils/loginPrompt';
import { getConfigurationById } from '../services/configurationService';
import { CALLER_PARAM_KEYS, filterMessageParams } from '../utils/messageParams';
import { NODE_RELAY_CLIENT_ID, onConnectNodePage } from '../utils/connectNodePage';
import {
  appDidSignIn,
  connectNodeAllowed,
  v2ShareRequest,
  type AppDidRefusal,
} from '../utils/v2CarsGate';
// Its type only: the module loads on demand (checkAppDidRequest).
import type { AppDidCheck } from '../services/v2/appProfile';

const DEFAULT_CONTEXT: AllParams = {
  clientId: null,
  redirectUri: '',
  waitingForParams: true,
  waitingForDevLicense: true,
  utm: '',
  invalidCredentials: true,
  devLicenseAlias: '',
  oemBrand: null,
  entryState: UiStates.EMAIL_INPUT,
  altTitle: false,
  forceEmail: false,
  vehicleTokenIds: [],
  vehicleMakes: [],
  powertrainTypes: [],
  expirationDate: getDefaultExpirationDate(),
  newVehicleSectionDescription: '',
  shareVehiclesSectionDescription: '',
};

interface LoadingState {
  isLoading: boolean;
  message: Text;
}

const DEFAULT_LOADING_STATE: LoadingState = {
  isLoading: true,
  message: message('loading.waiting_for_credentials'),
};

// If the SDK's AUTH_INIT never arrives (raced the listener attach, dropped, or
// the parent missed our initial READY), re-announce READY a few times so the
// SDK re-posts credentials instead of leaving the popup stuck on
// "Waiting for credentials…" forever.
const HANDSHAKE_RETRY_INTERVAL_MS = 2000;
const HANDSHAKE_RETRY_LIMIT = 5;

// A CIDv1 in base32, the only form a subdomain gateway takes: the CID becomes
// part of the config's hostname, so anything else could point it elsewhere.
const CID_PATTERN = /^b[a-z2-7]{20,100}$/;

/**
 * The flow to resume after an OAuth provider sends the user back, from the
 * snapshot saved before leaving (flowSnapshot.ts). Google/Apple resume the
 * original flow, the app's prompt and loginHint included: that sign-in is
 * still in progress. Tesla resumes the vehicle list, which goes on with the
 * Tesla step (teslaFlow.ts), without them: Tesla is connected after sign-in, so
 * the session made then is used, not asked for again.
 * Null for a `state` this tab didn't send: nothing from it is applied.
 */
const readOAuthReturnConfig = () => {
  const trusted = readTrustedOAuthReturn();
  if (!trusted) return null;
  const { state, snapshot } = trusted;
  if (state.provider === AuthProvider.TESLA) {
    captureTeslaReturn();
    const { prompt, loginHint, ...flow } = snapshot;
    return { ...flow, entryState: UiStates.VEHICLE_MANAGER };
  }
  return { ...snapshot, entryState: snapshot.entryState ?? state.entryState };
};

/**
 * An app DID's request, checked against its published profile (appProfile.ts,
 * loaded on demand: the directory client stays off the first screen). A
 * request the gate doesn't let a DID make is refused with nothing looked up,
 * and with no reason, as an unregistered app is. Throws when the directory
 * doesn't answer.
 */
const checkAppDidRequest = async (
  app: string,
  redirectUri: string,
  entryState: string | undefined,
  jkt: string | undefined,
): Promise<AppDidCheck> => {
  const share = v2ShareRequest(app, entryState);
  if (!share && !appDidSignIn(app, entryState)) return { ok: false };
  const { checkAppDid } = await import('../services/v2/appProfile');
  return checkAppDid({ app, redirectUri, jkt, jktRequired: !share });
};

const DevCredentialsContext = createContext<AllParams & { loadingState: LoadingState }>({
  ...DEFAULT_CONTEXT,
  loadingState: DEFAULT_LOADING_STATE,
});

export const DevCredentialsProvider = ({
  children,
}: {
  children: ReactNode;
}): ReactElement => {
  const { devCredentialsState, applyDevCredentialsConfig } =
    useParamsHandler(DEFAULT_CONTEXT);
  const [loadingState, setLoadingState] = useState(DEFAULT_LOADING_STATE);
  // Once a KernelSigner is created and auth succeeds, a subsequent re-run of
  // validateCredentials (e.g. due to a stray AUTH_INIT resetting clientId) must
  // NOT replace it — the existing authenticated instance would be lost.
  const kernelSignerInitializedRef = useRef(false);

  const {
    clientId,
    redirectUri,
    waitingForParams,
    waitingForDevLicense,
    brandName,
    entryState,
    jkt,
  } = devCredentialsState;

  const parseStateFromUrl = () => {
    if (!new URLSearchParams(window.location.search).get('state')) return false;

    const config = readOAuthReturnConfig();
    if (!config) {
      // The state isn't trusted, so only a provider name we know is reported.
      const provider = readOAuthState()?.provider;
      reportRefusal('untrusted_oauth_return', {
        provider: (Object.values(AuthProvider) as unknown[]).includes(provider)
          ? String(provider)
          : 'unknown',
      });
    }
    applyDevCredentialsConfig(
      config
        ? { ...config, waitingForParams: false }
        : { waitingForParams: false, untrustedOAuthReturn: true },
    );
    return true;
  };

  const parseUrlParams = () => {
    const urlParams = new URLSearchParams(window.location.search);
    const hasClientId = urlParams.has('clientId');

    if (!hasClientId) return false;

    const parsedUrlParams: Record<string, unknown> = {};

    // @ts-ignore
    for (const [key, value] of urlParams.entries()) {
      if (parsedUrlParams[key]) {
        parsedUrlParams[key] = Array.isArray(parsedUrlParams[key])
          // @ts-ignore
          ? [...parsedUrlParams[key], value]
          : [parsedUrlParams[key], value];
      } else {
        parsedUrlParams[key] = value;
      }
    }
    // A reload of this page (or Back to it, when the browser doesn't keep it
    // in memory) after the hint left the address bar: this entry kept it.
    if (!urlParams.has('loginHint')) {
      parsedUrlParams.loginHint = normalizeLoginHint(readHistoryState('loginHint'));
    }
    // A transaction or a signature asked for in a link: the page that sent
    // the person here has to be the app's (linkRequester).
    if (linkCarriesAction(parsedUrlParams)) {
      linkRequesterRef.current = linkRequesterOrigin();
    }
    applyDevCredentialsConfig({
      ...filterMessageParams(parsedUrlParams),
      waitingForParams: false,
    });
    // The hint is an email: once read it leaves the address bar, where page
    // URLs get logged, and stays in this history entry's state for a reload.
    removeQueryParam('loginHint');

    return true;
  };

  const handleAuthInitMessage = (event: MessageEvent) => {
    // Only the window that opened or embeds this one may configure it, and
    // after its AUTH_INIT only from that same origin: another tab or frame
    // could otherwise repoint the flow mid-way.
    if (event.source !== (window.opener || window.parent)) return;
    if (!event.data || typeof event.data !== 'object') return;

    const { eventType, entryState, ...sourceParams } = event.data;

    if (!(eventType in Event)) return;
    const lockedOrigin = callerOriginRef.current;
    if (lockedOrigin !== null && event.origin !== lockedOrigin) return;
    // Action data answers the request AUTH_INIT made; there's none before it.
    if (eventType !== Event.AUTH_INIT && lockedOrigin === null) return;

    // If URL params were already parsed (waitingForParams=false), ignore AUTH_INIT.
    // The popup was opened with a full URL (e.g. PROVISION_DEVELOPER_LICENSE) and
    // the parent page's SDK may still broadcast AUTH_INIT — processing it would
    // overwrite clientId, re-run validateCredentials, and replace the initialized
    // KernelSigner with a fresh unauthenticated one.
    if (eventType === Event.AUTH_INIT && !waitingForParams) return;

    const customParams: Partial<AllParams> = {};
    const params = filterMessageParams(sourceParams);

    if (eventType === Event.AUTH_INIT) {
      callerOriginRef.current = event.origin;
      const fromOAuthReturn = readOAuthReturnConfig();
      const finalEntryState = fromOAuthReturn
        ? (fromOAuthReturn.entryState as string)
        : entryState || UiStates.EMAIL_INPUT;

      customParams.entryState = finalEntryState;
      customParams.waitingForParams = finalEntryState in EventByUiState;

      if (finalEntryState && finalEntryState in EventByUiState) {
        sendMessageToReferrer({
          eventType: EventByUiState[finalEntryState as keyof typeof EventByUiState],
        });
      }
    } else {
      customParams.waitingForParams = false;
      CALLER_PARAM_KEYS.forEach((key) => delete params[key]);
    }

    // As sent, for the same step in a window of its own (frameGuard).
    rememberEmbedParams(
      eventType === Event.AUTH_INIT && typeof entryState === 'string'
        ? { ...params, entryState }
        : params,
    );

    // Allowlist the inbound payload: only keys the app legitimately acts on are
    // written to state. Internal control flags (waitingForDevLicense,
    // invalidCredentials, oemBrand, …) and unknown keys are dropped.
    // customParams is app-computed, not from the wire.
    applyDevCredentialsConfig({
      ...params,
      ...customParams,
    });
  };

  const processConfigByCID = async () => {
    const urlParams = new URLSearchParams(window.location.search);
    const hasCID = urlParams.has('configCID');
    const cid = urlParams.get('configCID');

    if (!hasCID || !cid) return false;
    if (!CID_PATTERN.test(cid)) {
      console.error('Ignoring a configCID that is not a base32 CIDv1');
      return false;
    }

    try {
      const config = await fetchConfigFromIPFS(cid);
      // Anyone can pin a config naming any app: a transaction or a signature
      // in one needs the app's own page as the referrer, as a link does.
      if (linkCarriesAction(config)) {
        linkRequesterRef.current = linkRequesterOrigin();
      }

      applyDevCredentialsConfig({
        ...filterMessageParams(config),
        waitingForParams: false,
        configCID: cid,
      });

      return true;
    } catch (error) {
      console.error('Failed to process configuration by CID:', error);
      return false;
    }
  };

  const processConfigByConfigId = async () => {
    const urlParams = new URLSearchParams(window.location.search);
    const hasConfigurationId = urlParams.has('configurationId');
    const configurationId = urlParams.get('configurationId');
    if (!hasConfigurationId || !configurationId) return false;

    try {
      const config = await getConfigurationById(configurationId!);
      applyDevCredentialsConfig({
        ...filterMessageParams(config.configuration),
        waitingForParams: false,
        clientId: config.client_id,
      });
      return true;
    } catch (error) {
      // A deleted configuration or a console outage: stop waiting, so the
      // missing-credentials error shows instead of an endless spinner.
      console.error('Failed to load configuration by ID:', error);
      applyDevCredentialsConfig({ waitingForParams: false });
      return true;
    }
  };

  const startKernelSigner = () => {
    if (!clientId || kernelSignerInitializedRef.current) return;
    kernelSignerInitializedRef.current = true;
    void initKernelSigner(clientId, clientId, redirectUri);
  };

  const validateCredentials = async () => {
    // Guard against overlapping runs: a late AUTH_INIT can change clientId while a
    // previous validation is still awaiting, and the slower run would otherwise
    // overwrite the newer one's state out of order. Each run claims a sequence
    // number and bails if a newer run has started.
    const seq = ++validateSeqRef.current;
    const isStale = () => seq !== validateSeqRef.current;

    // Every run starts unverified, so a check that fails or is still running
    // can never count as one that passed before it.
    applyDevCredentialsConfig({
      waitingForDevLicense: Boolean(clientId),
      invalidCredentials: true,
      appDidRefusal: null,
    });

    if (!clientId) return;

    // DIMO's own page (setupConnectNodePage): there's no app to look up.
    if (onConnectNodePage()) {
      applyDevCredentialsConfig({
        invalidCredentials: false,
        waitingForDevLicense: false,
      });
      startKernelSigner();
      return;
    }

    // Paint the last-known OEM logo immediately (from localStorage) so the
    // "Waiting for credentials…" loading screen is branded instead of flashing
    // the default DIMO mark while the brand fetch below is in flight. The live
    // fetch still runs and overwrites this with the canonical record.
    const cachedBrand = readCachedBrand(clientId);
    if (cachedBrand) {
      applyDevCredentialsConfig({ oemBrand: cachedBrand });
    }

    // The brand lookup starts before the license lookups, so it is never later
    // than the license check it runs beside.
    //
    // brandName comes from state, not the URL: popup mode opens at the bare
    // base URL (no query string), so the SDK delivers brandName via the
    // AUTH_INIT postMessage. State is the one place both transports converge —
    // applyDevCredentialsConfig deposits it there in the same batch that sets
    // clientId. Reading the URL here would silently drop the popup case.
    const brandRequest = fetchOemBrand(clientId, brandName);

    // With a cached brand already painted, auth never waits on console-api: the
    // live record lands whenever it answers. fetchOemBrand answers null both
    // when the console no longer has the brand (it clears the cache) and when
    // the lookup failed (it keeps the cache), so the cache says which: a brand
    // that's gone is dropped, a passing failure leaves the brand on screen.
    // Without a cached brand, the screen waits for it as before.
    if (cachedBrand) {
      void brandRequest.then((brand) => {
        if (!isStale()) {
          applyDevCredentialsConfig({ oemBrand: brand ?? readCachedBrand(clientId) });
        }
      });
    }

    // PROVISION_DEVELOPER_LICENSE writes to the user's developer license: a
    // new signer whose key goes to the redirect URI's origin, and that URI as
    // a redirect address. The app asking for it is checked like any login (a
    // license whose redirect URIs include this one, so who asked is on-chain),
    // and it must be the page that opened or embeds this one: opened from a
    // link, there's nobody to take the key, and Continue would only add
    // someone's redirect address to the user's license.
    const isProvisionFlow = entryState === UiStates.PROVISION_DEVELOPER_LICENSE;
    // An app DID (v2CarsGate: where the config is set) has no developer
    // license: its DID document is its registration instead. It may ask to
    // share cars (v2ShareRequest) or for a plain login (appDidSignIn), which
    // gets a sign-in code, never a dex token; anything else is refused with
    // nothing looked up. Its profile is read from the directory (appProfile.ts,
    // loaded only now): the redirectUri must be exactly one it published, as a
    // v1 license's must be one it names, and its name is the alias. A plain
    // login also needs the app's key (jkt); a share may carry one. The caller
    // check below still applies.
    const appDid = clientId.startsWith('did:');
    let alias: string;
    let isRegistered: boolean;
    let awaitedBrand: OemBrand | null;
    let appDidRefusal: AppDidRefusal | undefined;
    try {
      const [licenseData, brand, appCheck] = await Promise.all([
        appDid ? null : getDeveloperLicense(clientId),
        cachedBrand ? null : brandRequest,
        appDid ? checkAppDidRequest(clientId, redirectUri, entryState, jkt) : null,
      ]);
      awaitedBrand = brand;
      if (isStale()) return;
      // An app DID's alias is the name it published.
      alias = appCheck
        ? appCheck.ok
          ? appCheck.name
          : ''
        : await getLicenseAlias(licenseData, clientId);
      if (isStale()) return;
      if (appCheck && !appCheck.ok) appDidRefusal = appCheck.reason;
      isRegistered = appCheck
        ? appCheck.ok
        : await isValidDeveloperLicense(licenseData, redirectUri);
    } catch (error) {
      if (isStale()) return;
      console.error('Could not check the app’s developer license', error);
      captureException(error);
      // identity-api failed or timed out: say so rather than wait forever.
      applyDevCredentialsConfig({
        credentialsUnavailable: true,
        invalidCredentials: true,
        waitingForDevLicense: false,
      });
      return;
    }
    if (isStale()) return;

    // A popup's opener and an embedding page must be the app itself: answers
    // go to the redirect URI's origin, so any other page would be driving
    // the screens (or clicks) for an app it isn't. Provisioning included,
    // since its key goes to that origin.
    const appOrigin = originOf(redirectUri);
    const callers = [
      callerOriginRef.current,
      isEmbed() ? (getEmbedderOrigin() ?? 'unknown') : null,
      linkRequesterRef.current,
    ].filter((origin): origin is string => origin !== null);
    const unopenedProvision = isProvisionFlow && isStandalone();
    const fromApp = callers.every((origin) => origin === appOrigin) && !unopenedProvision;
    const isValid = isRegistered && fromApp;

    applyDevCredentialsConfig({
      devLicenseAlias: alias,
      ...(cachedBrand ? {} : { oemBrand: awaitedBrand }),
      invalidCredentials: !isValid,
      untrustedCaller: !fromApp,
      credentialsUnavailable: false,
      appDidRefusal: appDidRefusal ?? null,
      waitingForDevLicense: false,
    });

    if (!isValid) {
      if (!fromApp) {
        reportRefusal('untrusted_caller', {
          clientId,
          appOrigin,
          callers: callers.join(', '),
          mode: unopenedProvision
            ? 'standalone'
            : isEmbed()
              ? 'embed'
              : linkRequesterRef.current
                ? 'link'
                : 'popup',
        });
      }
      console.error(
        fromApp
          ? 'Invalid client ID or redirect URI.'
          : unopenedProvision
            ? 'Developer license setup must be opened by the app, in a popup or an embed.'
            : `This page (${callers.join(', ')}) isn't the redirect URI's origin (${appOrigin}).`,
      );
      return;
    }

    startKernelSigner();
  };

  /**
   * /connect-node (connectNodePage.ts): the login's settings are its own, never
   * the address's, a window's that opened it or an earlier flow's. It signs in
   * as the dex client node-relay, whose one registered address is this origin,
   * and answers nobody. Off (v2CarsGate), it has no settings and signs in
   * nobody; App says so.
   */
  const setupConnectNodePage = () =>
    applyDevCredentialsConfig({
      waitingForParams: false,
      ...(connectNodeAllowed() && {
        clientId: NODE_RELAY_CLIENT_ID,
        redirectUri: window.location.origin,
        devLicenseAlias: 'DIMO',
        entryState: UiStates.CONNECT_NODE,
      }),
    });

  const setupPopupConfig = () => {
    if (isStandalone()) {
      applyDevCredentialsConfig({
        waitingForParams: false,
      });
    } else {
      // The settings come from the opener: the SDK sends AUTH_INIT only in
      // reply to READY, so announce it now, not on page load. initAuthProcess
      // calls this only once the URL turned out to carry no settings (no
      // network wait then), so an AUTH_INIT can't race a configuration that is
      // still loading. The retry effect below covers a lost READY.
      sendMessageToReferrer({ eventType: 'READY' });
    }
    // Note: the 'message' listener is attached synchronously at mount (see the
    // mount effect below), NOT here — registering it here ran only after the
    // awaited config resolution in initAuthProcess, so a fast AUTH_INIT could
    // land before the listener existed and be dropped, hanging the popup.
  };

  // Always-latest handler behind a stable ref so the mount effect can attach a
  // single listener whose identity never changes (the previous code added one
  // closure and removed a different per-render closure, so it never detached).
  const handleAuthInitMessageRef = useRef(handleAuthInitMessage);
  handleAuthInitMessageRef.current = handleAuthInitMessage;

  // Monotonic counter so an in-flight validateCredentials run can detect it has
  // been superseded by a newer clientId and stop writing stale state.
  const validateSeqRef = useRef(0);
  // The origin of the accepted AUTH_INIT: the only one later messages may come from.
  const callerOriginRef = useRef<string | null>(null);
  // The referrer's origin ('unknown' without one) when a link or configCID
  // asks for a transaction or a signature: it must be the app's (linkRequester).
  const linkRequesterRef = useRef<string | null>(null);

  const initAuthProcess = async () => {
    const isProcessedByConfigId = await processConfigByConfigId();
    const isProcessedByCID = await processConfigByCID();
    const isProcessedByUrl = parseUrlParams();
    const isConfiguredByUrl =
      isProcessedByCID || isProcessedByUrl || isProcessedByConfigId;

    // Recovering config from state for social sign-in
    parseStateFromUrl();

    if (!isConfiguredByUrl) {
      setupPopupConfig();
    }
  };

  useEffect(() => {
    if (onConnectNodePage()) {
      setupConnectNodePage();
      return;
    }
    // Attach the AUTH_INIT listener BEFORE kicking off any awaited config work,
    // so a fast AUTH_INIT can never land in the gap. The listener identity is
    // stable (delegates to the ref), so its cleanup reliably removes it.
    const onMessage = (event: MessageEvent) => handleAuthInitMessageRef.current(event);
    if (!isStandalone()) {
      window.addEventListener('message', onMessage);
    }
    void initAuthProcess();
    return () => window.removeEventListener('message', onMessage);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Handshake fallback: while still waiting for params (popup/embed only),
  // re-announce READY on an interval until the SDK responds or we hit the cap.
  // This is what breaks the intermittent "stuck on Waiting for credentials…"
  // deadlock when the initial AUTH_INIT is missed.
  useEffect(() => {
    if (isStandalone() || !waitingForParams || onConnectNodePage()) return;
    let attempts = 0;
    const id = setInterval(() => {
      attempts += 1;
      sendMessageToReferrer({ eventType: 'READY' });
      if (attempts >= HANDSHAKE_RETRY_LIMIT) clearInterval(id);
    }, HANDSHAKE_RETRY_INTERVAL_MS);
    return () => clearInterval(id);
  }, [waitingForParams]);

  // An app DID is judged by the flow it asks for and the key it sends, so
  // it's checked again when either changes.
  const appDidRequest = clientId?.startsWith('did:') ? `${entryState} ${jkt}` : undefined;
  useEffect(() => {
    void validateCredentials();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clientId, redirectUri, appDidRequest]);

  useEffect(() => {
    setLoadingState({
      isLoading: waitingForParams || waitingForDevLicense,
      message: message('loading.waiting_for_credentials'),
    });
  }, [waitingForParams, waitingForDevLicense]);

  return (
    <DevCredentialsContext.Provider value={{ ...devCredentialsState, loadingState }}>
      {children}
    </DevCredentialsContext.Provider>
  );
};

export const useDevCredentials = <T extends AllParams>() => {
  const context = useContext(DevCredentialsContext);
  if (!context) {
    throw new Error('useDevCredentials must be used within a DevCredentialsProvider');
  }
  return context as T & { loadingState: LoadingState };
};
