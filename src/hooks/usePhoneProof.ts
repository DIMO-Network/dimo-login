import type { PhoneCodeProof } from '@dimo-network/transactions/accounts';

// A number proven on this page that no account has yet: the number, a token
// and the session's private key. Only ever here, in memory: never in storage,
// a URL, a message to the app or a report.
let current: PhoneCodeProof | null = null;

const phoneProof = {
  /** Keeps the proof while the person gives their email. The latest one wins. */
  hold: (proof: PhoneCodeProof): void => {
    current = proof;
  },
  held: (): PhoneCodeProof | null => current,
  drop: (): void => {
    current = null;
  },
};

/** The proven number waiting for an account to be attached to. */
export const usePhoneProof = () => phoneProof;
