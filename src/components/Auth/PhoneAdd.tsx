import React, { type FC, useState } from 'react';

import { useAuthContext } from '../../context/AuthContext';
import { snoozePhoneOffer } from '../../services/accountStore';
import { PhoneFinish } from './PhoneFinish';
import { PhoneLater } from './PhoneLater';
import { PhoneProve } from './PhoneProve';

/**
 * Adds a phone number to the signed-in account, or not: its code proves it, so
 * a mistyped number is never saved, then PhoneFinish puts it on. With `phone`
 * it starts at that number's code. Offered right after a code sign-in, which
 * goes on whatever happens here (`onDone`), and "Not now" snoozes the offer.
 * PHONE_NUMBER, where the person asked for it, says itself what "Not now" does,
 * and what follows a session that ended.
 */
export const PhoneAdd: FC<{
  phone?: string;
  /** The number takes the place of the account's own. */
  replace?: boolean;
  onDone: () => void;
  onNotNow?: () => void;
  onSignedOut?: () => void;
}> = ({ phone, replace, onDone, onNotNow, onSignedOut }) => {
  const { user } = useAuthContext();
  const [proven, setProven] = useState(false);
  const [ended, setEnded] = useState(false);

  const snooze = () => {
    snoozePhoneOffer(user.subOrganizationId);
    onDone();
  };
  const notNow = onNotNow ?? snooze;

  if (ended) return <PhoneLater onDone={onDone} />;
  return proven ? (
    <PhoneFinish
      asked
      replace={replace}
      onDone={onDone}
      onNotNow={notNow}
      onSignedOut={onSignedOut}
    />
  ) : (
    <PhoneProve
      phone={phone}
      onProven={() => setProven(true)}
      onNotNow={notNow}
      onSignedOut={onSignedOut ?? (() => setEnded(true))}
    />
  );
};
