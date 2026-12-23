import { useState } from 'react';

import {
  AllParams,
  CloudEventAgreement,
  SignMessageData,
  TransactionParams,
} from '../types';
import { useUIManager } from '../context/UIManagerContext';
import { useOracles } from '../context/OraclesContext';
import { UiStates } from '../enums';
import { setEmailRequest, setForceEmail } from '../stores/AuthStateStore';
import { normalizeEmailRequest } from '../utils/emailRequest';
import { normalizeLoginHint, normalizeLoginPrompt } from '../utils/loginPrompt';
import { parseBooleanParam } from '../utils/parseBooleanParam';
import { onConnectNodePage } from '../utils/connectNodePage';
import { normalizeLanguage } from '../i18n/language';
import { parseExpirationDate, getDefaultExpirationDate } from '../utils/dateUtils';
import { DOCUMENT_EVENT_TYPES } from '../enums/documentEventTypes';
import {
  normalizeResponseMode,
  setAppState,
  setResponseMode,
} from '../utils/messageHandler';

/**
 * Screens a sign-in leads to and goes on from, never a flow of their own: the
 * passkey offer (after an email-code sign-in) and the relay notice (during a
 * sign-up). As an app's entry state they'd lead nowhere after sign-in.
 */
const SIGN_IN_ONLY_STATES: ReadonlySet<UiStates> = new Set([
  UiStates.PASSKEY_OFFER,
  UiStates.PHONE_ADD,
  UiStates.SIGNUP_RELAY_NOTICE,
  UiStates.APP_SIGN_IN,
]);

// The SDK makes it from 16 random bytes; anything else isn't echoed back.
const DIMO_STATE_PATTERN = /^[A-Za-z0-9_-]{16,128}$/;

// cloudEvent arrives as an object (postMessage, OAuth state), as JSON encoded
// once more by the SDK (redirect), or as plain JSON in a hand-built link.
// A malformed value is dropped rather than crashing the page.
const parseCloudEvent = (
  value: unknown,
): CloudEventAgreement | CloudEventAgreement[] | undefined => {
  if (typeof value !== 'string') {
    return value as CloudEventAgreement | CloudEventAgreement[] | undefined;
  }
  for (const decode of [(v: string) => decodeURIComponent(v), (v: string) => v]) {
    try {
      return JSON.parse(decode(value));
    } catch {
      // try the next form
    }
  }
  console.error('Ignoring malformed cloudEvent param');
  return undefined;
};

// Only document requests the consent screen can name are signed (see
// toCloudEventAgreements). Say so, so an app doesn't assume it got the rest.
// Its module is loaded here, on demand: the sharing screens need it, the first
// screen doesn't.
const warnAboutUnsupportedCloudEvents = async (cloudEvent: unknown) => {
  const { toCloudEventAgreements } =
    await import('../services/vehicleDocumentAgreements');
  const requested = Array.isArray(cloudEvent) ? cloudEvent.length : 1;
  const dropped = requested - toCloudEventAgreements(cloudEvent).length;
  if (dropped > 0) {
    console.warn(
      `Ignoring ${dropped} cloudEvent request(s): only ${Object.values(
        DOCUMENT_EVENT_TYPES,
      ).join(', ')} with valid ids and no source are supported.`,
    );
  }
};

