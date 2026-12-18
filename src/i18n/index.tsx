import React, { useCallback, useSyncExternalStore } from 'react';
import { i18n } from './instance';
import { initReactI18next, Trans as I18nTrans, useTranslation } from 'react-i18next';

import en from './locales/en';
import {
  DEFAULT_LANGUAGE,
  Language,
  resolveLanguage,
  SUPPORTED_LANGUAGES,
} from './language';
import type { Message, Text, TranslationKey, TranslationParams } from './types';

export type { Message, Text, TranslationKey, TranslationParams } from './types';
export * from './language';

// In redirect mode the URL names the app (whose remembered pick wins) and can
// name the language; reading them here avoids painting English first. The
// SDK's popup message and stored configurations arrive later and switch it
// through useLanguageSync.
export const initialLanguage = (): Language => {
  if (typeof window === 'undefined') return DEFAULT_LANGUAGE;
  const params = new URLSearchParams(window.location.search);
  return resolveLanguage({
    clientId: params.get('clientId'),
    configured: params.get('language'),
  });
};

const setDocumentLanguage = (language: string) => {
  if (typeof document !== 'undefined') document.documentElement.lang = language;
};

i18n.on('languageChanged', setDocumentLanguage);

void i18n.use(initReactI18next).init({
  resources: { en: { translation: en } },
  lng: DEFAULT_LANGUAGE,
  fallbackLng: DEFAULT_LANGUAGE,
  supportedLngs: [...SUPPORTED_LANGUAGES],
  // Keys are flat strings with dots in them, as in DIMO Driver.
  keySeparator: false,
  nsSeparator: false,
  // React escapes rendered text already.
  interpolation: { escapeValue: false },
  returnNull: false,
  react: { useSuspense: false },
  initAsync: false,
});

setDocumentLanguage(i18n.language);

type TFunction = (key: TranslationKey, params?: TranslationParams) => string;

// Keys are typed by TranslationKey here, not through i18next's own key typing.
const translate = (key: string, params?: TranslationParams, lng?: string): string =>
  i18n.t(key, { ...params, ...(lng && { lng }) });

/** Translates outside React (services, validations). Prefer useT in components. */
export const t: TFunction = (key, params) => translate(key, params);

/** A translator pinned to one language, e.g. to show the English contract. */
export const fixedT =
  (lng: Language): TFunction =>
  (key, params) =>
    translate(key, params, lng);

export const message = (key: TranslationKey, params?: TranslationParams): Message => ({
  key,
  params,
});

export const translateText = (
  text: Text | null | undefined,
  tFn: TFunction = t,
): string => {
  if (text === null || text === undefined) return '';
  return typeof text === 'string' ? text : tFn(text.key, text.params);
};

/** The translator for components; re-renders when the language changes. */
export const useT = (): TFunction => {
  const { t: reactT } = useTranslation();
  return useCallback(
    (key, params) =>
      (reactT as unknown as (k: string, o?: object) => string)(key, params),
    [reactT],
  );
};

export const useLanguage = (): Language => {
  // Subscribes to language changes; the value is read from the typed instance.
  useTranslation();
  return (i18n.resolvedLanguage ?? i18n.language ?? DEFAULT_LANGUAGE) as Language;
};

/** Renders copy with tags such as `<terms>…</terms>` filled by `components`. */
export const Trans = ({
  k,
  values,
  components,
}: {
  k: TranslationKey;
  values?: TranslationParams;
  components?: Record<string, React.ReactElement>;
}) => {
  const AnyTrans = I18nTrans as unknown as React.FC<Record<string, unknown>>;
  return <AnyTrans i18nKey={k} values={values} components={components} />;
};

/**
 * Adds English copy that loads with its screens instead of the first one
 * (locales/enCars.ts), beside en's: keys already there are kept.
 */
export const addEnglishCopy = (table: object): void => {
  i18n.addResourceBundle(DEFAULT_LANGUAGE, 'translation', table, true, false);
};

