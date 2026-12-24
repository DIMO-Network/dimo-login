import React from 'react';

import { useT, type TranslationKey } from '../../i18n';
import { formatWait } from '../../i18n/format';
import { ErrorBox } from '../ui';

/** What went wrong, then what to do about it. */
export type PhoneErrorCopy = [title: TranslationKey, next?: TranslationKey];

/** Why accounts sent no code. */
export const SEND_ERRORS = {
  locked: ['phone.error_locked', 'phone.error_locked_next'],
  refused: ['phone.error_refused', 'phone.error_refused_next'],
  off: ['phone.error_off', 'phone.error_off_next'],
} satisfies Record<string, PhoneErrorCopy>;

/** accounts names the wait with every lock; its longest common one, an hour, if it didn't. */
const DEFAULT_WAIT_S = 3_600;

export const PhoneErrorBox: React.FC<{
  copy: PhoneErrorCopy;
  /** How long a lock lasts. */
  retryAfterSeconds?: number;
}> = ({ copy: [title, next], retryAfterSeconds = DEFAULT_WAIT_S }) => {
  const t = useT();
  const time = formatWait(retryAfterSeconds);
  return <ErrorBox title={t(title, { time })}>{next && t(next, { time })}</ErrorBox>;
};
