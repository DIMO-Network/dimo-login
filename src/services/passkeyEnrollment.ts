/**
 * passkeyEnrollment.ts
 *
 * Adding a passkey after an email-code sign-in (PASSKEY_OFFER): the new
 * passkey's creation, stamped with the account's own email-code session, for
 * accounts v2 to forward to Turnkey and record (POST /v2/me/passkeys, with that
 * session's JWT). Part of the wallet chunk: reached through signInSteps
 * (walletLoader), never imported by the first screen. It imports nothing the
 * first screen loads, so the bundle's shared chunks stay as they are; the
 * caller reads the session and sends the request (passkeyOffer.ts decides
 * whether to offer at all).
 */
import type { StampedRequest } from '@dimo-network/transactions/accounts';
import { TurnkeyClient } from '@turnkey/http';

import {
  createPasskey,
  getKernelSigner,
  getSessionKeyStamper,
  type TurnkeySessionDataWithExpiry,
} from './turnkeyService';

// The name sign-up gives the account's passkeys on Turnkey.
const AUTHENTICATOR_NAME = 'DIMO PASSKEY';

export type PreparedEnrollment = {
  client: TurnkeyClient;
  /** The account's own Turnkey user, which the passkey is added to. */
  userId: string;
  subOrganizationId: string;
  /** The account's recorded passkeys, which this device must not make again. */
  excludeCredentialIds: string[];
  /** The code session's JWT, which authenticates the add to accounts. */
  session: string;
};

/**
 * Everything adding a passkey needs before the person's click, so the click
 * can open the passkey prompt at once: Safari opens it only while the click
 * is being handled. `session` must be the account's own (stored under its
 * sub-organization) live v2 code session: its key stamps, its JWT goes to
 * accounts.
 */
export const prepareEnrollment = async (
  session: TurnkeySessionDataWithExpiry | null,
  subOrganizationId: string,
  excludeCredentialIds: string[],
): Promise<PreparedEnrollment> => {
  // A v2 code's session holds its key and JWT; a passkey's is only a marker,
  // and an older login's v1 bundle has no JWT for accounts v2.
  if (
    !session ||
    session.sessionType !== 'otp_session' ||
    !(session.expiresAt > Date.now())
  ) {
    throw new Error('No live email-code session for this account');
  }
  const stamper = getSessionKeyStamper(session);
  const client = new TurnkeyClient(
    { baseUrl: getKernelSigner().config.turnkeyApiBaseUrl },
    stamper,
  );
  const whoami = await client.getWhoami({ organizationId: subOrganizationId });
  if (whoami.organizationId !== subOrganizationId) {
    throw new Error('The session belongs to another organization');
  }
  return {
    client,
    userId: whoami.userId,
    subOrganizationId,
    excludeCredentialIds,
    session: session.session,
  };
};

/**
 * Makes the passkey (its prompt opens before anything is awaited) and stamps
 * its creation for the account's Turnkey user. Rejects with the passkey
 * prompt's DOMException (InvalidStateError: this device already has one of
 * the account's passkeys) or the stamp's error.
 */
export const enrollPasskey = async (
  { client, userId, subOrganizationId, excludeCredentialIds }: PreparedEnrollment,
  email: string,
): Promise<StampedRequest> => {
  const [attestation, challenge] = await createPasskey(email, { excludeCredentialIds });
  return client.stampCreateAuthenticators({
    type: 'ACTIVITY_TYPE_CREATE_AUTHENTICATORS_V2',
    timestampMs: String(Date.now()),
    organizationId: subOrganizationId,
    parameters: {
      userId,
      authenticators: [{ authenticatorName: AUTHENTICATOR_NAME, challenge, attestation }],
    },
  });
};
