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

/**
 * A decimal string ("1234.5", as viem's formatUnits gives a token amount),
 * every digit kept and grouped as the language groups: "1,234.5" / "1234,5".
 * An amount someone approves is never rounded. Passed as a string, so it isn't
 * read as a float first, where the browser takes strings (all current ones do).
 */
export const formatDecimal = (value: string, lng?: string) =>
  new Intl.NumberFormat(locale(lng), { maximumFractionDigits: 20 }).format(
    value as Intl.StringNumericLiteral,
  );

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
