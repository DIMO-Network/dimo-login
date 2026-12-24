/* eslint-disable import/first -- vi.mock calls must precede the imports they mock */
/**
 * What /connect-node lets reach Sentry, with the site's own options: no connect
 * code, no DID, no token id, and nothing of the relay's, the org host's or the
 * directory's paths, though Sentry notes every request, click and address by
 * itself. On its own: the fetch Sentry wraps is the one it finds at its first
 * start. The page is the real one over its test world.
 */
import React from 'react';
import * as Sentry from '@sentry/react';
import { fireEvent, render, screen, within } from '@testing-library/react';

vi.mock('../services/v2/cars', async (importOriginal) => ({
  CarsUnavailableError: (await importOriginal<typeof import('../services/v2/cars')>())
    .CarsUnavailableError,
  openContext: vi.fn(),
  identityFor: vi.fn(),
  emailSessionForCars: vi.fn(),
}));
vi.mock('../services/v2/accountsV2', () => ({
  v2Config: () => ({ directoryUrl: 'https://did.example' }),
}));
vi.mock('../services/walletLoader', () => ({ signInStepsWithSigner: vi.fn() }));
vi.hoisted(() => {
  process.env.REACT_APP_DIMO_IDENTITY_URL = 'https://identity.example/query';
});
const mockAuth = vi.hoisted(() => ({
  user: {
    subOrganizationId: 'sub-jun',
    smartContractAddress: '0x1111111111111111111111111111111111111111',
  },
  jwt: 'relay-jwt',
  validateSession: async () => true,
}));
vi.mock('../context/AuthContext', () => ({ useAuthContext: () => mockAuth }));
vi.mock('../context/UIManagerContext', () => ({
  useUIManager: () => ({ setUiState: () => {}, setBusy: () => {} }),
}));

import { ConnectNode } from '../components/ConnectNode/ConnectNode';
import {
  CODE,
  DIRECTORY,
  makeWorld,
  ORG_HOST,
  PERSON,
  RELAY,
  RELAY_DID,
} from '../components/ConnectNode/__tests__/world';
import { sentryOptions } from '../sentryOptions';
import { emailSessionForCars, identityFor, openContext } from '../services/v2/cars';
import { signInStepsWithSigner } from '../services/walletLoader';
import { takeConnectLink } from '../utils/connectNodePage';

// A token id that can't turn up by chance.
const TOKEN = 987654;

const envelopes: unknown[] = [];
let world: Awaited<ReturnType<typeof makeWorld>>;

beforeAll(async () => {
  Object.assign(process.env, {
    REACT_APP_NODE_RELAY_URL: RELAY,
    REACT_APP_ORG_HOST_URL: ORG_HOST,
    REACT_APP_DID_DIRECTORY_URL: ` ${DIRECTORY}/ `,
  });
  world = await makeWorld();
  world.vehicles[0].tokenId = TOKEN;
  // Sentry wraps only what reads as the browser's own fetch.
  const nativeFetch = Object.assign(
    ((input, init) => world.fetchImpl(input, init)) as typeof fetch,
    { toString: () => 'function fetch() { [native code] }' },
  );
  vi.stubGlobal('fetch', nativeFetch);
  // As index.tsx starts: the link leaves the address first.
  window.history.replaceState(null, '', `/connect-node#code=${CODE}&node=acme`);
  takeConnectLink();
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
});
beforeEach(() => {
  envelopes.length = 0;
  vi.mocked(emailSessionForCars).mockResolvedValue(true);
  vi.mocked(openContext).mockImplementation(async () => world.ctx);
  vi.mocked(identityFor).mockImplementation(async () => world.session);
  vi.mocked(signInStepsWithSigner).mockImplementation(async () => world as never);
});
afterAll(async () => {
  await Sentry.close();
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

const reported = async () => {
  await Sentry.flush(1000);
  return JSON.stringify(envelopes);
};

it('a connection and a stop, in full, with an error after', async () => {
  const view = render(<ConnectNode />);
  fireEvent.click(await screen.findByRole('radio', { name: /Ford/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Start sending' }));
  await screen.findByRole('heading', { name: 'Connected' });
  const [car] = [...world.logs.keys()];
  // Sold since: it goes by its token id on screen.
  world.vehicles.splice(0, 1);
  fireEvent.click(screen.getByRole('button', { name: 'Connected nodes' }));
  world.fail('org host DELETE network.dimo.delegation');
  fireEvent.click(
    await screen.findByRole('button', { name: `Stop sending the data of ID ${TOKEN}` }),
  );
  fireEvent.click(
    within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Stop sending' }),
  );
  await screen.findByRole('alert');
  console.warn('left', { car, tokenId: TOKEN }, `at ${RELAY}/v1/vehicles/${TOKEN}`);
  Sentry.captureException(
    new Error(
      `${car}: at ${DIRECTORY}/${car}/log/audit for ${encodeURIComponent(PERSON)}`,
    ),
    { extra: { car, body: JSON.stringify({ tokenId: TOKEN }) } },
  );
  view.unmount();

  const sent = await reported();
  // They are noted, so what's missing means something.
  for (const origin of [RELAY, ORG_HOST, DIRECTORY]) {
    expect(sent).toContain(`"url":"${origin}/[hidden]"`);
  }
  expect(sent).toContain('"category":"ui.click"');
  expect(sent).toContain('"category":"console"');
  expect(sent).toContain('Connect a node: stop failed');
  const bare = (did: string) => did.slice('did:dimo:'.length);
  for (const secret of [CODE, bare(car), bare(PERSON), bare(RELAY_DID), String(TOKEN)]) {
    expect(sent).not.toContain(secret);
  }
  expect(sent).not.toMatch(/did(:|%3A)dimo|\/v1\/|\/orgs\/|log\/audit/);
});

it('replay isn’t loaded, so its rates send nothing', () => {
  const client = Sentry.getClient()!;
  expect(client.getIntegrationByName('Replay')).toBeUndefined();
  expect(client.getIntegrationByName('BrowserTracing')).toBeUndefined();
});

it('a link opened on top of the page: Sentry notes that navigation before the page can clear it', async () => {
  const moved = new Promise((resolve) =>
    window.addEventListener('hashchange', resolve, { once: true }),
  );
  window.history.replaceState(null, '', '/connect-node');
  window.location.hash = `code=${CODE}&node=acme`;
  await moved;
  Sentry.captureException(new Error('after'));
  const sent = await reported();
  expect(sent).toContain('connect-node#code=[hidden]');
  expect(sent).not.toContain(CODE);
});
