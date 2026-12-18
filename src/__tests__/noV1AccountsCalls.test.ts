/**
 * The login calls only accounts v2. A source scan, comments left out: no
 * accounts v1 path (/account..., /auth/otp, /auth/email), no request built on
 * the v1 base URL except under /v2/, and none of the v1 passkey lookup, sign-up
 * or notice routes. Calls to other services (dex's /auth/web3, the identity
 * API, dimo-devices) are fine.
 */
import { readdirSync, readFileSync, statSync } from 'fs';
import { join, relative } from 'path';

const SRC = join(__dirname, '..');

const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === '__tests__' ? [] : files(path);
    return /\.tsx?$/.test(name) ? [path] : [];
  });

/** The code without its comments (line and block), so a comment may still name v1. */
const withoutComments = (source: string) =>
  source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');

const code = files(SRC).map((path) => ({
  path: relative(SRC, path),
  text: withoutComments(readFileSync(path, 'utf8')),
}));

describe('no request goes to a v1 accounts path', () => {
  it.each([
    ['an /account path', /['"`/]account(\/|['"`?$])/],
    ['the v1 code routes', /\/auth\/(otp|email)\b/],
    ['the v1 passkey lookup', /passkey-challenge|by-passkey/],
    ['the v1 sign-in notice', /sign-in-notice/],
    ['the v1 sign-up', /verify-email|account\/email/],
    ['Google/Apple’s v2 lookup, which accounts #76 doesn’t serve', /login\/provider/],
  ])('nothing names %s', (_, pattern) => {
    expect(code.filter(({ text }) => pattern.test(text)).map(({ path }) => path)).toEqual(
      [],
    );
  });

  it('the accounts base URL is used only for /v2 paths', () => {
    const uses = code.flatMap(({ path, text }) =>
      [...text.matchAll(/\$\{DIMO_ACCOUNTS_BASE_URL\}([^`]*)`/g)].map(
        (match) => `${path}: ${match[1]}`,
      ),
    );
    expect(uses.filter((use) => !/: (\/v2\/|\$\{path\})/.test(use))).toEqual([]);
  });

  it('there is no v1 accounts client left', () => {
    const paths = code.map(({ path }) => path);
    expect(paths).not.toContain(join('services', 'accountsService.ts'));
    expect(paths).not.toContain(join('services', 'passkeyLookup.ts'));
  });
});
