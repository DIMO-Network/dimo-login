import React, { useCallback, useId, useRef, useState } from 'react';
import { captureException } from '@sentry/react';
import { InformationCircleIcon } from '@heroicons/react/24/outline';

import { useUIManager } from '../../../context/UIManagerContext';
import { useT, type TranslationKey } from '../../../i18n';
import type { CarDetails } from '../../../services/v2/carDetails';
import {
  deleteCar,
  deleteFailure,
  pendingDelete,
  previewDelete,
  previewFailure,
  resumeDelete,
  type CarDeleteMode,
  type CarDeletePreview,
  type CarDeletion,
  type DeleteFailure,
} from '../../../services/v2/carDelete';
import type { V2User } from '../../../services/v2/accountsV2';
import {
  ActionBar,
  Button,
  Dialog,
  DoneHeader,
  ErrorBox,
  Notice,
  Screen,
  ScreenHeader,
} from '../../ui';
import { cn } from '../../ui/cn';
import { carName, useMakeModelYear } from './CarList';
import { useCarSession } from './useCarSession';
import { useStepFocus } from './useStepFocus';

const MODES: CarDeleteMode[] = ['soft', 'hard'];

const MODE_COPY = {
  soft: { title: 'car_delete.soft.title', body: 'car_delete.soft.body' },
  hard: { title: 'car_delete.hard.title', body: 'car_delete.hard.body' },
} as const;

// What a hard delete leaves of the person's earlier ownership periods: a
// warning when some keep their data or it couldn't be checked (null).
const keptErasKey = (
  retained: number[] | null | undefined,
): TranslationKey | undefined => {
  if (retained === null) return 'car_delete.prior_eras_unknown';
  return retained?.length ? 'car_delete.prior_eras' : undefined;
};

// The earlier eras a hard delete also erases (its walk back across the
// person's own revoke_since and across sales whose seller let them delete):
// a warning when there are some, since they may be a previous owner's.
const erasedErasKey = (erased: number[] | undefined): TranslationKey | undefined =>
  erased?.length ? 'car_delete.prior_eras_erased' : undefined;

// Failures that end the flow: the car isn't the person's to delete (any more),
// or is deleted already. Done goes back to the list, read again.
const ENDED = {
  already: { title: 'car_delete.already.title', body: undefined },
  not_controlled: {
    title: 'car_delete.not_controlled.title',
    body: 'car_delete.not_controlled.body',
  },
  custody_missing: {
    title: 'car_delete.custody_missing.title',
    body: 'car_delete.custody_missing.body',
  },
  unknown_car: { title: 'car_delete.unknown.title', body: 'car_delete.unknown.body' },
} as const;

// Failures shown on the step, with the way on: what failed, and why.
const SHOWN = {
  incomplete: {
    title: 'car_delete.incomplete.title',
    body: 'car_delete.incomplete.body',
  },
  stale: { title: 'car_delete.stale.title', body: 'car_delete.stale.body' },
  clock_skew: { title: 'car_delete.clock.title', body: 'car_delete.clock.body' },
  failed: { title: 'car_delete.error.title', body: 'car_delete.error.body' },
} as const;

