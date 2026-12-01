import { useAuthContext } from '../context/AuthContext';
import { useUIManager } from '../context/UIManagerContext';
import { ACCOUNT_HAS_DID, fetchUserDetails } from '../services/accountsService';
import { UiStates } from '../enums';
import { useSignUp } from './useSignUp';

export const useGoToLoginOrSignUp = () => {
  const { setUser } = useAuthContext();
  const { setUiState } = useUIManager();
  const signUp = useSignUp();

  return async (email: string, proofToken?: string) => {
    const userAccount = await fetchUserDetails(email);
    // An account whose email was never verified has no trusted passkey yet:
    // it goes through sign-up again rather than passkey login.
    if (userAccount && userAccount.emailVerified !== false) {
      setUser(userAccount);
      return setUiState(UiStates.PASSKEY_LOGIN);
    }
    // A provider token only creates a brand-new account (the server refuses
    // one for any existing record): an unverified one is finished with an
    // emailed code.
    try {
      await signUp.start(email, userAccount ? undefined : proofToken);
    } catch (err) {
      // v1 hides an account that moved to v2 (its lookup above is a 404), and
      // refuses to register it: the code screen signs it in with a v2 code (an
      // account with no sub-org yet is one).
      if (!(err instanceof Error && err.message === ACCOUNT_HAS_DID)) throw err;
      setUser((prev) => ({ ...prev, email, subOrganizationId: '' }));
      setUiState(UiStates.OTP_INPUT);
    }
  };
};
