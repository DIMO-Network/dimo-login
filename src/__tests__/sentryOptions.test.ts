import * as Sentry from '@sentry/react';
import type { BrowserOptions, Event } from '@sentry/react';

import { sentryOptions } from '../sentryOptions';
import { removeQueryParam } from '../utils/urlHelpers';

/** What Sentry hands its transport to send. */
type Envelope = Parameters<
  ReturnType<NonNullable<BrowserOptions['transport']>>['send']
>[0];

// The email, however it's encoded.
const HINTED_EMAIL = /jun(@|%40|%2540)example\.com/i;

/** Sentry as index.tsx starts it, sending to a transport the test reads. */
const startSentry = () => {
  const envelopes: Envelope[] = [];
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
  return envelopes;
};

const eventsIn = (envelopes: Envelope[]): Event[] =>
  envelopes.flatMap(([, items]) =>
    items
      .filter(([header]) => header.type === 'event')
      .map(([, payload]) => payload as Event),
  );

afterEach(() => Sentry.close());

// First in this file: Sentry warns through the console it found at its first start.
it('starts without a warning: every option it sets is one that Sentry reads', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  startSentry();
  expect(warn).not.toHaveBeenCalled();
  warn.mockRestore();
});

it('sends no loginHint in the URLs it records: the page’s, and a navigation’s from and to', async () => {
  // A redirect-mode page, as it loads.
  window.history.replaceState(
    null,
    '',
    '/?clientId=0xc&loginHint=jun%40example.com&altTitle=true',
  );
  const envelopes = startSentry();

  // An error before the login has read the hint, then one after it took the
  // hint out of the address bar (a navigation breadcrumb from the first URL).
  Sentry.captureException(new Error('before'));
  removeQueryParam('loginHint');
  Sentry.captureException(new Error('after'));
  await Sentry.flush(1000);

  const [before, after] = eventsIn(envelopes);
  // The URLs are collected, so the email's absence means something.
  expect(before.request?.url).toContain('clientId=0xc');
  const navigation = after.breadcrumbs?.find(({ category }) => category === 'navigation');
  expect(navigation?.data?.from).toContain('clientId=0xc');
  expect(navigation?.data?.to).toContain('clientId=0xc');

  expect(JSON.stringify(envelopes)).not.toMatch(HINTED_EMAIL);
});

it('hides both on every screen: what stands in an address, and who and which car it is about', async () => {
  const did = 'did:dimo:cccccccccccccccccccccccc';
  for (const page of ['/v1', '/connect-node']) {
    window.history.replaceState(null, '', page);
    const envelopes = startSentry();
    const query = 'code=one-time-code&state=flow-abcdef&vin=7SAYGDEE1SA000001&locale=ja';
    window.history.replaceState(null, '', `${page}?${query}`);
    window.history.replaceState(null, '', page);
    Sentry.addBreadcrumb({
      category: 'fetch',
      data: { url: 'https://oracle.example/v1/telemetry/184201/start' },
    });
    Sentry.captureException(new Error(`No car ${did}, {"tokenId":184201}`));
    await Sentry.flush(1000);

    const sent = JSON.stringify(envelopes);
    expect(sent).toContain('locale=ja');
    expect(sent).toContain('oracle.example/v1/telemetry/');
    expect(sent).not.toMatch(/one-time-code|flow-abcdef|7SAYGDEE1SA|cccccccc|184201/);
    await Sentry.close();
  }
});

it('sends no sign-in code, state or VIN in the URLs it records', async () => {
  window.history.replaceState(
    null,
    '',
    '/v1?code=one-time-code&state=%7B%22flowRef%22%3A%22abcdef%22%7D&locale=en-US',
  );
  const envelopes = startSentry();
  Sentry.captureException(new Error('on return'));
  window.history.replaceState(null, '', '/v1?vin=7SAYGDEE1SA000001&locale=en-US');
  window.history.replaceState(null, '', '/v1?vins=7SAYGDEE1SA000001&locale=en-US');
  Sentry.captureException(new Error('later'));
  await Sentry.flush(1000);

  const sent = JSON.stringify(envelopes);
  // The URLs are collected, so what's missing means something.
  expect(sent).toContain('locale=en-US');
  expect(sent).not.toMatch(/one-time-code|flowRef|7SAYGDEE1SA000001/);
});