// English is bundled; the others are separate chunks fetched when chosen.
const LOADERS: Partial<Record<Language, () => Promise<{ default: object }>>> = {
  'es': () => import('./locales/es'),
  'ja': () => import('./locales/ja'),
  'zh-Hans': () => import('./locales/zh-Hans'),
  'zh-Hant': () => import('./locales/zh-Hant'),
};

// When each language's download started, while it's running.
const loadStartedAt = new Map<Language, number>();

/** Makes a language's copy available. English and loaded languages resolve at once. */
export const loadLanguage = async (language: Language): Promise<void> => {
  const load = LOADERS[language];
  if (!load || i18n.hasResourceBundle(language, 'translation')) return;
  if (!loadStartedAt.has(language)) loadStartedAt.set(language, Date.now());
  try {
    const { default: table } = await load();
    i18n.addResourceBundle(language, 'translation', table);
  } finally {
    loadStartedAt.delete(language);
  }
};

let latestChange = 0;

// The detected language's switch (its change number) while it's still pending.
let initialChange: number | undefined;
const initialListeners = new Set<() => void>();
const settleInitial = () => {
  if (initialChange === undefined) return;
  initialChange = undefined;
  initialListeners.forEach((listener) => listener());
};

/**
 * Loads the language, then switches to it. If it can't load, the current
 * language stays. Only the latest call switches: a slow load that finishes
 * after a later choice doesn't undo it.
 */
export const changeLanguage = async (language: Language): Promise<void> => {
  const change = ++latestChange;
  // A later choice (the app's settings, the switcher) replaces the detected one.
  if (initialChange !== undefined && change > initialChange) settleInitial();
  try {
    await loadLanguage(language);
  } catch (error) {
    console.error(`Could not load the "${language}" translations`, error);
    return;
  }
  if (change !== latestChange) return;
  if (i18n.resolvedLanguage !== language) await i18n.changeLanguage(language);
};

/**
 * How long the login waits for Spanish or Japanese copy before it shows the
 * current language instead. The switch still lands when the copy arrives.
 */
export const LANGUAGE_WAIT_MS = 3000;

/**
 * How much longer to wait for a language's copy: all of LANGUAGE_WAIT_MS if
 * its download hasn't started, what's left of it while the download runs, and
 * 0 once that's used up. So a download that started at boot isn't waited for
 * twice.
 */
export const languageWaitLeft = (language: Language): number => {
  const started = loadStartedAt.get(language);
  if (started === undefined) return LANGUAGE_WAIT_MS;
  return Math.max(0, LANGUAGE_WAIT_MS - (Date.now() - started));
};

/**
 * Switches to the language, and settles once it's shown or couldn't load, or
 * after timeoutMs, whichever comes first. A slower load still switches when
 * it finishes.
 */
export const whenLanguageReady = (language: Language, timeoutMs: number): Promise<void> =>
  new Promise((resolve) => {
    const timer = setTimeout(resolve, timeoutMs);
    void changeLanguage(language).finally(() => {
      clearTimeout(timer);
      resolve();
    });
  });

/**
 * Starts switching to the language detected at boot without holding the first
 * render, so READY goes out at once. Until that language is showing, can't
 * load, has been waited for LANGUAGE_WAIT_MS, or a later choice replaces it,
 * useInitialLanguagePending() is true and App shows a loading screen with no
 * text, so nothing appears in the wrong language first.
 */
export const startInitialLanguage = (language: Language): void => {
  const pending = !i18n.hasResourceBundle(language, 'translation');
  const settled = whenLanguageReady(language, LANGUAGE_WAIT_MS);
  if (!pending) return;
  // whenLanguageReady's changeLanguage call just took this number.
  initialChange = latestChange;
  void settled.finally(settleInitial);
};

const subscribeInitial = (listener: () => void) => {
  initialListeners.add(listener);
  return () => {
    initialListeners.delete(listener);
  };
};
const initialPendingSnapshot = () => initialChange !== undefined;

/** True while the language detected at boot is still loading (startInitialLanguage). */
export const useInitialLanguagePending = (): boolean =>
  useSyncExternalStore(subscribeInitial, initialPendingSnapshot);

export default i18n;
