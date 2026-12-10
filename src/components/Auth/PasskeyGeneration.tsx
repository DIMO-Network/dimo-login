import React, { type FC, useState } from 'react';
import { captureMessage } from '@sentry/react';
import { CheckIcon, KeyIcon } from '@heroicons/react/24/outline';

import { useAuthContext } from '../../context/AuthContext';
import { useUIManager } from '../../context/UIManagerContext';
import { ErrorMessage } from '../Shared/ErrorMessage';
import { LegalNotice } from '../Shared/LegalNotice';
import { useSignUp } from '../../hooks/useSignUp';
import { message, useT } from '../../i18n';
import { ActionBar, Button, DoneHeader, Screen } from '../ui';

/**
 * What Sentry gets of a failed sign-up: the error's name and accounts' code and
 * status, never the error itself, since the sign-up carries the code's proof.
 */
const reportSignUpFailure = (err: unknown) => {
  const { name, code, status } = (err ?? {}) as Record<string, unknown>;
  captureMessage('Sign-up failed', {
    level: 'error',
    extra: {
      error: typeof name === 'string' ? name : typeof err,
      ...(typeof code === 'string' && { code }),
      ...(typeof status === 'number' && { status }),
    },
  });
};

const BENEFITS = [
  'create.benefit_biometric',
  'create.benefit_nothing_to_remember',
  'create.benefit_phishing',
] as const;

/**
 * A new account: create its passkey, which is how it signs in from now on.
 * The email was proved on the way here (its code), and finishing sign-up is
 * useSignUp's job: this screen only asks for it.
 */
export const PasskeyGeneration: FC = () => {
  const t = useT();
  const { signUpDraft } = useAuthContext();
  const { finish } = useSignUp();
  const { setError, error, setBusy } = useUIManager();
  // Kept on this screen rather than the shared loader, which would unmount it
  // mid-creation.
  const [creating, setCreating] = useState(false);
  // No code can reach the email's account: only support can help, so there
  // is nothing left to try here.
  const [needsSupport, setNeedsSupport] = useState(false);

  if (!signUpDraft) return null;
  const { email } = signUpDraft;

  const handlePasskeyGeneration = async () => {
    try {
      setError(null);
      setCreating(true);
      setBusy(true);
      // Sign-up moves on by itself: signed in, or back to the code screen for
      // a new code when accounts no longer takes this one.
      await finish();
    } catch (err) {
      reportSignUpFailure(err);
      // No code reaches the email's account, or accounts can't pick or deploy
      // it (a final 409): only support can help.
      if (
        err instanceof Error &&
        ['SignUpNeedsSupportError', 'AccountNeedsSupportError'].includes(err.name)
      ) {
        setNeedsSupport(true);
        return;
      }
      // The account exists but isn't deployed yet: trying again deploys it.
      setError(
        err instanceof Error && err.name === 'AccountNotDeployedError'
          ? message('signin.error.not_ready')
          : message('create.error'),
      );
    } finally {
      setCreating(false);
      setBusy(false);
    }
  };

  const actions = needsSupport ? undefined : (
    <ActionBar hint={creating ? t('create.creating') : undefined}>
      <Button
        fullWidth
        onClick={handlePasskeyGeneration}
        loading={creating}
        loadingLabel={t('create.cta')}
      >
        {t('create.cta')}
      </Button>
    </ActionBar>
  );

  return (
    <Screen actions={actions}>
      <DoneHeader
        tone="ink"
        icon={<KeyIcon className="size-[26px]" />}
        title={t('create.title')}
      >
        {t('create.body')}
      </DoneHeader>
      {needsSupport ? (
        <ErrorMessage message={message('create.error_support')} />
      ) : (
        error && <ErrorMessage message={error} />
      )}
      <ul className="flex flex-col gap-2.5 rounded-card bg-card px-4 py-3.5">
        {BENEFITS.map((key) => (
          <li key={key} className="flex items-start gap-2.5 text-body-sm text-fg">
            <CheckIcon
              className="mt-0.5 size-4 shrink-0 text-positive"
              aria-hidden="true"
            />
            <span>{t(key)}</span>
          </li>
        ))}
      </ul>
      <p className="text-label font-normal text-muted">{email}</p>
      <LegalNotice />
    </Screen>
  );
};
