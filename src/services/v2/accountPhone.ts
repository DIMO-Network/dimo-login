/**
 * accountPhone.ts
 *
 * The phone number on the signed-in account: put on it with the proof its
 * texted code left (phoneCode.ts), or taken off. accounts v2 records it (PUT
 * and DELETE /v2/me/phone, with the Turnkey session's token), and Turnkey's own
 * copy, which a text sign-in needs, changes with a request the session's key
 * stamps, which accounts checks and forwards. None of these throws, and nothing
 * of an error is reported but its status: Turnkey's words can quote the number.
 * Part of the wallet chunk.
 */
import {
  attachPhone,
  detachPhone,
  type PhoneCodeProof,
  type SdkConfig,
} from '@dimo-network/transactions/accounts';
import { TurnkeyClient } from '@turnkey/http';

import { statusOf } from '../../utils/errorStatus';
import { reportOnce } from '../../utils/reportOnce';
import { withTimeout } from '../../utils/withTimeout';
import { getSessionJwt, getSessionStamper } from '../sessionStamper';
import { getKernelSigner } from '../turnkeyService';
import { readAccount } from './accountSession';
import { sdkConfig } from './sdkConfig';

const REQUEST_TIMEOUT_MS = 12_000;
/** The whole of it, Turnkey's part included: the sign-in waits behind it. */
const TOTAL_TIMEOUT_MS = 25_000;
/** Reading the account after that, when nobody said what came of it. */
const CHECK_TIMEOUT_MS = 6_000;

/** What the person said to accounts' questions about this number. */
export type AttachFlags = { replace?: boolean; move?: boolean };

/**
 * What came of adding a number:
 * - `has_other_phone`: the account has another one, ending in `last2`; ask, then `replace`;
 * - `on_another_account`: ask, then `move`;
 * - `moved_recently`: it moved in the last day, and can't again yet;
 * - `cannot_hold_phone`: only support can change this account;
 * - `expired`: the proof ran out; a new code proves the number again;
 * - `signed_out`: the session ended, or Turnkey no longer takes its key;
 * - `unavailable`: anything else; it may work later;
 * - `dropped`: the number was let go meanwhile, so it wasn't sent.
 */
export type AttachAnswer =
  | { kind: 'added'; hasPhone: boolean }
  | { kind: 'has_other_phone'; last2: string }
  | {
      kind:
        | 'on_another_account'
        | 'moved_recently'
        | 'cannot_hold_phone'
        | 'expired'
        | 'signed_out'
        | 'unavailable'
        | 'dropped';
    };

/** The live session's token and a Turnkey client its key stamps for; null without one. */
const liveSession = () => {
  const stamper = getSessionStamper();
  const session = getSessionJwt();
  if (!stamper || !session) return null;
  const baseUrl = getKernelSigner().config.turnkeyApiBaseUrl;
  return { session, turnkey: new TurnkeyClient({ baseUrl }, stamper) };
};

/** Turnkey's own refusal, which comes as it is: accounts was then not asked. */
const isTurnkeyRefusal = (error: unknown) =>
  (error as Error | null)?.name === 'TurnkeyRequestError';
/**
 * Turnkey no longer takes the session's key: 7 and 16 are gRPC's
 * PERMISSION_DENIED and UNAUTHENTICATED. It's asked only who the key is, so
 * that says nothing about the number.
 */
const isKeyRefused = (error: unknown) =>
  isTurnkeyRefusal(error) && [7, 16].includes((error as { code: number }).code);

const codeOf = (error: unknown) => (error as { code?: unknown } | null)?.code;

const answerOf = (error: unknown): AttachAnswer => {
  const code = codeOf(error);
  switch (code) {
    case 'has_other_phone': {
      const { details } = error as { details?: { last2?: unknown } };
      return { kind: code, last2: String(details?.last2 ?? '') };
    }
    case 'on_another_account':
    case 'moved_recently':
    case 'cannot_hold_phone':
      return { kind: code };
    case 'phone_code_expired':
      return { kind: 'expired' };
    default:
      if (isKeyRefused(error)) return { kind: 'signed_out' };
      if (code !== 'phone_off') reportOnce('Phone number not added', statusOf(error));
      return { kind: 'unavailable' };
  }
};

/** No answer about the number: it may be on the account already. Turnkey's refusal is one. */
const unanswered = (error: unknown): boolean => {
  const status = statusOf(error);
  return (
    codeOf(error) !== 'phone_off' &&
    !isTurnkeyRefusal(error) &&
    (status === undefined || status >= 500)
  );
};

/** The account as accounts has it now; null when that can't be read in time. */
const accountNow = (session: string) =>
  withTimeout(readAccount(session), CHECK_TIMEOUT_MS, 'reading the account').catch(
    () => null,
  );

// The request on its way: a second click, or a screen shown again, shares it.
let sending: {
  proof: PhoneCodeProof;
  flags: string;
  answer: Promise<AttachAnswer>;
} | null = null;

