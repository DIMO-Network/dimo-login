import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { captureException } from '@sentry/react';
import { InformationCircleIcon } from '@heroicons/react/24/outline';

import { useUIManager } from '../../../context/UIManagerContext';
import { useT, type TranslationKey } from '../../../i18n';
import { formatList } from '../../../i18n/format';
import type { V2User } from '../../../services/v2/accountsV2';
import type { CarDetails } from '../../../services/v2/carDetails';
import {
  type CarMove,
  CarMoveIncompleteError,
  type DroppedShare,
  isSignedInAccount,
  moveCar,
  moveFailure,
  type MoveFailure,
  type OtherAccountSession,
  requestOtherAccountCode,
  signInToOtherAccount,
} from '../../../services/v2/carMove';
import { isExpected, isPromptClosed } from '../../../services/v2/carChange';
import {
  carAccess,
  type CarAccessEntry,
  CarsUnavailableError,
} from '../../../services/v2/cars';
import {
  AccountNeedsSupportError,
  NoAccountForEmailError,
  V2CodeError,
} from '../../../services/v2/codeSignIn';
import { OtherAccountError } from '../../../services/v2/otherAccount';
import { abilityLabelKey, isSaleSummary } from '../../../utils/v2Abilities';
import { CODE_LENGTH, CodeBoxes, hasNewDigit } from '../../Auth/CodeBoxes';
import {
  ActionBar,
  Button,
  Dialog,
  DoneHeader,
  ErrorBox,
  Notice,
  Screen,
  ScreenHeader,
  TextField,
} from '../../ui';
import { VehicleSkeleton } from '../VehicleList';
import './carCopy';
import { carName, useMakeModelYear } from './CarList';
import { useCarSession } from './useCarSession';
import { useStepFocus } from './useStepFocus';

// Why the other account couldn't be used, shown on its sign-in.
// `cancelled` (a closed passkey prompt) is a notice, never an error.
type SignInProblem =
  | 'same_account'
  | 'moved_elsewhere'
  | 'this_account'
  | 'cannot_take'
  | 'cancelled'
  | 'code_invalid'
  | 'no_account'
  | 'unavailable'
  | 'send'
  | 'failed';

const SIGN_IN_PROBLEM: Record<
  Exclude<SignInProblem, 'cancelled'>,
  { title: TranslationKey; body: TranslationKey }
> = {
  same_account: {
    title: 'car_move.same_account.title',
    body: 'car_move.same_account.body',
  },
  moved_elsewhere: {
    title: 'car_move.moved_elsewhere.title',
    body: 'car_move.moved_elsewhere.body',
  },
  // The signed-in account's cars couldn't be opened (the self check reads them).
  this_account: { title: 'car_move.this_account.title', body: 'share.load_error.body' },
  // The other account's DID can't take the org host or its keys.
  cannot_take: { title: 'car_move.cannot_take.title', body: 'car_move.unavailable' },
  code_invalid: { title: 'car_move.sign_in_error.title', body: 'car_move.code_invalid' },
  no_account: { title: 'car_move.sign_in_error.title', body: 'car_move.no_account' },
  unavailable: { title: 'car_move.sign_in_error.title', body: 'car_move.unavailable' },
  send: { title: 'car_move.sign_in_error.title', body: 'car_move.send_error' },
  failed: { title: 'car_move.sign_in_error.title', body: 'share.load_error.body' },
};

const signInProblem = (error: unknown): SignInProblem => {
  if (isPromptClosed(error)) return 'cancelled';
  if (error instanceof CarsUnavailableError) return 'this_account';
  if (error instanceof V2CodeError) {
    return error.kind === 'invalid' || error.kind === 'locked'
      ? 'code_invalid'
      : 'failed';
  }
  if (error instanceof NoAccountForEmailError) return 'no_account';
  if (error instanceof OtherAccountError || error instanceof AccountNeedsSupportError) {
    return 'unavailable';
  }
  return 'failed';
};

// Failures that end the flow: the car isn't the person's to move (any more).
const ENDED: Partial<Record<MoveFailure['kind'], TranslationKey>> = {
  not_controlled: 'cars.ended.not_controlled',
  deleted: 'cars.ended.deleted',
  custody_missing: 'cars.ended.custody_missing',
  unknown_car: 'cars.ended.unknown',
};

// Failures shown on the review, with Try again (moveCar finishes what it started).
const SHOWN: Partial<
  Record<MoveFailure['kind'], { title: TranslationKey; body: TranslationKey }>
