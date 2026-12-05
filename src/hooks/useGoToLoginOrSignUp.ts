import { useAuthContext } from '../context/AuthContext';
import { useUIManager } from '../context/UIManagerContext';
import { getRememberedAccounts } from '../services/accountStore';
import { UiStates } from '../enums';
import type { UserObject } from '../models/user';
import { normalizeEmail } from '../utils/emailUtils';
import { canSignInWithPasskey } from '../utils/passkeySignIn';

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

/**
 * Where an email goes next (typed, chosen, or Google's or Apple's). There is no
 * lookup: an account this device remembers with a passkey signs in with it
 * (PASSKEY_LOGIN), where passkey sign-in is possible; any other email gets a
 * code (OTP_INPUT), which signs in an account it has and leads to sign-up
 * for one it hasn't.
 */
export const useGoToLoginOrSignUp = () => {
  const { setUser } = useAuthContext();
  const { setUiState } = useUIManager();

  return (email: string): void => {
    const remembered = canSignInWithPasskey() ? rememberedWithPasskey(email) : null;
    if (remembered) {
      setUser(remembered);
      return setUiState(UiStates.PASSKEY_LOGIN);
    }
    setUser({
      email,
      subOrganizationId: '',
      hasPasskey: false,
      walletAddress: null,
      smartContractAddress: null,
      emailVerified: false,
    });
    setUiState(UiStates.OTP_INPUT);
  };
};
