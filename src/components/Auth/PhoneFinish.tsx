import React, { type FC, type ReactNode, useEffect, useRef, useState } from 'react';
import { ArrowsRightLeftIcon, DevicePhoneMobileIcon } from '@heroicons/react/24/outline';

import { useAuthContext } from '../../context/AuthContext';
import { useUIManager } from '../../context/UIManagerContext';
import { useAccountPhone } from '../../hooks/useAccountPhone';
import { usePhoneProof } from '../../hooks/usePhoneProof';
import { useStepHeading } from '../../hooks/useStepHeading';
import { message, useT } from '../../i18n';
import { smsConsent, type SmsConsent } from '../../services/smsConsentService';
import type { AttachFlags } from '../../services/v2/accountPhone';
import { formatUsPhone } from '../../utils/phoneNumber';
import { withTimeout } from '../../utils/withTimeout';
import { Loader } from '../Shared/Loader';
import { ActionBar, Button, DoneHeader, Screen } from '../ui';
import { PhoneAdded } from './PhoneAdded';
import { PhoneLater } from './PhoneLater';
import { PhoneProve } from './PhoneProve';
import { SupportLink } from './SupportLink';

/** How long "Number added" waits to know about texts. Past that nothing is asked. */
const CONSENT_WAIT_MS = 4_000;

type View =
  | { step: 'adding' }
  | { step: 'replace'; last2: string }
  | { step: 'move' }
  | { step: 'moved_today' }
  /** The number isn't on: its proof ran out, or it couldn't be added now. */
  | { step: 'again'; why: 'expired' | 'unavailable' }
  /** The session ended, so no new code could add it. */
  | { step: 'later' }
  /** Only support can put a number on this account. */
  | { step: 'support' }
  | { step: 'prove'; phone?: string }
  | { step: 'added'; moved: boolean; consent: SmsConsent | null };

const Question: FC<{
  title: string;
  body: string;
  icon?: typeof ArrowsRightLeftIcon;
  children: ReactNode;
}> = ({ title, body, icon: Icon = ArrowsRightLeftIcon, children }) => (
  <Screen actions={<ActionBar className="[&>div]:flex-col">{children}</ActionBar>}>
    <DoneHeader tone="ink" icon={<Icon className="size-[26px]" />} title={title}>
      {body}
    </DoneHeader>
  </Screen>
);

/**
 * Puts the number held (usePhoneProof) on the account that just signed in, asking
 * first when that takes it, or another number, away. Every end of it leads to
 * `onDone`, with the number forgotten: the person is signed in, and nothing
 * about the number keeps them from going on. An account that can't have a
 * number goes on at once, with nothing shown, unless they `asked` to add one.
 */
