import { i18n } from './instance';
import type { Language } from './language';

/**
 * Dates, lists and numbers in the language on screen. Display only: never
 * parse these strings back (dates for logic stay ISO or unix seconds).
 */
const INTL_LOCALES: Record<Language, string> = {
  'en': 'en-US',
  'ja': 'ja-JP',
  'es': 'es',
  'zh-Hans': 'zh-Hans-CN',
  'zh-Hant': 'zh-Hant-TW',
};

const locale = (lng?: string) => {
  const language = lng ?? i18n.resolvedLanguage ?? i18n.language ?? 'en';
  return INTL_LOCALES[language as Language] ?? INTL_LOCALES.en;
};

const toDate = (value: Date | string | number | bigint | BigInt): Date => {
  if (value instanceof Date) return value;
  if (typeof value === 'string') return new Date(value);
  // Unix seconds (bigint or number), as grants and expirations are stored.
  return new Date(Number(value.toString()) * 1000);
};

/** "Oct 27, 2027" / "2027年10月27日" / "27 oct 2027". */
export const formatDate = (
  value: Date | string | number | bigint | BigInt,
  lng?: string,
) => {
  const date = toDate(value);
  if (Number.isNaN(date.getTime())) return '';
  const language = locale(lng);
  return new Intl.DateTimeFormat(language, {
    year: 'numeric',
    month: language === 'ja-JP' ? 'long' : 'short',
    day: 'numeric',
  }).format(date);
};

/** Date and time in UTC, as the contract states them: "October 27, 2027 at 1:20 PM UTC". */
export const formatDateTimeUTC = (
  value: Date | string | number | bigint | BigInt,
  lng?: string,
) => {
  const date = toDate(value);
  if (Number.isNaN(date.getTime())) return '';
  return `${new Intl.DateTimeFormat(locale(lng), {
    dateStyle: 'long',
    timeStyle: 'short',
    timeZone: 'UTC',
  }).format(date)} UTC`;
};

/** "$8.99" / "US$8.99" / "8,99 US$": a price in its own currency. */
export const formatPrice = (value: number, currency: string, lng?: string) =>
  new Intl.NumberFormat(locale(lng), { style: 'currency', currency }).format(value);

/** "12 minutes" / "12 分" / "2 hours": how long until a lock ends, rounded up. */
export const formatWait = (seconds: number, lng?: string) => {
  const minutes = Math.max(1, Math.ceil(seconds / 60));
  const [value, unit] =
    minutes < 60 ? [minutes, 'minute'] : [Math.ceil(minutes / 60), 'hour'];
  return new Intl.NumberFormat(locale(lng), {
    style: 'unit',
    unit,
    unitDisplay: 'long',
  }).format(value);
};

/** "A, B and C" / "A、B、C" / "A, B y C". */
export const formatList = (items: string[], lng?: string) => {
  const ListFormat = (
    Intl as unknown as {
      ListFormat?: new (...args: unknown[]) => { format(items: string[]): string };
    }
  ).ListFormat;
  if (ListFormat) {
    return new ListFormat(locale(lng), { style: 'long', type: 'conjunction' }).format(
      items,
    );
  }
  return items.join(locale(lng) === 'ja-JP' ? '、' : ', ');
};
