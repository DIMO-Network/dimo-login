import React, { FC, useEffect } from 'react';
import debounce from 'lodash/debounce';
import { FingerPrintIcon } from '@heroicons/react/24/outline';

import { useAuthContext } from '../../context/AuthContext';
import { UiStates } from '../../enums';
import { useUIManager } from '../../context/UIManagerContext';
import { message, useT } from '../../i18n';
import { ActionBar, Button, DoneHeader, Screen } from '../ui';

// The passkey chain (WebAuthn prompt → Turnkey → KernelSigner → bundler/RPC →
// challenge → JWT) has no internal timeout, and this component renders only a
// spinner. If the passkey sheet is dismissed without a clean reject, or the
// bundler/RPC stalls, the loader would otherwise spin forever. Cap it, and end
// it: a prompt approved later would sign in over whatever came after.
const PASSKEY_TIMEOUT_MS = 60_000;

// The account session module's errors, told by name: it loads lazily.
const named = (error: unknown, name: string) =>
  error instanceof Error && error.name === name;

/**
 * The passkey prompt opens by itself (Turnkey's STAMP_LOGIN against DIMO's
 * parent organization); this screen says what it's for. A passkey of another
 * account is refused.
 */
export const PasskeyLogin: FC<{ email?: string }> = ({ email }) => {
  const t = useT();
  const { completePasskeyLogin, user } = useAuthContext();
  const { setError, setUiState } = useUIManager();

  /** `leaving`: aborted once this screen is gone. */
  const handleLoginWithPasskey = async (leaving: AbortController) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        completePasskeyLogin(leaving.signal),
        new Promise<never>((_, reject) => {
          timer = setTimeout(
            () => reject(new DOMException('Passkey login timed out', 'TimeoutError')),
            PASSKEY_TIMEOUT_MS,
          );
        }),
      ]);
    } catch (err) {
      if (leaving.signal.aborted) return;
      // Timed out: the prompt may still be open.
      leaving.abort();
      // Every failure lands on the retry screen, which offers the passkey
      // again, an email code, or another account. A cancel or timeout needs
      // no explanation there; anything else says it failed.
      // By name: a DOMException isn't an Error everywhere.
      const cancelled = ['NotAllowedError', 'AbortError', 'TimeoutError'].includes(
        String((err as { name?: unknown } | null)?.name),
      );
      const accountEmail = user?.email || email || '';
      if (cancelled) setError(null);
      else if (named(err, 'PasskeyOtherAccountError') && accountEmail) {
        setError(message('signin.error.passkey_other_account', { email: accountEmail }));
      } else if (named(err, 'AccountNotDeployedError')) {
        setError(message('signin.error.not_ready'));
      } else if (named(err, 'AccountNeedsSupportError')) {
        // accounts' final 409: only support can sign this account in.
        setError(message('create.error_support'));
      } else setError(message('passkey.error'));
      setUiState(UiStates.PASSKEY_LOGIN_FAIL);
    } finally {
      clearTimeout(timer);
    }
  };

  useEffect(() => {
    // We need to debounce this call because for some reason this component gets un-mounted
    // Which then leads to a double passkey prompt.
    // The debounced function will be canceled when the component gets un-mounted the first time.
    const leaving = new AbortController();
    const callback = debounce(() => {
      void handleLoginWithPasskey(leaving);
    }, 1000);
    callback();
    return () => {
      callback.cancel();
      leaving.abort();
    };
    // eslint-disable-next-line
  }, []);

  return (
    <Screen
      actions={
        <ActionBar>
          <Button loading loadingLabel={t('passkey.waiting')} fullWidth>
            {t('passkey.cta')}
          </Button>
        </ActionBar>
      }
    >
      <DoneHeader
        tone="ink"
        icon={<FingerPrintIcon className="size-[26px]" />}
        title={t('passkey.title')}
      >
        {t('passkey.body', { email: user?.email || email || '' })}
      </DoneHeader>
    </Screen>
  );
};
