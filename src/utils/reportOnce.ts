import { captureMessage } from '@sentry/react';

const reported = new Set<string>();

/**
 * Reports a sign-in failure to Sentry as `text`, once per page load for each
 * text, with the HTTP status when there was an answer. Never the error
 * itself: its message can quote an email, a token or a server's answer.
 */
export const reportOnce = (text: string, status?: number): void => {
  if (reported.has(text)) return;
  reported.add(text);
  captureMessage(text, {
    level: 'error',
    ...(status !== undefined && { extra: { status } }),
  });
};

/** Forgets what was reported, as a new page load does. For tests only. */
export const resetReportOnce = (): void => {
  reported.clear();
};
