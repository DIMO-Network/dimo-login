import type { PhoneCodeProof } from '@dimo-network/transactions/accounts';

// A number proven on this page that no account has yet: the number, a token
// and the session's private key. Only ever here, in memory: never in storage,
// a URL, a message to the app or a report.
let current: PhoneCodeProof | null = null;

// Counts every start and every drop. A code belongs to the flow it was sent in,
// and only the flow under way can hold a number: an answer that comes after the
// person left, or started over, is nobody's. The code's ID can't tell that:
// the same number asked again within a minute gets the same one.
let flow = 0;

const phoneProof = {
  /** A code is being asked for: a new flow, holding nothing yet. */
  start: (): number => {
    current = null;
    flow += 1;
    return flow;
  },
  /** Whether nothing was started or dropped since this flow's start. */
  isCurrent: (started: number): boolean => started === flow,
  /** Keeps the proof for the email step; false, and not kept, when its flow is over. */
  hold: (started: number, proof: PhoneCodeProof): boolean => {
    if (started !== flow) return false;
    current = proof;
    return true;
  },
  held: (): PhoneCodeProof | null => current,
  /** Another sign-in, another account, or back to the start: this number is over. */
  drop: (): void => {
    current = null;
    flow += 1;
  },
};

/** The proven number waiting for an account to be attached to. */
export const usePhoneProof = () => phoneProof;
