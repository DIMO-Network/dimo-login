import { captureMessage } from '@sentry/react';

import { reportOnce } from '../reportOnce';

vi.mock('@sentry/react', () => ({ captureMessage: vi.fn() }));

it('reports each text once per page load, with the status only', () => {
  reportOnce('Turnkey refused a passkey sign-in', 400);
  reportOnce('Turnkey refused a passkey sign-in', 403);
  reportOnce('Code sign-in failed');
  reportOnce('Code sign-in failed', 503);

  expect(vi.mocked(captureMessage).mock.calls).toEqual([
    ['Turnkey refused a passkey sign-in', { level: 'error', extra: { status: 400 } }],
    ['Code sign-in failed', { level: 'error' }],
  ]);
});
