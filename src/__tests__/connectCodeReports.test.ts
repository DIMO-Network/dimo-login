/**
 * A node's connect code (/connect-node) reaches no error report, though Sentry
 * records the page's address, its navigations and its requests. On its own: the
 * fetch Sentry wraps is the one it finds at its first start.
 */
import * as Sentry from '@sentry/react';

import { sentryOptions } from '../sentryOptions';
import { connectLink, takeConnectLink } from '../utils/connectNodePage';

const CODE = 'Zk3-xP_0aB9dEfGhIjKlMn';

it('sends no connect code: not in the page’s address, a request’s or a navigation’s', async () => {
  // Sentry wraps only what reads as the browser's own fetch.
  const nativeFetch = Object.assign(async () => new Response('{}', { status: 200 }), {
    toString: () => 'function fetch() { [native code] }',
  });
  vi.stubGlobal('fetch', nativeFetch);
  // As index.tsx starts: the link leaves the address first.
  window.history.replaceState(null, '', `/connect-node?code=${CODE}&node=acme`);
  takeConnectLink();
  const envelopes: unknown[] = [];
  Sentry.init({
    ...sentryOptions,
    dsn: 'https://public@o0.ingest.sentry.io/0',
    transport: () => ({
      send: (envelope) => {
        envelopes.push(envelope);
        return Promise.resolve({});
      },
      flush: () => Promise.resolve(true),
    }),
  });

  await fetch(`https://node-relay.example/v1/nodes/acme?code=${CODE}`);
  window.history.pushState(null, '', '/connect-node#x');
  Sentry.captureException(new Error('after'));
  await Sentry.flush(1000);
  await Sentry.close();
  vi.unstubAllGlobals();

  const sent = JSON.stringify(envelopes);
  // They are recorded, so the code's absence means something.
  expect(sent).toContain('node-relay.example/v1/nodes/acme?code=[Filtered]');
  expect(sent).toContain('"category":"navigation"');
  expect(sent).not.toContain(CODE);
  expect(connectLink()).toEqual({ node: 'acme', code: CODE });
});
