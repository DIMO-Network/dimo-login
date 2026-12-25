import React, { type FC, useState } from 'react';

import { useT } from '../../i18n';
import { setSmsConsent, type SmsConsent } from '../../services/smsConsentService';
import { ActionBar, Button, DoneHeader, Notice, Screen } from '../ui';
import { SmsConsentBox } from './SmsConsentBox';

/**
 * The number is on the account. The one place the login asks about texts: right
 * after the number is proven, so a "yes" is always about a real one. The box
 * starts unticked and only a ticked one is saved. Nothing is asked of someone
 * who agreed before for this number, of a number that replied STOP, or when
 * nobody can tell (`consent` null) or the login may not ask.
 */
export const PhoneAdded: FC<{
  /** As it is shown. */
  phone: string;
  /** It was on another account until now. */
  moved: boolean;
  consent: SmsConsent | null;
  onDone: () => void;
}> = ({ phone, moved, consent: known, onDone }) => {
  const t = useT();
  const [consent, setConsent] = useState(known);
  const [ticked, setTicked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notSaved, setNotSaved] = useState(false);

  const goOn = async () => {
    if (!ticked) return onDone();
    setSaving(true);
    try {
      const saved = await setSmsConsent(true);
      if (saved.state === 'on') return onDone();
      setConsent(saved);
      // A STOP meanwhile says so itself.
      setNotSaved(saved.state !== 'stopped');
    } catch {
      setNotSaved(true);
    }
    // Texts aren't on. The number stays, and Continue now goes on without them.
    setTicked(false);
    setSaving(false);
  };

  const actions = (
    <ActionBar>
      <Button fullWidth onClick={goOn} loading={saving}>
        {t('common.continue')}
      </Button>
    </ActionBar>
  );

  return (
    <Screen actions={actions}>
      <DoneHeader title={t('phone.added_title')}>
        {t('phone.added_body', { phone })}
      </DoneHeader>
      {moved && <Notice>{t('phone.added_moved')}</Notice>}
      {notSaved && (
        <Notice tone="warning" role="alert">
          {t('sms_consent.not_saved')}
        </Notice>
      )}
      {consent?.state === 'on' && (
        <Notice tone="positive">{t('sms_consent.on', { phone })}</Notice>
      )}
      {consent?.state === 'stopped' && <Notice>{t('sms_consent.stopped')}</Notice>}
      {consent?.state === 'off' && consent.canAsk && (
        <SmsConsentBox checked={ticked} onChange={setTicked} disabled={saving} />
      )}
    </Screen>
  );
};