> = {
  refused: { title: 'car_move.refused.title', body: 'car_move.refused.body' },
  clock_skew: { title: 'car_move.clock.title', body: 'car_move.clock.body' },
  failed: { title: 'car_move.error.title', body: 'car_move.error.body' },
  incomplete: { title: 'car_move.incomplete.title', body: 'car_move.incomplete.body' },
};

// The same, once a move may have started: never "Nothing was moved".
const SHOWN_STARTED: typeof SHOWN = {
  ...SHOWN,
  clock_skew: { title: 'car_move.clock.title', body: 'car_move.started.clock.body' },
};

// Shares the SDK revoked without carrying them over, across calls (each call
// lists its own), once each.
const withDropped = (
  kept: readonly DroppedShare[],
  more: readonly DroppedShare[],
): DroppedShare[] => [
  ...kept,
  ...more.filter((share) => !kept.some((known) => known.uri === share.uri)),
];

const emptyCode = () => Array<string>(CODE_LENGTH).fill('');

/**
 * Move a car to another account of the person's (v2, design L1). Signing in
 * to that account comes first, inside the flow (a code to its email; the
 * signed-in account stays as it is): the signed-in account itself is refused,
 * by its person DID. Then a review, the move's only read: the account it goes
 * to, that no data moves, and the person's own shares of the car, which carry
 * over (made again from the other account). Then a confirmation naming the
 * car and the account; only that moves it. A move that stopped partway is
 * finished by Try again, which never repeats a share; after one, a refusal
 * says nothing of what it did, so it reads as unfinished too, no copy says
 * nothing moved, and leaving goes back to the list, read again. A move that
 * landed with shares left to carry over (CarMoveIncompleteError) says so, is
 * reported, and Finish carries them over, after signing in to the account it
 * moved to again if that session ended (any other account is refused). The
 * done screen lists the apps whose access couldn't be carried over (`dropped`,
 * from every call). Leaving once a move may have landed asks first, saying
 * what it costs. `finish` opens it on a car already moved (ManageCar's Finish
 * moving): sign in to the account it moved to, then Finish, with no confirm;
 * an account it didn't move to is refused (moveCar's car_not_controlled). The
 * review lists the shares that carry over: the person's own, but neither a
 * sale's summary grant (a move leaves it), one to the account it moves to, nor
 * an expired one (only revoked), and Move waits for that list. Every car call
 * runs useCarSession first, as the other car screens do. `onDone` once the car
 * moved, may have, or isn't the person's to move.
 */
