/**
 * appProfile.ts
 *
 * The check a request from an app DID passes before any screen (LIWD for app
 * DIDs, spec §2 step 3), as a v1 app's license is checked: the app's DID
 * document, resolved through the directory, must carry a valid profile (the
 * SDK's appProfile reads its name and redirect URIs under did-directory's
 * rules), and the request's redirectUri must be exactly one of the published
 * URIs, compared as raw strings with nothing normalized. A plain login must
 * also send the thumbprint of the app's DPoP key (jkt), which its sign-in code
 * is bound to; a share may. Loaded on demand, for a DID clientId only: it
 * brings the SDK's directory client, which the first screen must not.
 */
import {
  appProfile,
  DeactivatedError,
  DirectoryClient,
  InvalidAppProfileError,
  InvalidDidError,
  validateRedirectUri,
} from '@dimo-network/transactions/accounts';

import type { AppDidRefusal } from '../../utils/v2CarsGate';
import { fetchWithTimeout } from '../../utils/withTimeout';

/** RFC 7638 SHA-256 thumbprint: 43 base64url characters (the SDK's and dauth's rule). */
const JKT = /^[A-Za-z0-9_-]{43}$/;
/** The directory's answer, past which the app couldn't be checked (try again). */
const DIRECTORY_TIMEOUT_MS = 10_000;

/** The app's published name, or why the request is refused (no reason: refused as unconfigured). */
export type AppDidCheck =
  { ok: true; name: string } | { ok: false; reason?: AppDidRefusal };

const refuse = (reason?: AppDidRefusal): AppDidCheck => ({ ok: false, reason });

/**
 * Whether the app DID `app` may answer at `redirectUri`, and its name. `jkt`
 * as the request sent it; `jktRequired` for a plain login. A jkt that is sent
 * must be valid either way. Throws when the directory doesn't answer (5xx,
 * 429 past its retries, no answer within 10 s, or an answer that isn't this
 * DID's document): the app couldn't be checked, and the person may try again.
 */
export const checkAppDid = async ({
  app,
  redirectUri,
  jkt,
  jktRequired = false,
}: {
  app: string;
  redirectUri: string;
  jkt?: string;
  jktRequired?: boolean;
}): Promise<AppDidCheck> => {
  if (jkt === undefined ? jktRequired : !JKT.test(jkt)) return refuse('jkt_invalid');
  const directoryUrl = process.env.REACT_APP_DID_DIRECTORY_URL?.trim();
  if (!directoryUrl) return refuse();

  const directory = new DirectoryClient(directoryUrl, (input, init) =>
    fetchWithTimeout(input, init, DIRECTORY_TIMEOUT_MS),
  );
  let document: Awaited<ReturnType<DirectoryClient['resolve']>>;
  try {
    document = await directory.resolve(app);
  } catch (error) {
    // Not a did:dimo DID, or one that is gone: it publishes no profile.
    if (error instanceof InvalidDidError || error instanceof DeactivatedError) {
      return refuse('no_profile');
    }
    throw error;
  }
  if (!document) return refuse('no_profile');

  let profile: ReturnType<typeof appProfile>;
  try {
    profile = appProfile(document);
  } catch (error) {
    if (error instanceof InvalidAppProfileError) return refuse('invalid_profile');
    throw error;
  }
  if (!profile) return refuse('no_profile');

  // Exactly one the app published: the raw string, as the published ones are
  // valid redirect URIs already (appProfile), so the request's must be too.
  if (
    validateRedirectUri(redirectUri) !== null ||
    !profile.redirectUris.includes(redirectUri)
  ) {
    return refuse('redirect_unlisted');
  }
  return { ok: true, name: profile.name };
};
