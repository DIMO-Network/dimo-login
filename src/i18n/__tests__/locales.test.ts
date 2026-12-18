import en from '../locales/en';
import es from '../locales/es';
import ja from '../locales/ja';
import zhHans from '../locales/zh-Hans';
import zhHant from '../locales/zh-Hant';
import { formatDate, formatDecimal, formatList } from '../format';
import { normalizeLanguage, resolveLanguage, storeLanguage } from '../language';

const PLURAL = /_(zero|one|two|few|many|other)$/;
const baseKeys = (table: Record<string, string>) =>
  Array.from(new Set(Object.keys(table).map((k) => k.replace(PLURAL, '')))).sort();
const placeholders = (text: string) => (text.match(/\{\{\s*\w+\s*\}\}/g) ?? []).sort();
const tags = (text: string) => (text.match(/<\/?\w+>/g) ?? []).sort();
// The English form a translated key is checked against: the same key, or
// `_other` for a plural form English doesn't have (`_many`).
const englishFor = (key: string): string =>
  (en as Record<string, string>)[key] ??
  (en as Record<string, string>)[key.replace(PLURAL, '_other')];

const TRANSLATIONS = [
  ['ja', ja],
  ['es', es],
  ['zh-Hans', zhHans],
  ['zh-Hant', zhHant],
] as const;

describe('locales', () => {
  it.each(TRANSLATIONS)('%s has a string for every English key', (_, table) => {
    expect(baseKeys(table)).toEqual(baseKeys(en));
  });

  it('has the plural forms each language uses', () => {
    for (const [lang, table] of [['en', en], ...TRANSLATIONS] as const) {
      const categories = new Intl.PluralRules(lang).resolvedOptions().pluralCategories;
      const plurals = Object.keys(table).filter((k) => PLURAL.test(k));
      for (const key of plurals) {
        const base = key.replace(PLURAL, '');
        for (const category of categories) {
          expect(Object.keys(table)).toContain(`${base}_${category}`);
        }
      }
    }
  });

  it.each(TRANSLATIONS)('%s uses the same {{params}} and tags as English', (_, table) => {
    for (const [key, text] of Object.entries(table)) {
      const english = englishFor(key);
      expect([key, placeholders(text)]).toEqual([key, placeholders(english)]);
      expect([key, tags(text)]).toEqual([key, tags(english)]);
    }
  });

  it('formats dates and lists in Spanish', () => {
    const date = BigInt(Math.floor(Date.UTC(2027, 9, 27) / 1000));
    expect(formatDate(date, 'es')).toBe('27 oct 2027');
    expect(formatList(['eléctricos', 'híbridos'], 'es')).toBe('eléctricos y híbridos');
  });

  it('formats a decimal amount with every digit, grouped as each language groups', () => {
    expect(formatDecimal('1234.5', 'en')).toBe('1,234.5');
    expect(formatDecimal('99999.999999', 'en')).toBe('99,999.999999');
    expect(formatDecimal('0.000001', 'ja')).toBe('0.000001');
    expect(formatDecimal('1234.5', 'es')).toBe('1234,5');
    expect(formatDecimal('100000', 'es')).toBe('100.000');
    expect(formatDecimal('25', 'zh-Hant')).toBe('25');
  });
});

