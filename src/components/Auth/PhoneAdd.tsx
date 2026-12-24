import React, { type FC, useState } from 'react';

import { useAuthContext } from '../../context/AuthContext';
import { snoozePhoneOffer } from '../../services/accountStore';
import { PhoneFinish } from './PhoneFinish';
import { PhoneProve } from './PhoneProve';

/**
 * Adds a phone number to the signed-in account, or not: its code proves it, so
 * a mistyped number is never saved, then PhoneFinish puts it on. With `phone`
 * it starts at that number's code. Offered right after a code sign-in, which
 * goes on whatever happens here (`onDone`).
 */
export const PhoneAdd: FC<{ phone?: string; onDone: () => void }> = ({
  phone,
  onDone,
}) => {
  const { user } = useAuthContext();
  const [proven, setProven] = useState(false);

  const notNow = () => {
    snoozePhoneOffer(user.subOrganizationId);
    onDone();
  };

  return proven ? (
    <PhoneFinish onDone={onDone} onNotNow={notNow} />
  ) : (
    <PhoneProve phone={phone} onProven={() => setProven(true)} onNotNow={notNow} />
  );
};