/**
 * Puts the proven number on the account, with the person's answers so far. A
 * request that got no answer is sent once more, with the same proof, which
 * accounts takes twice; when nothing answers that either, the account itself says
 * whether the number is on it. `stillHeld`: whether the number is still this person's
 * to add; asked right before each request, since someone else may have signed
 * in while Turnkey was asked.
 */
export const attachProvenPhone = ({
  proof,
  subOrganizationId,
  replace,
  move,
  stillHeld,
}: AttachFlags & {
  proof: PhoneCodeProof;
  subOrganizationId: string;
  stillHeld: () => boolean;
}): Promise<AttachAnswer> => {
  const flags = JSON.stringify([replace, move]);
  if (sending?.proof === proof && sending.flags === flags) return sending.answer;

  const cfg = sdkConfig(REQUEST_TIMEOUT_MS);
  const guarded: SdkConfig = {
    ...cfg,
    fetchImpl: async (input, init) => {
      if (!stillHeld()) throw new Error('The number was let go');
      return cfg.fetchImpl!(input, init);
    },
  };
  const live = liveSession();
  const send = async (): Promise<AttachAnswer> => {
    if (!live) return { kind: 'signed_out' };
    const args = { session: live.session, subOrganizationId, proof, replace, move };
    const { hasPhone } = await attachPhone(guarded, live.turnkey, args).catch(
      (error: unknown) => {
        if (!stillHeld() || !unanswered(error)) throw error;
        return attachPhone(guarded, live.turnkey, args);
      },
    );
    return { kind: 'added', hasPhone };
  };

  const answer = withTimeout(send(), TOTAL_TIMEOUT_MS, 'adding a phone number')
    .catch(async (error: unknown): Promise<AttachAnswer> => {
      if (stillHeld() && live && unanswered(error)) {
        const now = await accountNow(live.session);
        if (now?.phone?.number === proof.phone) {
          return { kind: 'added', hasPhone: now.hasPhone };
        }
      }
      return stillHeld() ? answerOf(error) : { kind: 'dropped' };
    })
    .finally(() => {
      if (sending?.answer === answer) sending = null;
    });
  sending = { proof, flags, answer };
  return answer;
};

/**
 * The account's number. `number` is null while `hasPhone` is true for one from
 * before numbers were confirmed.
 */
export type AccountPhone = {
  /** E.164. */
  number: string | null;
  verifiedAt: string | null;
  /** A texted code signs in to the account. */
  hasPhone: boolean;
};

/** Reads the account's number; null when it can't be read now. */
export const readAccountPhone = async (): Promise<AccountPhone | 'signed_out' | null> => {
  const live = liveSession();
  if (!live) return 'signed_out';
  try {
    const { phone, hasPhone } = await withTimeout(
      readAccount(live.session),
      REQUEST_TIMEOUT_MS,
      'reading the account',
    );
    const { number = null, verifiedAt = null } = phone ?? {};
    return { number, verifiedAt, hasPhone };
  } catch (error) {
    if (statusOf(error) === 401) return 'signed_out';
    reportOnce('Phone number not read', statusOf(error));
    return null;
  }
};

/**
 * What came of taking the number off: `failed`, it is still on; `unknown`,
 * nobody could say; `cannot_hold_phone`, only support can change this account.
 */
export type DetachAnswer = {
  kind: 'removed' | 'failed' | 'unknown' | 'cannot_hold_phone' | 'signed_out';
};

/**
 * Takes the number off the account, and Turnkey's copy with it. A request that
 * got no answer is sent once more, which accounts takes twice; when nothing
 * answers that either, the account itself says whether the number is gone.
 */
export const detachAccountPhone = async (
  subOrganizationId: string,
): Promise<DetachAnswer> => {
  const live = liveSession();
  if (!live) return { kind: 'signed_out' };
  const { session, turnkey } = live;
  const send = () =>
    detachPhone(sdkConfig(REQUEST_TIMEOUT_MS), turnkey, { session, subOrganizationId });
  try {
    const sent = send().catch((error: unknown) => {
      if (!unanswered(error)) throw error;
      return send();
    });
    await withTimeout(sent, TOTAL_TIMEOUT_MS, 'removing a phone number');
    return { kind: 'removed' };
  } catch (error) {
    if (codeOf(error) === 'cannot_hold_phone') return { kind: 'cannot_hold_phone' };
    if (isKeyRefused(error) || statusOf(error) === 401) return { kind: 'signed_out' };
    if (unanswered(error)) {
      const now = await accountNow(session);
      if (!now) {
        reportOnce('Phone number maybe not removed', statusOf(error));
        return { kind: 'unknown' };
      }
      if (!now.phone && !now.hasPhone) return { kind: 'removed' };
    }
    reportOnce('Phone number not removed', statusOf(error));
    return { kind: 'failed' };
  }
};
