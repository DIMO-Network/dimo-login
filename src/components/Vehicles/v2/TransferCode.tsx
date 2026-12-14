import React, { useState } from 'react';

import { useT } from '../../../i18n';
import { Button } from '../../ui';
import './carCopy';

/**
 * A sale's code, for the person to hand to the other party (the seller's
 * transfer code, the buyer's acceptance code): shown whole, selectable, with
 * Copy code where the browser allows it.
 */
export const TransferCode = ({ label, code }: { label: string; code: string }) => {
  const t = useT();
  const [copied, setCopied] = useState(false);
  const copy = () => {
    navigator.clipboard?.writeText(code).then(
      () => setCopied(true),
      () => undefined,
    );
  };
  return (
    <div className="flex flex-col items-start gap-2 rounded-card bg-card px-4 py-3.5">
      <p className="text-label text-muted">{label}</p>
      <p className="select-all font-mono text-body-sm text-ink wrap-anywhere">{code}</p>
      {typeof navigator.clipboard?.writeText === 'function' && (
        <Button variant="secondary" size="sm" onClick={copy}>
          {copied ? t('cars.copied') : t('cars.copy_code')}
        </Button>
      )}
    </div>
  );
};

export default TransferCode;
