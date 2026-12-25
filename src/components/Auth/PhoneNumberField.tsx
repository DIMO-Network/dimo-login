import React from 'react';

import { useT } from '../../i18n';
import type { PhoneCodeFailure } from '../../services/v2/phoneCode';
import { getKeyboardEventListener } from '../../utils/uiUtils';
import { TextField } from '../ui';

const FIELD_ERRORS = {
  number: 'phone.error_incomplete',
  country: 'phone.error_country',
} as const;

/** The number itself is the problem, so it's said on the field. */
export const isAboutNumber = (kind?: PhoneCodeFailure): kind is 'number' | 'country' =>
  kind === 'number' || kind === 'country';

/** For autofill's sake a US form, whatever the language on screen. */
const PLACEHOLDER = '(415) 555-0142';

/** A US or Canada number, to text a code to; `failure`: why the last one wasn't. */
export const PhoneNumberField: React.FC<
  Pick<React.ComponentProps<typeof TextField>, 'action' | 'autoFocus' | 'readOnly'> & {
    value: string;
    onValueChange: (value: string) => void;
    onEnter: () => void;
    failure?: PhoneCodeFailure;
  }
> = ({ onEnter, failure, ...field }) => {
  const t = useT();
  const error = isAboutNumber(failure) ? FIELD_ERRORS[failure] : undefined;
  return (
    <TextField
      label={t('phone.number_label')}
      lead="+1"
      type="tel"
      inputMode="tel"
      autoComplete="tel-national"
      placeholder={PLACEHOLDER}
      onKeyDown={getKeyboardEventListener('Enter', onEnter)}
      hint={error ? undefined : t('phone.us_ca_hint')}
      error={error && <span role="alert">{t(error)}</span>}
      {...field}
    />
  );
};
