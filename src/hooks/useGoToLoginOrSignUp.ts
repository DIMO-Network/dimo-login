import { useAuthContext } from '../context/AuthContext';
import { useUIManager } from '../context/UIManagerContext';
import { getRememberedAccounts } from '../services/accountStore';
import {
  ACCOUNT_HAS_DID,
  fetchUserDetails,
  providerAccountMoved,
} from '../services/accountsService';
import { UiStates } from '../enums';
import type { UserObject } from '../models/user';
import { normalizeEmail } from '../utils/emailUtils';
import { useSignUp } from './useSignUp';

/**
 * The account this device remembers for the email with its sub-org and a
 * passkey, as the passkey step signs it in; null when there is none. The
 * remembered list keeps emails lowercase.
 */
const rememberedWithPasskey = (email: string): UserObject | null => {
  const target = normalizeEmail(email).toLowerCase();
  const account = getRememberedAccounts(null).find((a) => a.email === target);
  if (!account?.subOrganizationId || account.hasPasskey !== true) return null;
  return {
    email,
    subOrganizationId: account.subOrganizationId,
    hasPasskey: true,
    walletAddress: account.walletAddress ?? null,
    smartContractAddress: account.smartContractAddress ?? null,
    emailVerified: true,
  };
};

export const useGoToLoginOrSignUp = () => {
  const { setUser } = useAuthContext();
  const { setUiState } = useUIManager();
  const signUp = useSignUp();

  // An account that moved to v2: one this device remembers with a passkey
  // signs in with it; otherwise the code screen signs it in with a v2 code (an
  // account with no sub-org yet is one).
  const toMovedAccount = (email: string) => {
    const remembered = rememberedWithPasskey(email);
    if (remembered) {
      setUser(remembered);
      return setUiState(UiStates.PASSKEY_LOGIN);
    }
    setUser((prev) => ({ ...prev, email, subOrganizationId: '' }));
    setUiState(UiStates.OTP_INPUT);
  };

  return async (email: string, proofToken?: string) => {
    const userAccount = await fetchUserDetails(email);
    // An account whose email was never verified has no trusted passkey yet:
    // it goes through sign-up again rather than passkey login.
    if (userAccount && userAccount.emailVerified !== false) {
      setUser(userAccount);
      return setUiState(UiStates.PASSKEY_LOGIN);
    }
    // v1 hides an account that moved (its lookup is a 404), as it does one
    // deleted elsewhere. Google/Apple only vouch for the email, and sign-up
    // would make a passkey before anything refuses it: accounts v2 says
    // whether it moved. When it can't say, a remembered passkey account is
    // taken to have moved; anything else signs up as before.
    if (!userAccount && proofToken) {
      const moved = await providerAccountMoved(proofToken);
      if (moved || (moved === null && rememberedWithPasskey(email))) {
        return toMovedAccount(email);
      }
    }
    // A provider token only creates a brand-new account (the server refuses
    // one for any existing record): an unverified one is finished with an
    // emailed code. Without a token, v1 refuses to register a moved account
    // (ACCOUNT_HAS_DID) before it sends or makes anything.
    try {
      await signUp.start(email, userAccount ? undefined : proofToken);
    } catch (err) {
      if (!(err instanceof Error && err.message === ACCOUNT_HAS_DID)) throw err;
      toMovedAccount(email);
    }
  };
};
