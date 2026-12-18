/**
 * The contract with @dimo-network/login-with-dimo, as docs/flows.md states it:
 * how each transport tells the app (the part before "Signing in"), the
 * messages it posts and the error strings it sends. Moving the login to
 * accounts v2 must not change it by a byte; the screens' own descriptions may.
 */
import { createHash } from 'crypto';
import { readdirSync, readFileSync, statSync } from 'fs';
import { join } from 'path';

const ROOT = join(__dirname, '..', '..');
const flows = readFileSync(join(ROOT, 'docs', 'flows.md'), 'utf8');

const unique = (values: string[]) => [...new Set(values)].sort();
const errorStrings = (doc: string) =>
  unique([...doc.matchAll(/error: '[^']*'/g)].map((match) => match[0]));
const messageNames = (doc: string) =>
  unique(
    [
      ...doc.matchAll(
        /`([A-Za-z]+Response|[A-Z_]+_DATA|DIMO_ERROR|READY|AUTH_INIT|logout|TRANSACTION_CANCELLED)`/g,
      ),
    ].map((match) => match[1]),
  );
const contract = (doc: string) =>
  JSON.stringify({
    preamble: doc.slice(0, doc.indexOf('\n## Signing in')),
    errors: errorStrings(doc),
    messages: messageNames(doc),
  });

/** The app's source, tests left out. */
const sources = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === '__tests__' ? [] : sources(path);
    return /\.tsx?$/.test(name) ? [readFileSync(path, 'utf8')] : [];
  });

describe('the login-with-dimo app contract', () => {
  it('is byte-identical to docs/flows.md before accounts v2 (af99603)', () => {
    // sha256 of the transports, messages and error strings as af99603 had them.
    expect(createHash('sha256').update(contract(flows)).digest('hex')).toBe(
      'd4d9cf2d6d88aa727781b3326e477e860e7c536f1938903123dcc19bfb824dba',
    );
    expect(errorStrings(flows)).toHaveLength(7);
    expect(messageNames(flows)).toHaveLength(9);
  });

  it('every error string it documents is still the one the code sends', () => {
    const code = sources(join(ROOT, 'src')).join('\n');
    for (const documented of errorStrings(flows)) {
      const text = documented.slice("error: '".length, -1);
      const sent = [`'${text}'`, `\`${text}\``].some((quoted) => code.includes(quoted));
      expect([documented, sent]).toEqual([documented, true]);
    }
    for (const name of messageNames(flows)) {
      expect([name, code.includes(`'${name}'`)]).toEqual([name, true]);
    }
  });
});
