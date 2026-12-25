/**
 * accountPhone.ts
 *
 * The phone number on the signed-in account: put on it with the proof its
 * texted code left (phoneCode.ts), or taken off. accounts v2 records it (PUT
 * and DELETE /v2/me/phone, with the Turnkey session's token), and Turnkey's own
 * copy, which a text sign-in needs, changes with a request the session's key
 * stamps, which accounts checks and forwards. Neither call throws, and nothing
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
      if (code !== 'phone_off') reportOnce('Phone number not added', statusOf(error));
      return { kind: 'unavailable' };
  }
};

/** No answer about the number: it may be on the account already. Turnkey's refusal is one. */
const unanswered = (error: unknown): boolean => {
  const status = statusOf(error);
  return (
    codeOf(error) !== 'phone_off' &&
    (error as Error | null)?.name !== 'TurnkeyRequestError' &&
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
    if (!live) return { kind: 'unavailable' };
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

/** Takes the number off the account, and Turnkey's copy with it. False when it couldn't. */
export const detachAccountPhone = async (subOrganizationId: string): Promise<boolean> => {
  const live = liveSession();
  if (!live) return false;
  try {
    await withTimeout(
      detachPhone(sdkConfig(REQUEST_TIMEOUT_MS), live.turnkey, {
        session: live.session,
        subOrganizationId,
      }),
      TOTAL_TIMEOUT_MS,
      'removing a phone number',
    );
    return true;
  } catch (error) {
    reportOnce('Phone number not removed', statusOf(error));
    return false;
  }
};
