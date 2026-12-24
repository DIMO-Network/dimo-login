import type { PhoneCodeProof } from '@dimo-network/transactions/accounts';

import { useAuthContext } from '../context/AuthContext';
import { useDevCredentials } from '../context/DevCredentialsContext';
import { markHasPhone } from '../services/accountStore';
import {
  attachProvenPhone,
  detachAccountPhone,
  type AttachAnswer,
  type AttachFlags,
} from '../services/v2/accountPhone';
import { usePhoneProof } from './usePhoneProof';

/**
 * The signed-in account's phone number: adding a proven one, or taking it off.
 * Either also records whether the account can sign in by text now, so the code
 * screen offers a text. Neither rejects.
 */
export const useAccountPhone = () => {
  const { user, setUser } = useAuthContext();
  const { clientId } = useDevCredentials();
  const phoneProof = usePhoneProof();
  const { subOrganizationId } = user;

  const record = (hasPhone: boolean) => {
    markHasPhone(clientId, user, hasPhone);
    setUser((current) =>
      current.subOrganizationId === subOrganizationId
        ? { ...current, hasPhone }
        : current,
    );
  };

  /** Adds the number, with the person's answers so far, while it is still the one held. */
  const attach = async (
    proof: PhoneCodeProof,
    flags: AttachFlags = {},
  ): Promise<AttachAnswer> => {
    const answer = await attachProvenPhone({
      ...flags,
      proof,
      subOrganizationId,
      stillHeld: () => phoneProof.held() === proof,
    });
    if (answer.kind === 'added') record(answer.hasPhone);
    return answer;
  };

  /** Takes the number off; false when it couldn't. */
  const detach = async (): Promise<boolean> => {
    const removed = await detachAccountPhone(subOrganizationId);
    if (removed) record(false);
    return removed;
  };

  return { attach, detach };
};
