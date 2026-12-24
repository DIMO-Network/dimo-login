import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';

import en from '../locales/en';
import enCars from '../locales/en.cars';
import ja from '../locales/ja';

const SRC = resolve(import.meta.dirname, '../..');
const CARS = join(SRC, 'i18n/cars');

const withoutPlural = (key: string) => key.replace(/_(one|other)$/, '');
const onDemand = Object.keys(enCars).map(withoutPlural);

/**
 * The texts of en.cars.ts that code names: whole keys, and those a key put
 * together at run time (`car_delete.${what}`, 'car_delete.' + what) can become.
 */
const carTextsIn = (code: string): string[] =>
  [...code.matchAll(/['"`]([a-z_]+\.[\w.]*)(\$\{|['"`])/g)].flatMap(([, name, end]) =>
    onDemand.filter((key) =>
      end === '${' || name.endsWith('.') ? key.startsWith(name) : key === name,
    ),
  );

const importsCars = (file: string, code: string): boolean =>
  [...code.matchAll(/^import '(\.[^']*)';$/gm)].some(
    ([, path]) => resolve(dirname(file), path) === CARS,
  );

const sources = readdirSync(SRC, { recursive: true, encoding: 'utf8' })
  .filter((path) => /\.tsx?$/.test(path) && !/__tests__|^i18n\/locales/.test(path))
  .map((path) => join(SRC, path));

describe('the copy that loads with its screens', () => {
  it('is imported by every file that names one of its texts', () => {
    const named = sources.filter((file) => carTextsIn(readFileSync(file, 'utf8')).length);
    // The check itself still finds them.
    expect(named.length).toBeGreaterThan(3);
    const missing = named
      .filter((file) => !importsCars(file, readFileSync(file, 'utf8')))
      .map((file) => relative(SRC, file));
    expect(missing).toEqual([]);
  });

  it('has no text that is in en.ts too', () => {
    expect(Object.keys(enCars).filter((key) => key in en)).toEqual([]);
  });

  it('finds keys put together at run time', () => {
    expect(carTextsIn(`t(\`car_delete.\${mode}.title\`)`).length).toBeGreaterThan(1);
    expect(carTextsIn("t('car_delete.' + mode)").length).toBeGreaterThan(1);
    expect(carTextsIn("t('car_delete.title')")).toEqual(['car_delete.title']);
    expect(carTextsIn("t('car_delete.action')")).toEqual([]);
  });

  it('shows in English before another language has loaded, and in that one after', async () => {
    vi.resetModules();
    const { changeLanguage } = await import('..');
    const { i18n } = await import('../instance');
    const title = () => i18n.t('car_delete.title', { vehicle: 'Kia' });
    expect(i18n.exists('car_delete.title')).toBe(false);

    await import('../cars');
    const switching = changeLanguage('ja');
    expect(title()).toBe('Delete Kia');
    await switching;
    expect(title()).toBe(ja['car_delete.title'].replace('{{vehicle}}', 'Kia'));
    await changeLanguage('en');
    expect(title()).toBe('Delete Kia');
  });

  it('is there too when the language was chosen before the screen opened', async () => {
    vi.resetModules();
    const { changeLanguage } = await import('..');
    const { i18n } = await import('../instance');
    await changeLanguage('ja');
    await import('../cars');
    expect(i18n.t('car_delete.title', { vehicle: 'Kia' })).toContain('Kia');
    await changeLanguage('en');
    expect(i18n.t('car_delete.title', { vehicle: 'Kia' })).toBe('Delete Kia');
  });
});
