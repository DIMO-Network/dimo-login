import { useAuthContext } from '../../../context/AuthContext';
import { useUIManager } from '../../../context/UIManagerContext';
import { UiStates } from '../../../enums';
import { emailSessionForCars } from '../../../services/v2/cars';

/**
 * The check every car action (load, add, finish, share, revoke, try again)
 * runs before its first car call, as the signing screens run validateSession:
 * a passkey session that ends soon is renewed (one prompt), an email session
 * is opened again from its stored credential, or the person is sent to sign
 * in. Car calls also need SEND_MARGIN_MS left on an email session, which
 * validateSession doesn't ask of one: emailSessionForCars renews it, or the
 * person goes to the code step. False once the person was sent to sign in:
 * the action stops there, without an error. Throws what validateSession
 * throws (a passkey prompt dismissed, say).
 */
export const useCarSession = () => {
  const { user, validateSession } = useAuthContext();
  const { setUiState } = useUIManager();
  return async (): Promise<boolean> => {
    if (!(await validateSession())) return false;
    if (await emailSessionForCars(user.subOrganizationId)) return true;
    setUiState(UiStates.OTP_INPUT);
    return false;
  };
};
