import React from 'react';

import { useAuthContext } from '../../context/AuthContext';
import { useT } from '../../i18n';
import '../../i18n/cars';
import { Button, Notice } from '../ui';

/** The lists couldn't be read: try again, or sign in again when that's why. */
export const LoadProblem = ({
  signedOut,
  onRetry,
}: {
  signedOut: boolean;
  onRetry: () => void;
}) => {
  const t = useT();
  const { switchAccount } = useAuthContext();
  return (
    <Notice
      tone="warning"
      role="alert"
      title={t(signedOut ? 'connect_node.signed_out' : 'connect_node.load_error')}
    >
      {!signedOut && <p>{t('share.load_error.body')}</p>}
      <Button
        variant="secondary"
        size="sm"
        className="mt-2"
        onClick={signedOut ? switchAccount : onRetry}
      >
        {t(signedOut ? 'connect_node.sign_in_again' : 'common.try_again')}
      </Button>
    </Notice>
  );
};