/** One way to delete, as a radio card laid out as a car row. */
const ModeOption = ({
  mode,
  checked,
  name,
  onChange,
}: {
  mode: CarDeleteMode;
  checked: boolean;
  name: string;
  onChange: (mode: CarDeleteMode) => void;
}) => {
  const t = useT();
  const id = useId();
  return (
    <label
      htmlFor={id}
      className={cn(
        'flex cursor-pointer items-start gap-3 rounded-control bg-card px-3 py-2.5 transition-[background-color,box-shadow] duration-150 hover:bg-control',
        checked && 'bg-control shadow-selected',
      )}
    >
      <input
        id={id}
        type="radio"
        name={name}
        value={mode}
        checked={checked}
        onChange={() => onChange(mode)}
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-body`}
        className="mt-0.5 size-4 shrink-0 cursor-pointer accent-ink"
      />
      <span className="flex min-w-0 flex-col gap-0.5">
        <span id={`${id}-title`} className="text-body-sm font-medium text-ink">
          {t(MODE_COPY[mode].title)}
        </span>
        <span id={`${id}-body`} className="text-label font-normal text-muted">
          {t(MODE_COPY[mode].body)}
        </span>
      </span>
    </label>
  );
};

/**
 * Delete a car (v2), the person's choice of how: keep its history for the
 * apps it was shared with (soft), or delete everything (hard). Three steps
 * before anything is signed: choose, then a preview (previewCarDelete, the
 * only call before the confirmation) that says, for hard, which earlier
 * periods it also erases (perhaps a previous owner's, who allowed it) and
 * which of the person's earlier ownership periods keep their data, and
 * otherwise that data from before the person owned the car isn't affected,
 * then a confirmation naming the car and the choice (and those warnings).
 * Each step's heading takes the focus, as a new screen's does. A deletion signed but not confirmed
 * (car_delete_incomplete) is kept (carDelete.ts): Try again finishes it
 * without signing again, here or when the screen is opened again for the
 * car, and Not now goes back to the list, read again, since it may have
 * applied. `onDone` once the car's state changed or may differ from the
 * list's (deleted now or before, sold, or unconfirmed). Every car call runs
 * useCarSession first, as the other car screens do; a passkey prompt closed
 * there cancels, with nothing deleted.
 */
export const DeleteCar = ({
  user,
  car,
  details,
  onCancel,
  onDone,
}: {
  user: V2User;
  car: string;
  details?: CarDetails;
  /** Nothing was deleted: back to the car. */
  onCancel: () => void;
  /** The car was deleted, here or before, may have been, or isn't the person's: back to the list. */
  onDone: () => void;
}) => {
  const t = useT();
  const legendId = useId();
  const groupName = useId();
  const ready = useCarSession();
  const { setBusy } = useUIManager();
  const vehicle = carName(car, details);
  const makeModelYear = useMakeModelYear()(details);

  // A deletion of this car signed before and not confirmed: offer to finish it.
  const [kept] = useState(() => pendingDelete(user, car));
  const [mode, setMode] = useState<CarDeleteMode | null>(kept?.mode ?? null);
  const [step, setStep] = useState<'choose' | 'review'>(kept ? 'review' : 'choose');
  const [preview, setPreview] = useState<CarDeletePreview | null>(null);
  const [checking, setChecking] = useState(false);
  const [checkFailed, setCheckFailed] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [failure, setFailure] = useState<DeleteFailure | null>(
    kept ? { kind: 'incomplete' } : null,
  );
  const [deletion, setDeletion] = useState<CarDeletion | null>(null);
  const running = useRef(false);
  // Stable, so the open dialog doesn't take the focus back on each render.
  const closeConfirm = useCallback(() => setConfirming(false), []);

  const ended = failure && failure.kind in ENDED ? failure : null;
  const view = deletion ? 'done' : ended ? 'ended' : step;
  const root = useStepFocus(view);

  const choose = (next: CarDeleteMode) => {
    if (checking) return;
    setMode(next);
    setCheckFailed(false);
  };

  // The preview: read-only, the one call before the confirmation.
  const check = async () => {
    if (!mode || running.current) return;
    running.current = true;
    setChecking(true);
    setCheckFailed(false);
    setFailure(null);
    try {
      if (!(await ready())) return;
      const read = await previewDelete(user, car, mode);
      const cannot = previewFailure(read);
      if (cannot?.kind === 'failed') setCheckFailed(true);
      else if (cannot) setFailure(cannot);
      else {
        setPreview(read);
        setStep('review');
      }
    } catch (error) {
      captureException(error);
      const failed = deleteFailure(error);
      if (failed.kind === 'failed') setCheckFailed(true);
      else setFailure(failed);
    } finally {
      running.current = false;
      setChecking(false);
    }
  };

  // Signs and submits a fresh tombstone, or finishes the one kept from before.
  const run = async () => {
    if (!mode || running.current) return;
    running.current = true;
    setConfirming(false);
    setDeleting(true);
    setBusy(true);
    setFailure(null);
    const resume = pendingDelete(user, car) !== undefined;
    try {
      if (!(await ready())) return;
      setDeletion(
        resume ? await resumeDelete(user, car) : await deleteCar(user, car, mode),
      );
    } catch (error) {
      captureException(error);
      const failed = deleteFailure(error);
      // A deletion still kept (one that couldn't be resumed now) may have
      // applied: never say nothing was deleted then.
      setFailure(
        (failed.kind === 'failed' || failed.kind === 'cancelled') &&
          pendingDelete(user, car)
          ? { kind: 'incomplete' }
          : failed,
      );
      // This tombstone can never apply: start again from the preview.
      if (failed.kind === 'stale') setStep('choose');
    } finally {
      running.current = false;
      setDeleting(false);
      setBusy(false);
    }
  };

  const doneBar = (
    <ActionBar>
      <Button onClick={onDone}>{t('car_delete.done_action')}</Button>
    </ActionBar>
  );
  const cancelled = failure?.kind === 'cancelled' && (
    <Notice role="status">{t('car_delete.cancelled')}</Notice>
  );
  const shown =
    failure && failure.kind in SHOWN && SHOWN[failure.kind as keyof typeof SHOWN];
  const shownError = shown && <ErrorBox title={t(shown.title)}>{t(shown.body)}</ErrorBox>;

  let content: React.ReactNode;
  if (deletion) {
    const hard = deletion.mode === 'hard';
    const keptEras = hard ? keptErasKey(deletion.priorErasRetained) : undefined;
    const erasedEras = hard ? erasedErasKey(deletion.priorErasErased) : undefined;
    content = (
      <Screen actions={doneBar}>
        <DoneHeader title={t('car_delete.done.title')}>
          {t(deletion.mode === 'hard' ? 'car_delete.done.hard' : 'car_delete.done.soft')}
        </DoneHeader>
        {erasedEras && (
          <Notice tone="warning" role="status">
            {t(erasedEras)}
          </Notice>
        )}
        {keptEras && (
          <Notice tone="warning" role="status">
            {t(keptEras)}
          </Notice>
        )}
      </Screen>
    );
  } else if (ended) {
    const copy = ENDED[ended.kind as keyof typeof ENDED];
    let body: React.ReactNode = copy.body && t(copy.body);
    if (ended.kind === 'already' && ended.mode) {
      body = t(
        ended.mode === 'hard' ? 'car_delete.already.hard' : 'car_delete.already.soft',
      );
    }
    content = (
      <Screen actions={doneBar}>
        <DoneHeader
          tone="neutral"
          icon={<InformationCircleIcon className="size-[26px]" />}
          title={t(copy.title)}
        >
          {body}
        </DoneHeader>
      </Screen>
    );
  } else if (step === 'choose' || !mode) {
    content = (
      <Screen
        actions={
          <ActionBar>
            <Button variant="secondary" onClick={onCancel} disabled={checking}>
              {t('common.cancel')}
            </Button>
            <Button
              onClick={() => void check()}
              loading={checking}
              loadingLabel={t('car_delete.checking')}
              disabled={!mode}
              disabledReasonId={legendId}
            >
              {t('common.continue')}
            </Button>
          </ActionBar>
        }
      >
        <ScreenHeader
          title={t('car_delete.title', { vehicle })}
          subtitle={makeModelYear}
        />
        {checkFailed && (
          <ErrorBox title={t('car_delete.check_error')}>
            {t('share.load_error.body')}
          </ErrorBox>
        )}
        {shownError}
        {cancelled}
        <fieldset className="flex flex-col gap-1.5">
          <legend id={legendId} className="mb-2.5 text-body-sm text-muted">
            {t('car_delete.choose')}
          </legend>
          {MODES.map((option) => (
            <ModeOption
              key={option}
              mode={option}
              name={groupName}
              checked={mode === option}
              onChange={choose}
            />
          ))}
        </fieldset>
        <Notice>{t('car_delete.note')}</Notice>
      </Screen>
    );
  } else {
    // The preview's answer, or the kept deletion's when finishing it.
    const read = preview ?? kept;
    const keptEras = mode === 'hard' ? keptErasKey(read?.priorErasRetained) : undefined;
    const erasedEras = mode === 'hard' ? erasedErasKey(read?.priorErasErased) : undefined;
    // Data from before the person's ownership: untouched unless the walk reaches it.
    const beforeYou = mode === 'soft' || (!!read && !erasedEras);
    const retry =
      failure?.kind === 'incomplete' ||
      failure?.kind === 'clock_skew' ||
      failure?.kind === 'failed';
    content = (
      <Screen
        actions={
          <ActionBar>
            {/* Unconfirmed: finish it, or leave it kept; never sign another from here. */}
            {failure?.kind === 'incomplete' ? (
              <Button variant="secondary" onClick={onDone} disabled={deleting}>
                {t('car_delete.not_now')}
              </Button>
            ) : (
              <Button
                variant="secondary"
                onClick={() => setStep('choose')}
                disabled={deleting}
              >
                {t('common.back')}
              </Button>
            )}
            <Button
              variant="destructive"
              onClick={() => (retry ? void run() : setConfirming(true))}
              loading={deleting}
              loadingLabel={t('car_delete.deleting')}
            >
              {retry ? t('common.try_again') : t('car_delete.action')}
            </Button>
          </ActionBar>
        }
      >
        <ScreenHeader
          title={t('car_delete.title', { vehicle })}
          subtitle={makeModelYear}
        />
        {shownError}
        {cancelled}
        <div className="flex flex-col gap-0.5 rounded-card bg-card px-4 py-3.5">
          <p className="text-body-sm font-medium text-ink">{t(MODE_COPY[mode].title)}</p>
          <p className="text-body-sm text-muted">{t(MODE_COPY[mode].body)}</p>
        </div>
        {erasedEras && (
          <Notice tone="warning" role="status">
            {t(erasedEras)}
          </Notice>
        )}
        {keptEras && (
          <Notice tone="warning" role="status">
            {t(keptEras)}
          </Notice>
        )}
        <Notice>
          {beforeYou && <p>{t('car_delete.before_you')}</p>}
          <p>{t('car_delete.note')}</p>
        </Notice>
        <Dialog
          open={confirming}
          onClose={closeConfirm}
          role="alertdialog"
          title={t('car_delete.confirm.title', { vehicle })}
          description={[
            t('car_delete.confirm.body', { choice: t(MODE_COPY[mode].title) }),
            erasedEras && t(erasedEras),
            keptEras && t(keptEras),
          ]
            .filter(Boolean)
            .join(' ')}
        >
          <div className="flex flex-col gap-2">
            <Button variant="destructive" fullWidth onClick={() => void run()}>
              {t('car_delete.action')}
            </Button>
            <Button variant="secondary" fullWidth onClick={closeConfirm} data-autofocus>
              {t('car_delete.confirm.keep')}
            </Button>
          </div>
        </Dialog>
      </Screen>
    );
  }

  // Keyed by the step, so no control carries over to the next (Continue
  // isn't reused as Delete vehicle), and its heading takes the focus.
  return (
    <div key={view} ref={root} className="contents">
      {content}
    </div>
  );
};

export default DeleteCar;
