/**
 * signInSteps.ts
 *
 * The wallet half of signing in: opening the Turnkey session, the kernel
 * signer, and the signed challenge that trades for a JWT. It pulls in the
 * wallet stack (viem, the transactions SDK, ZeroDev, Turnkey), so the app
 * imports it only through walletLoader, which loads it on demand. Nothing on
 * the first screen may import it statically.
 */

import { ApiKeyStamper } from '@turnkey/api-key-stamper';

import { generateChallenge, submitWeb3Challenge } from './authService';
import {
  getKernelSigner,
  getSmartContractAddress,
  getWalletAddress,
  initializePasskey,
  openApiKeySession,
  signChallenge,
} from './turnkeyService';
import { GenerateChallengeParams, SubmitChallengeParams } from '../models/web3';
import type { TStamper } from '../utils/authUtils';
import { reservedMessageKind } from '../utils/signMessageGuard';
import { getOAuthRedirectUri } from '../utils/authUrls';
import { isTokenExpired } from './tokenService';

export {
  createKernelSigner,
  createPasskey,
  getApiKeyStamper,
  getKernelSigner,
  getKeyPairStamper,
  getSessionKeyStamper,
  initializePasskey,
  passkeySessionEndsSoon,
  passkeyStamper,
  sealOtpCode,
  signRaw,
} from './turnkeyService';
export { generateP256KeyPair } from '@turnkey/crypto';
export {
  enrollPasskey,
  prepareEnrollment,
  type PreparedEnrollment,
} from './passkeyEnrollment';
export {
  addPasskey,
  conditionalMediationAvailable,
  ensureDeployed,
  passkeyAccount,
  readAccount,
  recordSignIn,
  signUpWithProvenCode,
  startPasskeySession,
} from './v2/accountSession';

/** The login's own client at dex, which Google and Apple sign-in use too. */
const LOGIN_CLIENT_ID = 'login-with-dimo';

/**
 * `passkeySub`: the API-key session a passkey opened (a passkey sign-in, or a
 * sign-up's, whose account has its new passkey). The key stays in memory, and
 * once the session lapses the passkey renews it (turnkeyService).
 */
async function initializeKernelClient(
  subOrganizationId: string,
  stamper: TStamper,
  passkeySub: string | null,
): Promise<{
  smartContractAddress: `0x${string}`;
  walletAddress: `0x${string}`;
  turnkeySessionExpiration: number;
}> {
  let expires: number;
  if (stamper instanceof ApiKeyStamper) {
    await openApiKeySession(subOrganizationId, stamper, passkeySub);
    expires = getKernelSigner().apiSessionClient.expires;
  } else {
    expires = await initializePasskey(subOrganizationId);
  }

  const smartContractAddress = getSmartContractAddress();
  const walletAddress = getWalletAddress();

  if (!smartContractAddress || !walletAddress) {
    throw new Error('Could not authenticate user, wallet address does not exist');
  }

  return { smartContractAddress, walletAddress, turnkeySessionExpiration: expires };
}

// Helper function to generate challenge and state
async function getChallenge({
  clientId,
  redirectUri,
  smartContractAddress,
  nonce,
}: {
  clientId: string | null;
  redirectUri: string;
  smartContractAddress: string;
  nonce?: string;
}): Promise<{ challenge: string; state: string }> {
  const generateChallengeParams: GenerateChallengeParams = {
    clientId,
    domain: redirectUri,
    scope: 'openid email',
    address: smartContractAddress,
    ...(nonce !== undefined && { nonce }),
  };

  const resp = await generateChallenge(generateChallengeParams);
  if (!resp.success) {
    throw new Error(resp.error);
  }

  return { challenge: resp.data.challenge, state: resp.data.state };
}

// Helper function to submit signed challenge and return access token
async function submitSignedChallenge({
  clientId,
  redirectUri,
  signature,
  state,
}: {
  clientId: string | null;
  redirectUri: string;
  signature: string;
  state: string;
}): Promise<string> {
  const web3ChallengeSubmission: SubmitChallengeParams = {
    clientId,
    state,
    domain: redirectUri,
    signature,
  };

  const jwtResponse = await submitWeb3Challenge(web3ChallengeSubmission);

  if (!jwtResponse.success) {
    throw new Error('Failed to submit web3 challenge');
  }

  return jwtResponse.data.access_token;
}

/**
 * A new session of the account already signed in here, whose `nonce` claim is
 * `nonce`: DIMO's relay connects a car only with one that names the DID asking
 * (nodeCars.ts). Signed by the wallet session that's open (validateSession
 * first), so nothing is shown and the page stays. The page's own session isn't
 * replaced.
 */
export async function sessionNaming({
  clientId,
  redirectUri,
  smartContractAddress,
  nonce,
}: {
  clientId: string;
  redirectUri: string;
  smartContractAddress: string;
  nonce: string;
}): Promise<string> {
  const { challenge, state } = await getChallenge({
    clientId,
    redirectUri,
    smartContractAddress,
    nonce,
  });
  // The wallet signs a sign-in here and nothing else, whoever answered.
  if (reservedMessageKind(challenge) !== 'sign_in') {
    throw new Error('The challenge isn’t a sign-in');
  }
  const signature = await signChallenge(challenge);
  if (!signature) throw new Error('Failed to sign challenge');
  return submitSignedChallenge({ clientId, redirectUri, signature, state });
}

/** Signs dex's challenge with the open session, for a token issued to `clientId`. */
async function tokenFor(
  clientId: string | null,
  redirectUri: string,
  smartContractAddress: string,
): Promise<string> {
  const { challenge, state } = await getChallenge({
    clientId,
    redirectUri,
    smartContractAddress,
  });

  const signature = await signChallenge(challenge);
  if (!signature) {
    throw new Error('Failed to sign challenge');
  }

  return submitSignedChallenge({ clientId, redirectUri, signature, state });
}

let loginToken: { address: string; token: string } | null = null;

/**
 * A DIMO token for the login itself, not for the app: DIMO's backend takes it
 * where an app's token, which the app holds too, would let the app act for the
 * person. It's kept in memory only and never handed to the app. Needs an open
 * wallet session (validateSession); signing takes no prompt then.
 */
export async function getLoginToken(): Promise<string> {
  const address = getSmartContractAddress();
  if (!address) throw new Error('No wallet session is open');
  if (loginToken?.address !== address || isTokenExpired(loginToken.token, 60)) {
    loginToken = {
      address,
      token: await tokenFor(LOGIN_CLIENT_ID, getOAuthRedirectUri(), address),
    };
  }
  return loginToken.token;
}

export async function authenticateUser(
  clientId: `0x${string}` | null,
  redirectUri: string,
  subOrganizationId: string | null,
  stamper: TStamper,
  { passkeySub = null }: { passkeySub?: string | null } = {},
) {
  if (!subOrganizationId) {
    throw new Error('Could not authenticate user, account not deployed');
  }
  const { smartContractAddress, walletAddress, turnkeySessionExpiration } =
    await initializeKernelClient(subOrganizationId, stamper, passkeySub);

  // An app DID gets no token: dex never sees a DID as a client. The Turnkey
  // session above is all its share and its sign-in code need (accounts v2,
  // then dauth: APP_SIGN_IN, ShareRequest).
  if (clientId?.startsWith('did:')) {
    return {
      accessToken: '',
      smartContractAddress,
      walletAddress,
      turnkeySessionExpiration,
    };
  }

  const accessToken = await tokenFor(clientId, redirectUri, smartContractAddress);

  return {
    accessToken,
    smartContractAddress,
    walletAddress,
    turnkeySessionExpiration,
  };
}