describe('language', () => {
  const setBrowser = (languages: string[], timeZone: string) => {
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue(languages);
    vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({
      timeZone,
    } as Intl.ResolvedDateTimeFormatOptions);
  };

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('reads common spellings of the supported languages', () => {
    expect(normalizeLanguage('ja-JP')).toBe('ja');
    expect(normalizeLanguage('JP')).toBe('ja');
    expect(normalizeLanguage('es-419')).toBe('es');
    expect(normalizeLanguage('ES_mx')).toBe('es');
    expect(normalizeLanguage('en_US')).toBe('en');
    expect(normalizeLanguage('fr')).toBeUndefined();
    expect(normalizeLanguage(undefined)).toBeUndefined();
  });

  it('shows Japanese to a Japanese browser and to someone in Japan', () => {
    setBrowser(['ja-JP', 'en-US'], 'America/Los_Angeles');
    expect(resolveLanguage({})).toBe('ja');
    setBrowser(['en-US'], 'Asia/Tokyo');
    expect(resolveLanguage({})).toBe('ja');
    setBrowser(['en-US'], 'Europe/London');
    expect(resolveLanguage({})).toBe('en');
  });

  it('shows Spanish to a browser that lists it, in the browser’s order', () => {
    setBrowser(['es-MX', 'en-US'], 'America/Mexico_City');
    expect(resolveLanguage({})).toBe('es');
    // English first is often just the browser's default.
    setBrowser(['en-US', 'es-US'], 'America/New_York');
    expect(resolveLanguage({})).toBe('es');
    setBrowser(['es-ES', 'ja-JP'], 'Asia/Tokyo');
    expect(resolveLanguage({})).toBe('es');
    setBrowser(['ja-JP', 'es-ES'], 'Europe/Madrid');
    expect(resolveLanguage({})).toBe('ja');
    // No time zone means Spanish: only the browser's languages do.
    setBrowser(['en-US'], 'Europe/Madrid');
    expect(resolveLanguage({})).toBe('en');
  });

  it('reads Chinese tags by script and region', () => {
    for (const tag of ['zh', 'zh-CN', 'zh_sg', 'zh-Hans', 'zh-Hans-CN']) {
      expect(normalizeLanguage(tag)).toBe('zh-Hans');
    }
    for (const tag of ['zh-TW', 'zh-hk', 'ZH_MO', 'zh-Hant', 'zh-Hant-TW']) {
      expect(normalizeLanguage(tag)).toBe('zh-Hant');
    }
  });

  it('shows Chinese by browser, then by time zone', () => {
    setBrowser(['zh-TW', 'en-US'], 'America/Los_Angeles');
    expect(resolveLanguage({})).toBe('zh-Hant');
    setBrowser(['en-US'], 'Asia/Shanghai');
    expect(resolveLanguage({})).toBe('zh-Hans');
    setBrowser(['en-US'], 'Asia/Taipei');
    expect(resolveLanguage({})).toBe('zh-Hant');
    setBrowser(['en-US'], 'Asia/Hong_Kong');
    expect(resolveLanguage({})).toBe('zh-Hant');
    expect(resolveLanguage({ configured: 'zh-TW' })).toBe('zh-Hant');
  });

  it('lets the app choose, and the user’s own pick win, per app', () => {
    setBrowser(['en-US'], 'Asia/Tokyo');
    expect(resolveLanguage({ configured: 'en' })).toBe('en');
    expect(resolveLanguage({ configured: 'es' })).toBe('es');
    expect(resolveLanguage({ configured: 'fr' })).toBe('ja');

    storeLanguage('0xApp', 'en');
    expect(resolveLanguage({ clientId: '0xapp', configured: 'ja' })).toBe('en');
    expect(resolveLanguage({ clientId: '0xOther', configured: 'ja' })).toBe('ja');
  });

  it('uses the pick for the app in the URL before the first paint', async () => {
    const { initialLanguage } = await import('..');
    setBrowser(['en-US'], 'Europe/London');
    storeLanguage('0xApp', 'ja');
    window.history.replaceState(null, '', '/?clientId=0xAPP');
    try {
      expect(initialLanguage()).toBe('ja');
    } finally {
      window.history.replaceState(null, '', '/');
    }
  });
});

describe('test setup', () => {
  it('fails on a key that has no copy instead of rendering the raw key', async () => {
    const { t } = await import('..');
    // @ts-expect-error -- a key that doesn't exist, on purpose
    expect(() => t('no.such.key')).toThrow('Missing translation: no.such.key');
  });
});
