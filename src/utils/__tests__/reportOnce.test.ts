import { captureMessage } from '@sentry/react';

import { reportOnce, resetReportOnce } from '../reportOnce';

vi.mock('@sentry/react', () => ({ captureMessage: vi.fn() }));

beforeEach(resetReportOnce);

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

it('reports a text again after a reset, as on a new page load', () => {
  reportOnce('Code send failed', 503);
  resetReportOnce();
  reportOnce('Code send failed', 502);

  expect(vi.mocked(captureMessage).mock.calls).toEqual([
    ['Code send failed', { level: 'error', extra: { status: 503 } }],
    ['Code send failed', { level: 'error', extra: { status: 502 } }],
  ]);
});