export const PhoneFinish: FC<{
  onDone: () => void;
  /** They'd rather not, where that differs. */
  onNotNow?: () => void;
  /** The session ended. Without it, the number can be added another time. */
  onSignedOut?: () => void;
  asked?: boolean;
  /** They asked to change the account's number, so losing the old one isn't asked about. */
  replace?: boolean;
}> = ({ onDone, onNotNow = onDone, onSignedOut, asked = false, replace = false }) => {
  const t = useT();
  const { setBusy } = useUIManager();
  const { forgetPhone } = useAuthContext();
  const { attach } = useAccountPhone();
  const phoneProof = usePhoneProof();
  const [view, setView] = useState<View>({ step: 'adding' });
  // Kept to name it: the proof is let go before the screen is.
  const [number, setNumber] = useState(() => phoneProof.held()?.phone ?? '');
  const [sending, setSending] = useState(false);
  // accounts asks one thing at a time, so each answer goes with the ones before it.
  const agreedFirst: AttachFlags = replace ? { replace } : {};
  const agreed = useRef(agreedFirst);
  // Only the latest request, of a screen still there, shows its answer.
  const latest = useRef(0);
  useStepHeading(view.step);
  const phone = formatUsPhone(number);

  const leave = (go: () => void) => () => {
    forgetPhone();
    go();
  };

  const signedOut = () => {
    if (onSignedOut) return leave(onSignedOut)();
    setView({ step: 'later' });
  };

  const add = async (more: AttachFlags = {}) => {
    latest.current += 1;
    const request = latest.current;
    const proof = phoneProof.held();
    if (!proof) return leave(onDone)();
    agreed.current = { ...agreed.current, ...more };
    setNumber(proof.phone);
    setSending(true);
    const answer = await attach(proof, agreed.current);
    const asks =
      answer.kind === 'has_other_phone' || answer.kind === 'on_another_account';
    // Answered for good: never sent again, whoever is signed in next.
    if (!asks && phoneProof.held() === proof) phoneProof.drop();
    if (request !== latest.current) return;
    const consent =
      answer.kind === 'added'
        ? await withTimeout(smsConsent(), CONSENT_WAIT_MS).catch(() => null)
        : null;
    if (request !== latest.current) return;
    setSending(false);
    switch (answer.kind) {
      case 'added':
        return setView({ step: 'added', moved: !!agreed.current.move, consent });
      case 'has_other_phone':
        return setView({ step: 'replace', last2: answer.last2 });
      case 'on_another_account':
        return setView({ step: 'move' });
      case 'moved_recently':
        return setView({ step: 'moved_today' });
      case 'expired':
      case 'unavailable':
        return setView({ step: 'again', why: answer.kind });
      case 'signed_out':
        return signedOut();
      case 'cannot_hold_phone':
        if (asked) return setView({ step: 'support' });
        return leave(onDone)();
      default:
        // dropped: nothing to say.
        return leave(onDone)();
    }
  };

  // After the code's screen, which shows Back again as it goes.
  useEffect(() => {
    if (!sending) return undefined;
    setBusy(true);
    return () => setBusy(false);
  }, [sending, setBusy]);

  useEffect(() => {
    void add();
    return () => {
      latest.current += 1;
    };
    // Once, for the number held as the screen opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const addProven = () => {
    // The answers were about the number before.
    agreed.current = agreedFirst;
    setView({ step: 'adding' });
    void add();
  };
  const anotherNumber = () => {
    phoneProof.drop();
    setView({ step: 'prove' });
  };

  const notNow = (
    <Button variant="ghost" fullWidth onClick={leave(onNotNow)} disabled={sending}>
      {t('phone.not_now')}
    </Button>
  );

  switch (view.step) {
    case 'adding':
      return <Loader message={message('phone.adding')} />;
    case 'added':
      return (
        <PhoneAdded
          phone={phone}
          moved={view.moved}
          consent={view.consent}
          onDone={leave(onDone)}
        />
      );
    case 'prove':
      return (
        <PhoneProve
          phone={view.phone}
          onProven={addProven}
          onNotNow={leave(onNotNow)}
          onSignedOut={signedOut}
        />
      );
    case 'later':
      return <PhoneLater onDone={leave(onDone)} />;
    case 'replace': {
      const { last2 } = view;
      return (
        <Question
          title={t('phone.replace_title')}
          body={t('phone.replace_body', { last2 })}
        >
          <Button fullWidth onClick={() => add({ replace: true })} loading={sending}>
            {t('phone.replace_use', { phone })}
          </Button>
          <Button
            variant="secondary"
            fullWidth
            onClick={leave(onDone)}
            disabled={sending}
          >
            {t('phone.replace_keep', { last2 })}
          </Button>
        </Question>
      );
    }
    case 'move':
      return (
        <Question title={t('phone.move_title')} body={t('phone.move_body', { phone })}>
          <Button fullWidth onClick={() => add({ move: true })} loading={sending}>
            {t('phone.move_yes')}
          </Button>
          <Button
            variant="secondary"
            fullWidth
            onClick={anotherNumber}
            disabled={sending}
          >
            {t('phone.change_number')}
          </Button>
          {notNow}
        </Question>
      );
    case 'moved_today':
      return (
        <Question
          title={t('phone.moved_today_title')}
          body={t('phone.moved_today_body', { phone })}
        >
          <Button fullWidth onClick={anotherNumber}>
            {t('phone.change_number')}
          </Button>
          {notNow}
        </Question>
      );
    case 'support':
      return (
        <Question
          icon={DevicePhoneMobileIcon}
          title={t('phone.unavailable_title')}
          body={t('otp.error.support_next')}
        >
          <SupportLink />
          {notNow}
        </Question>
      );
    case 'again':
      return (
        <Question
          icon={DevicePhoneMobileIcon}
          title={t(`phone.${view.why}_title`)}
          body={t(`phone.${view.why}_body`, { phone })}
        >
          <Button fullWidth onClick={() => setView({ step: 'prove', phone: number })}>
            {t('phone.send')}
          </Button>
          {notNow}
        </Question>
      );
  }
};
