import React from 'react';
import { ArrowTopRightOnSquareIcon } from '@heroicons/react/24/outline';

import { useT } from '../../i18n';
import { buttonClassName } from '../ui/Button';
import { cn } from '../ui/cn';

/**
 * Shown, embedded, in place of a step that signs (frameGuard): the step goes
 * on in a window of its own, from `url`, or, with no url, the app has to open
 * it in one. Rendered inside AppShell (App.tsx).
 */
export const OwnWindowNotice = ({ url }: { url: string | null }) => {
  const t = useT();
  return (
    <div className="flex flex-col items-start gap-2 py-4" role="alert">
      <span className="mb-1 flex size-12 items-center justify-center rounded-[14px] bg-card text-ink">
        <ArrowTopRightOnSquareIcon className="size-6" aria-hidden="true" />
      </span>
      <h1
        tabIndex={-1}
        data-screen-heading
        className="text-title text-ink outline-hidden"
      >
        {t('frame.own_window.title')}
      </h1>
      <p className="text-body-sm text-muted">
        {t(url ? 'frame.own_window.message' : 'frame.own_window.message_app')}
      </p>
      {url && (
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className={cn(buttonClassName('primary'), 'mt-3 w-full')}
        >
          {t('frame.own_window.open')}
        </a>
      )}
    </div>
  );
};
