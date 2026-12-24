/* eslint-disable import/first -- vi.mock calls must precede the imports they mock */
/** How the page starts (index.tsx): the order matters for a connect link's code. */
const started = vi.hoisted(() => [] as string[]);
vi.mock('@sentry/react', () => ({
  init: () => started.push(window.location.href),
  ErrorBoundary: () => null,
}));
vi.mock('react-dom/client', () => ({
  default: { createRoot: () => ({ render: () => started.push('render') }) },
}));
vi.mock('../App', () => ({ default: () => null }));
vi.mock('../utils/chunkReload', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../utils/chunkReload')>()),
  reloadPage: vi.fn(),
}));

import { reloadPage } from '../utils/chunkReload';
import { connectLink } from '../utils/connectNodePage';

const CODE = 'Zk3-xP_0aB9dEfGhIjKlMn';

it('takes a connect link out of the address before Sentry starts, and takes the next one', async () => {
  window.history.replaceState(null, '', `/connect-node#code=${CODE}&node=acme`);
  await import('../index');
  expect(started).toEqual([`${window.location.origin}/connect-node`, 'render']);
  expect(connectLink()).toEqual({ node: 'acme', code: CODE });

  const changed = new Promise((resolve) =>
    window.addEventListener('hashchange', resolve, { once: true }),
  );
  window.location.hash = `code=${CODE}&node=other`;
  await changed;
  expect(connectLink()).toEqual({ node: 'other', code: CODE });
  expect(reloadPage).toHaveBeenCalledTimes(1);
});
