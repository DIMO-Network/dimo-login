import React, { useId, useState } from 'react';

import { useT } from '../../../i18n';
import { Button } from '../../ui';
import './carCopy';

/**
 * A sale's code, for the person to hand to the other party (the seller's
 * transfer code, the buyer's acceptance code): a figure named by its label,
 * shown whole and selectable, with Copy code where the browser allows it.
 * What copying did is said in a polite live region: Copied, or, when the
 * clipboard refuses, to select the code and copy it by hand.
 */
export const TransferCode = ({ label, code }: { label: string; code: string }) => {
  const t = useT();
  const labelId = useId();
  const [copy, setCopy] = useState<'copied' | 'failed' | null>(null);
  const write = () => {
    navigator.clipboard?.writeText(code).then(
      () => setCopy('copied'),
      () => setCopy('failed'),
    );
  };
  return (
    <figure
      aria-labelledby={labelId}
      className="m-0 flex flex-col items-start gap-2 rounded-card bg-card px-4 py-3.5"
    >
      <figcaption id={labelId} className="text-label text-muted">
        {label}
      </figcaption>
      <p className="select-all font-mono text-body-sm text-ink wrap-anywhere">{code}</p>
      {typeof navigator.clipboard?.writeText === 'function' && (
        <Button variant="secondary" size="sm" onClick={write}>
          {copy === 'copied' ? t('cars.copied') : t('cars.copy_code')}
        </Button>
      )}
      <p role="status" aria-live="polite" className="text-label font-normal text-muted">
        {copy === 'copied' && <span className="sr-only">{t('cars.copied')}</span>}
        {copy === 'failed' && t('cars.copy_failed')}
      </p>
    </figure>
  );
};

export default TransferCode;
