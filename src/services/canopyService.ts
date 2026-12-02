import type { CanopyConnectSdk, CanopyExitErrorCode } from '../models/canopy';
import { message, type Message, type TranslationKey } from '../i18n';
import { withTimeout } from '../utils/withTimeout';
import { isValidCanopyAlias } from './canopyAlias';

// Canopy requires loading the SDK from their CDN (no self-hosting, no SRI — they
// update it in place). It registers window.CanopyConnect. vercel.json's CSP
// allows this origin in script-src and the widget's (app.usecanopy.com) in frame-src.
export const CANOPY_SDK_URL = 'https://cdn.usecanopy.com/v2/canopy-connect.js';

// DIMO's Canopy link (https://app.usecanopy.com/c/digital-infrastructure-inc).
// Default outside prod so local/dev builds work without extra env config.
const CANOPY_DEFAULT_ALIAS = 'digital-infrastructure-inc';

const CANOPY_SDK_TIMEOUT_MS = 15_000;

let sdkPromise: Promise<CanopyConnectSdk> | undefined;

/**
 * Inject the Canopy Connect script once and resolve its global. Shared promise so
 * React StrictMode / multiple mounts never add the script twice. A failed load
 * removes its script and clears the promise, so a later attempt starts clean
 * instead of stacking script tags (a late copy could still run).
 */
export const loadCanopyConnect = (): Promise<CanopyConnectSdk> => {
  if (sdkPromise) return sdkPromise;
  if (window.CanopyConnect) {
    sdkPromise = Promise.resolve(window.CanopyConnect);
    return sdkPromise;
  }

  const script = document.createElement('script');
  const loading = new Promise<CanopyConnectSdk>((resolve, reject) => {
    script.src = CANOPY_SDK_URL;
    script.async = true;
    script.onload = () =>
      window.CanopyConnect
        ? resolve(window.CanopyConnect)
        : reject(new Error('Failed to load Canopy Connect'));
    script.onerror = () => reject(new Error('Failed to load Canopy Connect'));
    document.head.appendChild(script);
  });

  sdkPromise = withTimeout(loading, CANOPY_SDK_TIMEOUT_MS, 'Canopy Connect load').catch(
    (err) => {
      script.remove();
      sdkPromise = undefined;
      throw err;
    },
  );
  return sdkPromise;
};

/** The OEM brand fields that select a white-labeled Canopy link. */
export interface CanopyBrandHint {
  name?: string | null;
  canopyAlias?: string | null;
}

// REACT_APP_CANOPY_BRAND_ALIASES: JSON of brand name -> alias, matched
// case-insensitively, e.g. {"Toyota":"dimo-toyota"}. Interim until console-api
// serves `canopyAlias` on the brand record.
const brandAliasMap = (): Record<string, string> => {
  const raw = process.env.REACT_APP_CANOPY_BRAND_ALIASES;
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    return Object.fromEntries(
      Object.entries(parsed as Record<string, unknown>)
        .filter(([, alias]) => isValidCanopyAlias(alias))
        .map(([name, alias]) => [name.trim().toLowerCase(), alias as string]),
    );
  } catch {
    return {};
  }
};

/**
 * Canopy link alias (the part of the link URL after `/c/`), white-labeled per
 * OEM when possible: the brand record's `canopyAlias`, then the brand-name map,
 * then REACT_APP_CANOPY_PUBLIC_ALIAS, then (outside prod) DIMO's Canopy link.
 * `null` hides the insurance import entry point.
 */
export const getCanopyPublicAlias = (brand?: CanopyBrandHint | null): string | null => {
  if (isValidCanopyAlias(brand?.canopyAlias)) return brand!.canopyAlias!;
  const mapped = brand?.name
    ? brandAliasMap()[brand.name.trim().toLowerCase()]
    : undefined;
  if (mapped) return mapped;
  const configured = process.env.REACT_APP_CANOPY_PUBLIC_ALIAS?.trim();
  if (isValidCanopyAlias(configured)) return configured;
  return process.env.REACT_APP_ENVIRONMENT === 'prod' ? null : CANOPY_DEFAULT_ALIAS;
};

const EXIT_MESSAGES: Partial<Record<CanopyExitErrorCode, TranslationKey>> = {
  NOT_AUTHENTICATED: 'insurance.error.not_authenticated',
  INSUFFICIENT_CREDENTIALS: 'insurance.error.insufficient_credentials',
  IDENTITY_VERIFICATION_OPTIONS: 'insurance.error.identity_verification',
  IDENTITY_VERIFICATION: 'insurance.error.identity_verification',
  PROVIDER_ERROR: 'insurance.error.provider',
};

/** What to tell the user when Canopy exits with an error, in their language. */
export const canopyExitMessage = (code: CanopyExitErrorCode): Message =>
  message(EXIT_MESSAGES[code] ?? 'insurance.error.connect');