export const useParamsHandler = (DEFAULT_CONTEXT: AllParams) => {
  const [devCredentialsState, setDevCredentialsState] =
    useState<AllParams>(DEFAULT_CONTEXT);
  const { setUiState, setEntryState, setAltTitle } = useUIManager();
  const { setOnboardingEnabled } = useOracles();

  const specialSetters = {
    entryState: (value: unknown) => {
      if (typeof value !== 'string' || !(value in UiStates)) return;
      // Dropped like any unknown state: a screen only a sign-in leads to.
      if (SIGN_IN_ONLY_STATES.has(value as UiStates)) return;
      // DIMO's own page, by its path (where nothing an app sends is read): no
      // app's request can open it.
      if (value === UiStates.CONNECT_NODE && !onConnectNodePage()) return;
      setUiState(value as UiStates);
      setEntryState(value as UiStates);
      setDevCredentialsState((prev) => ({
        ...prev,
        entryState: value as UiStates,
      }));
    },
    forceEmail: (value: unknown) => {
      const forceEmail = parseBooleanParam(value);
      setForceEmail(forceEmail);
      setDevCredentialsState((prev) => ({
        ...prev,
        forceEmail,
      }));
    },
    // Unknown values are dropped: the app then gets the default (optional).
    emailRequest: (value: unknown) => {
      const emailRequest = normalizeEmailRequest(value);
      setEmailRequest(emailRequest);
      setDevCredentialsState((prev) => ({ ...prev, emailRequest }));
    },
    // Invalid values are ignored, keeping any earlier valid one.
    prompt: (value: unknown) => {
      const prompt = normalizeLoginPrompt(value);
      if (prompt === undefined) return;
      setDevCredentialsState((prev) => ({ ...prev, prompt }));
    },
    loginHint: (value: unknown) => {
      const loginHint = normalizeLoginHint(value);
      if (loginHint === undefined) return;
      setDevCredentialsState((prev) => ({ ...prev, loginHint }));
    },
    altTitle: (value: unknown) => {
      const altTitle = parseBooleanParam(value);
      setAltTitle(altTitle);
      setDevCredentialsState((prev) => ({
        ...prev,
        altTitle,
      }));
    },
    // Unsupported values are dropped, so the browser's language decides.
    language: (value: unknown) =>
      setDevCredentialsState((prev) => ({
        ...prev,
        language: normalizeLanguage(value),
      })),
    vehicles: (value: unknown) =>
      setDevCredentialsState((prev) => ({
        ...prev,
        vehicleTokenIds: Array.isArray(value) ? value : [value],
      })),
    vehicleMakes: (value: unknown) =>
      setDevCredentialsState((prev) => ({
        ...prev,
        vehicleMakes: Array.isArray(value) ? value : [value],
      })),
    powertrainTypes: (value: unknown) =>
      setDevCredentialsState((prev) => ({
        ...prev,
        powertrainTypes: Array.isArray(value) ? value : [value],
      })),
    expirationDate: (value: unknown) =>
      setDevCredentialsState((prev) => ({
        ...prev,
        expirationDate: value
          ? parseExpirationDate(String(value))
          : getDefaultExpirationDate(),
      })),
    region: (value: unknown) =>
      setDevCredentialsState((prev) => ({
        ...prev,
        region: String(value).toUpperCase(),
      })),
    onboarding: (value: unknown) => setOnboardingEnabled(Boolean(String(value).length)),
    transactionData: (value: unknown) =>
      setDevCredentialsState((prev) => ({
        ...prev,
        transactionData: (typeof value === 'string'
          ? JSON.parse(decodeURIComponent(value))
          : value) as TransactionParams,
      })),
    messageData: (value: unknown) =>
      setDevCredentialsState((prev) => ({
        ...prev,
        messageData: (typeof value === 'string'
          ? JSON.parse(decodeURIComponent(value))
          : value) as SignMessageData,
      })),
    dimoState: (value: unknown) => {
      if (typeof value !== 'string' || !DIMO_STATE_PATTERN.test(value)) return;
      setAppState(value);
      setDevCredentialsState((prev) => ({ ...prev, dimoState: value }));
    },
    // Only `query` and `fragment`; anything else keeps an earlier valid value.
    responseMode: (value: unknown) => {
      const responseMode = normalizeResponseMode(value);
      if (responseMode === undefined) return;
      setResponseMode(responseMode);
      setDevCredentialsState((prev) => ({ ...prev, responseMode }));
    },
    cloudEvent: (value: unknown) => {
      const cloudEvent = parseCloudEvent(value);
      if (!cloudEvent) return;
      warnAboutUnsupportedCloudEvents(cloudEvent).catch(() => {});
      setDevCredentialsState((prev) => ({ ...prev, cloudEvent }));
    },
    // A v2 share request. Anything but strings keeps an
    // earlier value; a repeated `abilities` param is one list.
    grantee: (value: unknown) => {
      if (typeof value !== 'string') return;
      setDevCredentialsState((prev) => ({ ...prev, grantee: value.trim() }));
    },
    abilities: (value: unknown) => {
      const list = [value].flat();
      if (!list.every((item) => typeof item === 'string')) return;
      setDevCredentialsState((prev) => ({ ...prev, abilities: list.join(',') }));
    },
    // Kept as sent, for validateCredentials to judge; not one string is ''.
    jkt: (value: unknown) =>
      setDevCredentialsState((prev) => ({
        ...prev,
        jkt: typeof value === 'string' ? value : '',
      })),
  };

  const applyDevCredentialsConfig = (config: Record<string, unknown>) => {
    Object.entries(config).forEach(([key, value]) => {
      // An incoming `undefined` means "not provided" by the SDK payload — never
      // write it, or it clobbers the defaults in DEFAULT_CONTEXT. (e.g. a missing
      // expirationDate would overwrite the 100-year default with undefined, which
      // the account SACD builder then feeds to `new Date()` → "Invalid Date".)
      if (value === undefined) return;
      if (key in specialSetters && specialSetters[key as keyof typeof specialSetters]) {
        specialSetters[key as keyof typeof specialSetters](value);
      } else {
        // Bail out when the value is unchanged so a re-delivered AUTH_INIT (or a
        // repeated message) doesn't fire a fresh setState per key and trigger a
        // full-tree re-render storm. Returning `prev` lets React skip the update.
        setDevCredentialsState((prev) =>
          (prev as unknown as Record<string, unknown>)[key] === value
            ? prev
            : { ...prev, [key]: value },
        );
      }
    });
  };

  return {
    devCredentialsState,
    applyDevCredentialsConfig,
  };
};
