import React, { type FC, useId } from 'react';

import { Trans, useT } from '../../i18n';
import { DIMO_PRIVACY_URL, DIMO_TERMS_URL } from '../Shared/LegalNotice';
import { Checkbox } from '../ui';

const link = (href: string) => (
  // eslint-disable-next-line jsx-a11y/anchor-has-content -- Trans fills the text
  <a
    href={href}
    target="_blank"
    rel="noopener noreferrer"
    className="text-ink underline underline-offset-2"
  />
);

/**
 * Asks for texts about the person's vehicles, in the words of the approved
 * campaign and with DIMO's own documents, whatever app opened the login: the
 * texts are DIMO's.
 */
export const SmsConsentBox: FC<{
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}> = ({ checked, onChange, disabled }) => {
  const t = useT();
  const id = useId();
  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-card bg-card px-4 py-3.5">
      <Checkbox
        className="mt-0.5"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-text`}
      />
      <span className="flex flex-col gap-1">
        <b id={`${id}-title`} className="text-body-sm font-semibold text-ink">
          {t('sms_consent.title')}
        </b>
        <span id={`${id}-text`} className="text-label font-normal text-muted">
          <Trans
            k="sms_consent.text"
            components={{
              termsLink: link(DIMO_TERMS_URL),
              privacyLink: link(DIMO_PRIVACY_URL),
            }}
          />
        </span>
      </span>
    </label>
  );
};
