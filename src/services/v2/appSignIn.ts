/**
 * appSignIn.ts
 *
 * The sign-in code an app DID gets once the person has signed in (LIWD, spec
 * §2 step 4). The person's DID and the signer of its #wallet key come from the
 * car context (cars.ts): the accounts v2 sign-in, which claims the DID first
 * when the account has none, and a TurnkeyWalletSigner over the same Turnkey
 * session, so nothing prompts again. The SDK's appSignInCode then asks dauth
 * for a /signin challenge for the app alone (audience [app], scope read, the
 * app's jkt), has the wallet sign it, and returns the code: the body of
 * /signin/token, base64url. Only the holder of the app's DPoP key can redeem
 * it, once, within the challenge's 5 minutes. Nothing goes to dex. Loaded with
 * the screens that use it, never the first one.
 */
import { appSignInCode } from '@dimo-network/transactions/accounts';

import { appDidsAllowed } from '../../utils/v2CarsGate';
import { fetchWithTimeout } from '../../utils/withTimeout';
import { v2Config, type V2User } from './accountsV2';
import { carsContext, CarsUnavailableError } from './cars';

/** dauth's challenge, as the car screens give each of their requests. */
const REQUEST_TIMEOUT_MS = 30_000;

/**
 * A sign-in code for the app DID `app`, bound to its key `jkt`, signed by the
 * person's wallet. Throws CarsUnavailableError where app DIDs aren't allowed
 * (appDidsAllowed) or accounts v2 can't serve the account, and what
 * appSignInCode throws: UsageError `jkt_invalid` before any request,
 * SigninError when dauth refuses (an app DID it doesn't take, for one),
 * NetworkError.
 */
export const signInCodeForApp = async (
  user: V2User,
  { app, jkt }: { app: string; jkt: string },
): Promise<string> => {
  if (!appDidsAllowed()) throw new CarsUnavailableError('not_allowed');
  const { person, wallet } = await carsContext(user);
  return appSignInCode({
    dauthUrl: v2Config().dauthUrl,
    did: person,
    signer: wallet,
    fragment: 'wallet',
    app,
    jkt,
    fetchImpl: (input, init) => fetchWithTimeout(input, init, REQUEST_TIMEOUT_MS),
  });
};
