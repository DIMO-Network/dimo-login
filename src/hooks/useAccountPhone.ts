import type { PhoneCodeProof } from '@dimo-network/transactions/accounts';

import { useAuthContext } from '../context/AuthContext';
import { useDevCredentials } from '../context/DevCredentialsContext';
import {
  clearWalletSession,
  getWalletSession,
  isKeySession,
  markHasPhone,
} from '../services/accountStore';
import {
  attachProvenPhone,
  detachAccountPhone,
  readAccountPhone,
  type AttachAnswer,
  type AttachFlags,
  type DetachAnswer,
} from '../services/v2/accountPhone';
import { signInStepsWithSigner } from '../services/walletLoader';
import { usePhoneProof } from './usePhoneProof';

/**
 * The signed-in account's phone number: reading it, adding a proven one, or
 * taking it off. Each also records whether the account can sign in by text now,
 * so the code screen offers a text. None of them rejects.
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

  const detach = async (): Promise<DetachAnswer> => {
    const answer = await detachAccountPhone(subOrganizationId);
    if (answer.kind === 'removed') record(false);
    return answer;
  };

  const read = async (): ReturnType<typeof readAccountPhone> => {
    const answer = await readAccountPhone();
    if (answer && answer !== 'signed_out' && answer.hasPhone !== user.hasPhone) {
      record(answer.hasPhone);
    }
    return answer;
  };

  /**
   * Ends a session that is refused though its time isn't up, so validateSession
   * opens another. A passkey's stays marked, and its passkey renews it.
   */
  const endSession = async (): Promise<void> => {
    if (isKeySession(getWalletSession(subOrganizationId))) {
      clearWalletSession(subOrganizationId);
    }
    (await signInStepsWithSigner()).getKernelSigner().resetClient();
  };

  return { read, attach, detach, endSession };
};
