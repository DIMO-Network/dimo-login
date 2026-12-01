import React, { useId } from 'react';
import { CheckCircleIcon, DocumentPlusIcon } from '@heroicons/react/24/outline';

import { useT, type Text } from '../../i18n';
import { ErrorMessage } from '../Shared/ErrorMessage';
import { Button, Dots } from '../ui';
import { cn } from '../ui/cn';

export type InsuranceImportStatus =
  | { kind: 'idle' }
  /** canopy-oracle is putting the documents in the glovebox; `slow` past a few minutes. */
  | { kind: 'importing'; slow?: boolean }
  | { kind: 'imported'; documents: number }
  /** `retryable`: the claim didn't reach the oracle and can be sent again for the same pull. */
  | { kind: 'failed'; message: Text; retryable?: boolean };

interface ImportInsuranceProps {
  /** OEM's Canopy link alias; `null` hides the entry point. */
  publicAlias: string | null;
  status: InsuranceImportStatus;
  onStart: () => void;
  onRetry: () => void;
}

// Entry point on the account consent screen: the user can pull their insurance
// card from their insurer via Canopy Connect. Canopy's script only loads once the
// user opts in (InsuranceImportView), so it never runs for users who don't.
// A card beside "About you", laid out like its access rows: icon tile, title,
// one line on what it means, then the action.
export const ImportInsurance: React.FC<ImportInsuranceProps> = ({
  publicAlias,
  status,
  onStart,
  onRetry,
}) => {
  const t = useT();
  const titleId = useId();
  if (!publicAlias) return null;

  const importing = status.kind === 'importing';
  const added = status.kind === 'imported' && status.documents > 0;
  const noPolicy = status.kind === 'imported' && status.documents === 0;
  const retryable = status.kind === 'failed' && status.retryable;

  let title = t('insurance.title');
  let body = t('insurance.body');
  if (importing) {
    title = t('insurance.importing.title');
    body = status.slow ? t('insurance.importing.slow') : t('insurance.importing.body');
  } else if (added) {
    title = t('insurance.imported.title');
    body = t('insurance.imported.body', { count: status.documents });
  } else if (noPolicy) {
    title = t('insurance.none.title');
    body = t('insurance.none.body');
  }

  let icon = <DocumentPlusIcon className="size-[18px]" aria-hidden="true" />;
  if (importing) icon = <Dots />;
  else if (added) icon = <CheckCircleIcon className="size-[18px]" aria-hidden="true" />;

  return (
    <section
      className="flex items-start gap-3 rounded-card bg-card px-4 py-3.5"
      aria-labelledby={titleId}
    >
      <span
        className={cn(
          'flex size-8 shrink-0 items-center justify-center rounded-control bg-sheet',
          added ? 'text-positive' : 'text-ink',
        )}
      >
        {icon}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        {/* Announces the import's progress as it changes. */}
        <div role="status" className="flex flex-col gap-0.5">
          <h2 id={titleId} className="text-body-sm font-medium text-ink">
            {title}
          </h2>
          <p className="text-label font-normal text-muted">{body}</p>
        </div>
        {status.kind === 'failed' && <ErrorMessage message={status.message} />}
        {!importing && !added && (
          <Button
            variant="secondary"
            size="sm"
            className="self-start"
            onClick={retryable ? onRetry : onStart}
          >
            {retryable ? t('common.try_again') : t('insurance.import')}
          </Button>
        )}
      </div>
    </section>
  );
};

export default ImportInsurance;
