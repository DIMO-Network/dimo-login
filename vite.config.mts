import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

import { entryGuard, FIRST_SCREEN_FORBIDDEN } from './vite-plugins/entryGuard.mts';
import { fontPreload } from './vite-plugins/fontPreload.mts';

/**
 * The app reads its settings as `process.env.REACT_APP_*`, the Create React
 * App convention, and Vercel injects them (plus `REACT_APP_VERCEL_*`) under
 * that prefix. Each one set at build time is inlined; a name that isn't set
 * reads as undefined, as it did under CRA. Tests run in Node, where
 * `process.env` is real, so nothing is inlined there.
 *
 * Source maps are built only when SENTRY_AUTH_TOKEN is set, so the
 * `sentry:sourcemaps` step can upload them. They're built hidden (no
 * sourceMappingURL comment in the bundles) and that step deletes them after
 * the upload, so they reach Sentry and not the public, as the console does
 * (#313).
 *
 * NODE_ENV follows the command, as `react-scripts build` and `start` set it,
 * so a build in any `--mode` still ships React's production build. It's set on
 * process.env, not only defined: Vite reads it after this config to decide
 * isProduction, and @vitejs/plugin-react picks the JSX runtime from that. A
 * NODE_ENV=development left in the shell or in Vercel's settings would otherwise
 * emit jsxDEV calls against React's production build, which has no jsxDEV.
 */
export default defineConfig(({ command, mode }) => {
  const nodeEnv = command === 'build' ? 'production' : 'development';
  if (!process.env.VITEST) process.env.NODE_ENV = nodeEnv;
  const env = loadEnv(mode, process.cwd(), 'REACT_APP_');
  const inlined = Object.fromEntries(
    Object.entries(env).map(([key, value]) => [
      `process.env.${key}`,
      JSON.stringify(value),
    ]),
  );

  return {
    plugins: [
      react(),
      tailwindcss(),
      // The first screen's JavaScript: no wallet code, and a size budget. The
      // wallet chunk reports v2 send errors to Sentry, which puts Sentry's core
      // in a first-load chunk of its own: the same code, 0.4 KiB more gzipped.
      // Signing in an account that moved to v2, text-message codes and the
      // phone offer add 0.7 KiB (the email screen's routing, the v1 SMS send,
      // the offer's decision and the English copy; the v2 code and the phone
      // screen load only when used). v2 car details add 0.1 KiB, their English
      // copy alone (the add-a-vehicle screen loads only when shown). The
      // insurance import's copy (#320) adds about 1 KiB more: 174.4 KiB. Passkey
      // sign-in for moved accounts adds 1.2 KiB (the email field's passkey
      // autofill and its freshness checks, the shared passkey sign-in hook,
      // Google/Apple's moved-account check and their copy; the lookup module
      // still loads on demand): 175.6 KiB measured, so the budget is 176. v2
      // codes on Turnkey's current flow add 0.2 KiB to the 175.7 measured
      // before them (resuming a stored 'otp_session' and capping its expiry;
      // the sealing and signing load with the code and phone screens): 175.9 KiB.
      // Removing the feature flags (always on now) takes it to 175.6 KiB, and
      // every code sign-in on v2 (no v1 code path) to 175.3 KiB. Dropping the
      // passkey options quietly when accounts offers none (a 404): 175.4 KiB.
      // Every account call on accounts v2 (no lookup, no v1 client; passkey
      // sign-in, sign-up and the notice through the wallet chunk): 173.9 KiB.
      // The code screen telling an outage from a wrong code (its English
      // copy): 174.0 KiB. App DIDs' published profiles and sign-in codes add
      // 0.7 KiB to the 173.9 measured with SDK 0.9.0 (the config-only gate,
      // the jkt param, the refusal messages, the APP_SIGN_IN state and the
      // English copy; the profile check and the sign-in screen load on
      // demand): 174.6 KiB. Car delete adds 0.8 KiB, its English copy and the
      // car states' labels (the delete screen and its SDK calls load when it's
      // opened): 175.4 KiB. Signing in with a phone number adds 1.6 KiB to the
      // 171.7 measured before it with Vite 8.4 (its English copy is 0.3; the
      // rest is the link, whether to show it, ending a passkey sign-in with its
      // form, and the sign-in's last steps; the
      // number's field, the code screen and the SDK load once the phone is
      // chosen): 173.3 KiB, so the budget stays. Adding that number to the
      // account after the email adds 0.9 KiB, nearly all its English copy (its
      // screens and calls load on demand): 174.2 KiB. The page to change or
      // remove it adds 0.5 KiB, nearly all English copy too: 174.7 KiB.
      entryGuard({ forbidden: FIRST_SCREEN_FORBIDDEN, maxGzipKiB: 176 }),
      // The first screen uses Regular, Medium and Semibold; Bold isn't preloaded.
      fontPreload(/assets\/EuclidCircularA-(Regular|Medium|Semibold)-[\w-]+\.woff2$/),
    ],
    envPrefix: 'REACT_APP_',
    define: process.env.VITEST
      ? {}
      : {
          ...inlined,
          'process.env.NODE_ENV': JSON.stringify(nodeEnv),
          'process.env': '{}',
        },
    // The README names port 3000, so fail rather than move to another port when
    // it's taken.
    server: { port: 3000, strictPort: true },
    build: {
      outDir: 'build',
      sourcemap: process.env.SENTRY_AUTH_TOKEN ? 'hidden' : false,
    },
    test: {
      environment: 'jsdom',
      globals: true,
      setupFiles: ['src/setupTests.ts'],
      // As CRA's Jest config did (resetMocks): mocks are reset before each
      // test, so one test's mockResolvedValue can't satisfy the next.
      mockReset: true,
      // @uniswap/sdk-core's ESM build (pulled in by the transactions SDK) uses
      // extensionless imports that Node can't resolve, so Vite resolves them.
      server: { deps: { inline: ['@dimo-network/transactions', '@uniswap/sdk-core'] } },
    },
  };
});
