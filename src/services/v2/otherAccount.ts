/**
 * otherAccount.ts
 *
 * A second account's sign-in, inside a flow: "move this car to my other
 * account" signs the person in to that account while the first stays signed
 * in. It is the same email-code flow (codeSignIn.ts) and the same accounts v2
 * sign-in (accountsV2.ts), but the result is returned, never stored: the
 * module-level session stamper, accountsV2's ready session, localStorage and
 * the cars context cache all stay the signed-in account's. The second
 * account's stamper and sessions live in the returned value, in memory, and
 * end when the caller drops it. carsContextFor (cars.ts) builds its context.
 */
import type { Session } from '@dimo-network/transactions/accounts';
import type { ApiKeyStamper } from '@turnkey/api-key-stamper';
import { jwtDecode } from 'jwt-decode';
import type { Hex } from 'viem';

import type { UserObject } from '../../models/user';
import type { SignInSteps } from '../walletLoader';
import { openV2SessionFor, type V2Unavailable, type V2User } from './accountsV2';
import { requestV2Code, v2CodeSession, type V2Code } from './codeSignIn';

/** Signing in to accounts v2 for a second account has no v1 to fall back to. */
const SIGN_IN_BUDGET_MS = 45_000;
const REQUEST_TIMEOUT_MS = 30_000;

/** A second account's sign-in: everything carsContextFor needs. In memory only. */
export type OtherAccountSession = {
  /** The Turnkey API-key stamper of this account's code session. */
  stamper: ApiKeyStamper;
  /** The account's accounts v2 (dauth) session. */
  session: Session;
  /** The account's sub-organization and wallet. */
  user: V2User & { walletAddress: Hex };
  /** The account's person DID. */
  person: string;
  /** When the Turnkey session ends (ms since the epoch). */
  expiresAt: number;
};

/** Why the second account can't be used: accounts v2 can't serve it (V2Unavailable's reason). */
export class OtherAccountError extends Error {
  readonly reason: V2Unavailable['reason'];
  constructor(reason: V2Unavailable['reason']) {
    super(`The other account is unavailable (${reason})`);
    this.name = 'OtherAccountError';
    this.reason = reason;
  }
}

/** Sends a sign-in code to the other account's email. */
export const requestOtherAccountCode = (
  email: string,
): Promise<{ codeId: string; encryptionTarget: string }> => requestV2Code(email, 'email');

/** Turnkey's session token ends at its `exp` (seconds); a token that says nothing is taken as an hour. */
const sessionEnd = (token: string): number => {
  try {
    const { exp } = jwtDecode<{ exp?: unknown }>(token);
    if (typeof exp === 'number') return exp * 1000;
  } catch {
    // Falls through.
  }
  return Date.now() + 3_600_000;
};

/**
 * Signs in to the other account with the code sent to `email`. Throws what
 * the code flow throws (V2CodeError, NoAccountForEmailError,
 * AccountNeedsSupportError), or OtherAccountError when accounts v2 can't
 * serve the account.
 */
export const signInOtherAccount = async (
  email: string,
  code: V2Code,
  steps: SignInSteps,
): Promise<OtherAccountSession> => {
  const { account, stamper, session } = await v2CodeSession(
    { email } as UserObject,
    code,
    steps,
  );
  const { subOrganizationId, walletAddress } = account;
  // The code flow's key-pair stamper is an ApiKeyStamper (getKeyPairStamper).
  const apiKeyStamper = stamper as unknown as ApiKeyStamper;
  const ready = await openV2SessionFor(
    apiKeyStamper,
    { subOrganizationId, walletAddress: walletAddress as Hex },
    { signInBudgetMs: SIGN_IN_BUDGET_MS, requestTimeoutMs: REQUEST_TIMEOUT_MS },
  );
  if (ready.kind !== 'ready') throw new OtherAccountError(ready.reason);
  return {
    stamper: apiKeyStamper,
    session: ready.session,
    user: { subOrganizationId, walletAddress: walletAddress as Hex },
    person: ready.session.did,
    expiresAt: sessionEnd(session.session),
  };
};