export const MoveCar = ({
  user,
  car,
  details,
  finish = false,
  onCancel,
  onDone,
}: {
  user: V2User;
  car: string;
  details?: CarDetails;
  /** The car moved already, with shares left to carry over: finish that move. */
  finish?: boolean;
  /** Nothing was moved: back to the car. */
  onCancel: () => void;
  /** The car moved, may have, or isn't the person's: back to the list. */
  onDone: () => void;
}) => {
  const t = useT();
  const ready = useCarSession();
  const { setBusy } = useUIManager();
  const vehicle = carName(car, details);
  const makeModelYear = useMakeModelYear()(details);

  // The other account's sign-in.
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState<{ otpId: string; encryptionTarget: string } | null>(
    null,
  );
  const [digits, setDigits] = useState(emptyCode);
  const [sending, setSending] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [problem, setProblem] = useState<SignInProblem | null>(null);
  const [signedOut, setSignedOut] = useState(false);
  const [other, setOther] = useState<OtherAccountSession | null>(null);

  // The review and the move.
  const [shares, setShares] = useState<CarAccessEntry[] | null>(null);
  const [sharesFailed, setSharesFailed] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [moving, setMoving] = useState(false);
  const [failure, setFailure] = useState<MoveFailure | null>(null);
  const [moved, setMoved] = useState<CarMove | null>(null);
  // A move that may have started: leaving reads the list again.
  const [started, setStarted] = useState(false);
  // A move that landed with shares left to carry over: where it went (the
  // other account's person DID; null when finishing from the moved car, which
  // doesn't say) and the shares dropped so far.
  const [landed, setLanded] = useState<{
    to: string | null;
    dropped: DroppedShare[];
  } | null>(() => (finish ? { to: null, dropped: [] } : null));
  // Leaving once a move may have landed: what it costs, asked first.
  const [leaving, setLeaving] = useState(false);
  const droppedId = useId();
  const running = useRef(false);
  const closeConfirm = useCallback(() => setConfirming(false), []);
  const closeLeave = useCallback(() => setLeaving(false), []);

  const endedBody = failure ? ENDED[failure.kind] : undefined;
  const view = moved ? 'done' : endedBody ? 'ended' : other ? 'review' : 'sign_in';
  const root = useStepFocus(view);
  // Leaving before any move call: back to the car. Once one may have landed,
  // the list is read again, after saying what leaving costs.
  const requestLeave = () => (started ? setLeaving(true) : onCancel());

  const backToSignIn = (why: SignInProblem | 'signed_out') => {
    setOther(null);
    setShares(null);
    setSent(null);
    setDigits(emptyCode());
    setFailure(null);
    setSignedOut(why === 'signed_out');
    setProblem(why === 'signed_out' ? null : why);
  };

  const address = email.trim();
  const emailReady = /^[^\s@]+@[^\s@]+$/.test(address);

  const send = async () => {
    if (!emailReady || running.current) return;
    running.current = true;
    setSending(true);
    setProblem(null);
    setSignedOut(false);
    try {
      const { codeId, encryptionTarget } = await requestOtherAccountCode(address);
      setSent({ otpId: codeId, encryptionTarget });
      setDigits(emptyCode());
    } catch (error) {
      captureException(error);
      setProblem('send');
    } finally {
      running.current = false;
      setSending(false);
    }
  };

  const signIn = async () => {
    const otpCode = digits.join('');
    if (!sent || otpCode.length !== CODE_LENGTH || running.current) return;
    running.current = true;
    setSigningIn(true);
    setProblem(null);
    try {
      if (!(await ready())) return;
      const session = await signInToOtherAccount(address, { ...sent, otpCode });
      // Never the account the person is signed in to (the SDK refuses it too).
      if (await isSignedInAccount(user, session)) {
        backToSignIn('same_account');
        return;
      }
      // Finishing a move that landed: only the account it moved to.
      if (landed?.to && session.person !== landed.to) {
        backToSignIn('moved_elsewhere');
        return;
      }
      setOther(session);
    } catch (error) {
      const why = signInProblem(error);
      // A wrong code or a closed prompt is the person's doing, and the signed-in
      // account's cars being unavailable isn't this sign-in's: anything else
      // Sentry hears of.
      if (why === 'failed') captureException(error);
      setProblem(why);
    } finally {
      running.current = false;
      setSigningIn(false);
    }
  };

  // The person's own shares of the car, which the move makes again from the other account.
  const loadShares = async () => {
    setSharesFailed(false);
    try {
      if (!(await ready())) return;
      const to = other?.person;
      setShares(
        (await carAccess(user, car)).filter(
          (entry) =>
            entry.revocable &&
            // Expired: only revoked. Once the host sees the move, the rest give
            // nothing now (not_covered) and still carry over.
            entry.refused !== 'not_valid' &&
            !isSaleSummary(entry.abilities) &&
            entry.to !== to,
        ),
      );
    } catch (error) {
      captureException(error);
      setSharesFailed(true);
    }
  };

  useEffect(() => {
    if (other) void loadShares();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [other]);

  const run = async () => {
    if (!other || running.current) return;
    running.current = true;
    setConfirming(false);
    setMoving(true);
    setBusy(true);
    setFailure(null);
    try {
      if (!(await ready())) return;
      const result = await moveCar(user, other, car);
      setMoved({
        ...result,
        dropped: withDropped(landed?.dropped ?? [], result.dropped),
      });
    } catch (error) {
      let failed = moveFailure(error);
      // Finishing from the moved car: an account the car didn't move to reads
      // as not controlled (the person's doing; sign in to the right one).
      if (failed.kind === 'not_controlled' && landed && landed.to === null) {
        backToSignIn('moved_elsewhere');
        return;
      }
      // After a move that may have started, this attempt's refusal says nothing of it.
      if (started && failed.kind === 'refused') failed = { kind: 'failed' };
      if (!isExpected(failed)) captureException(error);
      if (failed.kind === 'failed') setStarted(true);
      if (error instanceof CarMoveIncompleteError) {
        setStarted(true);
        setLanded((kept) => ({
          to: error.to,
          dropped: withDropped(kept?.dropped ?? [], error.dropped),
        }));
      }
      if (failed.kind === 'self') backToSignIn('same_account');
      else if (failed.kind === 'signed_out') backToSignIn('signed_out');
      else if (failed.kind === 'account_unavailable') backToSignIn('cannot_take');
      else setFailure(failed);
    } finally {
      running.current = false;
      setMoving(false);
      setBusy(false);
    }
  };

  const doneBar = (
    <ActionBar>
      <Button onClick={onDone}>{t('cars.done')}</Button>
    </ActionBar>
  );
  const header = (
    <ScreenHeader
      title={t(finish ? 'car_move.finish_title' : 'car_move.title', { vehicle })}
      subtitle={makeModelYear}
    />
  );
  const abilityList = (abilities: readonly string[]) =>
    formatList(
      abilities.map((ability) => {
        const key = abilityLabelKey(ability);
        return key ? t(key) : ability;
      }),
    );

  let content: React.ReactNode;
  if (moved) {
    content = (
      <Screen actions={doneBar}>
        <DoneHeader title={t('car_move.done.title')}>
          {t('car_move.done.body', { email: address })}
        </DoneHeader>
        {moved.dropped.length > 0 && (
          <section className="flex flex-col gap-3">
            <div className="flex flex-col gap-0.5">
              <h2 id={droppedId} className="text-card-title text-ink">
                {t('car_move.dropped.title')}
              </h2>
              <p className="text-body-sm text-muted">{t('car_move.dropped.body')}</p>
            </div>
            <ul aria-labelledby={droppedId} className="flex flex-col gap-1.5">
              {moved.dropped.map((share) => (
                <li
                  key={share.uri}
                  className="flex min-w-0 flex-col gap-1 rounded-control bg-card px-3 py-2.5"
                >
                  <span className="text-body-sm font-medium text-ink wrap-anywhere">
                    {share.to}
                  </span>
                  <span className="text-label font-normal text-muted">
                    {abilityList(share.abilities)}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </Screen>
    );
  } else if (endedBody) {
    content = (
      <Screen actions={doneBar}>
        <DoneHeader
          tone="neutral"
          icon={<InformationCircleIcon className="size-[26px]" />}
          title={t('car_move.ended.title')}
        >
          {t(endedBody)}
        </DoneHeader>
      </Screen>
    );
  } else if (!other) {
    const shown = problem && problem !== 'cancelled' && SIGN_IN_PROBLEM[problem];
    const codeComplete = digits.join('').length === CODE_LENGTH;
    content = (
      <Screen
        actions={
          <ActionBar>
            <Button
              variant="secondary"
              onClick={requestLeave}
              disabled={sending || signingIn}
            >
              {t('common.cancel')}
            </Button>
            {sent ? (
              <Button
                onClick={() => void signIn()}
                loading={signingIn}
                loadingLabel={t('car_move.signing_in')}
                disabled={!codeComplete}
              >
                {t('car_move.sign_in_action')}
              </Button>
            ) : (
              <Button
                onClick={() => void send()}
                loading={sending}
                loadingLabel={t('car_move.sending')}
                disabled={!emailReady}
              >
                {t('car_move.send_code')}
              </Button>
            )}
          </ActionBar>
        }
      >
        {header}
        {shown && <ErrorBox title={t(shown.title)}>{t(shown.body)}</ErrorBox>}
        {problem === 'cancelled' && (
          <Notice role="status">
            {t(started ? 'car_move.started.cancelled' : 'car_move.cancelled')}
          </Notice>
        )}
        {signedOut && <Notice role="status">{t('car_move.signed_out')}</Notice>}
        <p className="text-body-sm text-muted">
          {t(landed ? 'car_move.finish_sign_in' : 'car_move.sign_in')}
        </p>
        <TextField
          label={t('car_move.email')}
          type="email"
          autoComplete="off"
          value={email}
          onValueChange={(value) => {
            setEmail(value);
            // A code goes to one address: a new address needs a new code.
            if (sent) {
              setSent(null);
              setDigits(emptyCode());
            }
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !sent) void send();
          }}
          disabled={sending || signingIn}
        />
        {sent && (
          <>
            <p className="text-body-sm text-muted">
              {t('car_move.code_sent', { email: address })}
            </p>
            <CodeBoxes
              digits={digits}
              onDigitsChange={(next) => {
                if (hasNewDigit(digits, next)) setProblem(null);
                setDigits(next);
              }}
              invalid={problem === 'code_invalid'}
              onSubmit={() => void signIn()}
            />
            <Button
              variant="ghost"
              size="sm"
              className="self-start"
              onClick={() => void send()}
              disabled={sending || signingIn}
            >
              {t('otp.resend')}
            </Button>
          </>
        )}
      </Screen>
    );
  } else {
    // A move that landed keeps saying so until Finish carries the rest over.
    const shown =
      (failure && (started ? SHOWN_STARTED : SHOWN)[failure.kind]) ??
      (landed ? SHOWN.incomplete : undefined);
    // Once a move may have started, the way on finishes it, never asks again.
    const retry = !!shown || started;
    const abilities = (entry: CarAccessEntry) => abilityList(entry.abilities);
    content = (
      <Screen
        actions={
          <ActionBar>
            <Button variant="secondary" onClick={requestLeave} disabled={moving}>
              {t(started ? 'cars.not_now' : 'common.cancel')}
            </Button>
            <Button
              onClick={() => (retry ? void run() : setConfirming(true))}
              loading={moving}
              loadingLabel={t('car_move.moving')}
              // The review shows what carries over: Move waits for it.
              disabled={!retry && (shares === null || sharesFailed)}
            >
              {landed
                ? t('car_move.finish')
                : retry
                  ? t('common.try_again')
                  : t('car_move.move_action')}
            </Button>
          </ActionBar>
        }
      >
        {header}
        {shown && <ErrorBox title={t(shown.title)}>{t(shown.body)}</ErrorBox>}
        {failure?.kind === 'cancelled' && (
          <Notice role="status">
            {t(started ? 'car_move.started.cancelled' : 'car_move.cancelled')}
          </Notice>
        )}
        <div className="flex flex-col gap-0.5 rounded-card bg-card px-4 py-3.5">
          <p className="text-label text-muted">{t('car_move.to')}</p>
          <p className="text-body-sm font-medium text-ink wrap-anywhere">{address}</p>
        </div>
        <Notice>{t('car_move.no_data')}</Notice>
        <section className="flex flex-col gap-3">
          <div className="flex flex-col gap-0.5">
            <h2 className="text-card-title text-ink">{t('car_move.shares_heading')}</h2>
            <p className="text-body-sm text-muted">{t('car_move.shares_body')}</p>
          </div>
          {sharesFailed ? (
            <div className="flex flex-col items-start gap-2">
              <ErrorBox title={t('car_move.shares_error')}>
                {t('share.load_error.body')}
              </ErrorBox>
              <Button variant="secondary" size="sm" onClick={() => void loadShares()}>
                {t('common.try_again')}
              </Button>
            </div>
          ) : shares === null ? (
            <VehicleSkeleton rows={2} />
          ) : shares.length === 0 ? (
            <p className="text-body-sm text-muted">{t('car_move.shares_none')}</p>
          ) : (
            <ul className="flex flex-col gap-1.5">
              {shares.map((entry) => (
                <li
                  key={entry.uri}
                  className="flex min-w-0 flex-col gap-1 rounded-control bg-card px-3 py-2.5"
                >
                  <span className="text-body-sm font-medium text-ink wrap-anywhere">
                    {entry.to}
                  </span>
                  <span className="text-label font-normal text-muted">
                    {abilities(entry)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
        <Dialog
          open={confirming}
          onClose={closeConfirm}
          role="alertdialog"
          title={t('car_move.confirm.title', { vehicle, email: address })}
          description={t('car_move.confirm.body')}
        >
          <div className="flex flex-col gap-2">
            <Button fullWidth onClick={() => void run()}>
              {t('car_move.move_action')}
            </Button>
            <Button variant="secondary" fullWidth onClick={closeConfirm} data-autofocus>
              {t('car_move.confirm.keep')}
            </Button>
          </div>
        </Dialog>
      </Screen>
    );
  }

  // Keyed by the step, so no control carries over to the next, and its heading
  // takes the focus.
  return (
    <div key={view} ref={root} className="contents">
      {content}
      <Dialog
        open={leaving}
        onClose={closeLeave}
        role="alertdialog"
        title={t('car_move.leave.title')}
        description={t('car_move.leave.body')}
      >
        <div className="flex flex-col gap-2">
          <Button variant="secondary" fullWidth onClick={onDone}>
            {t('car_move.leave.confirm')}
          </Button>
          <Button fullWidth onClick={closeLeave} data-autofocus>
            {t('car_move.leave.stay')}
          </Button>
        </div>
      </Dialog>
    </div>
  );
};

export default MoveCar;
