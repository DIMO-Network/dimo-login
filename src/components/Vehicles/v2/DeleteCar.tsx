import React, { useId, useRef, useState } from 'react';
import { captureException } from '@sentry/react';
import { InformationCircleIcon } from '@heroicons/react/24/outline';

import { useUIManager } from '../../../context/UIManagerContext';
import { useT } from '../../../i18n';
import type { CarDetails } from '../../../services/v2/carDetails';
import {
  deleteCar,
  deleteFailure,
  pendingDeleteMode,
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

const MODES: CarDeleteMode[] = ['soft', 'hard'];

const MODE_COPY = {
  soft: { title: 'car_delete.soft.title', body: 'car_delete.soft.body' },
  hard: { title: 'car_delete.hard.title', body: 'car_delete.hard.body' },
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
 * only call before the confirmation) that says, for hard, which of the
 * person's earlier ownership periods keep their data, then a confirmation
 * naming the car. A deletion signed but not confirmed (car_delete_incomplete)
 * is kept (carDelete.ts) and Try again finishes it without signing again,
 * here or when the screen is opened again for the car. `onDone` once the
 * car's state changed or is known to differ from the list's (deleted now or
 * before, or sold): the list is read again. Every car call runs useCarSession
 * first, as the other car screens do.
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
  /** The car was deleted, here or before, or isn't the person's: back to the list. */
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
  const [resumable] = useState(() => pendingDeleteMode(user, car));
  const [mode, setMode] = useState<CarDeleteMode | null>(resumable ?? null);
  const [step, setStep] = useState<'choose' | 'review'>(resumable ? 'review' : 'choose');
  const [preview, setPreview] = useState<CarDeletePreview | null>(null);
  const [checking, setChecking] = useState(false);
  const [checkFailed, setCheckFailed] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [failure, setFailure] = useState<DeleteFailure | null>(
    resumable ? { kind: 'incomplete' } : null,
  );
  const [deletion, setDeletion] = useState<CarDeletion | null>(null);
  const running = useRef(false);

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
    const resume = pendingDeleteMode(user, car) !== undefined;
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
        failed.kind === 'failed' && pendingDeleteMode(user, car)
          ? { kind: 'incomplete' }
          : failed,
      );
      // Refused for good with nothing applied: start again from the preview.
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

  if (deletion) {
    return (
      <Screen actions={doneBar}>
        <DoneHeader title={t('car_delete.done.title')}>
          {t(deletion.mode === 'hard' ? 'car_delete.done.hard' : 'car_delete.done.soft')}
        </DoneHeader>
      </Screen>
    );
  }

  if (failure?.kind === 'already' || failure?.kind === 'not_controlled') {
    const how =
      failure.kind === 'already' && failure.mode
        ? t(
            failure.mode === 'hard'
              ? 'car_delete.already.hard'
              : 'car_delete.already.soft',
          )
        : undefined;
    return (
      <Screen actions={doneBar}>
        <DoneHeader
          tone="neutral"
          icon={<InformationCircleIcon className="size-[26px]" />}
          title={
            failure.kind === 'already'
              ? t('car_delete.already.title')
              : t('car_delete.not_controlled.title')
          }
        >
          {failure.kind === 'already' ? how : t('car_delete.not_controlled.body')}
        </DoneHeader>
      </Screen>
    );
  }

  const header = (
    <ScreenHeader title={t('car_delete.title', { vehicle })} subtitle={makeModelYear} />
  );
  const note = <Notice>{t('car_delete.note')}</Notice>;

  if (step === 'choose' || !mode) {
    return (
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
        {header}
        {checkFailed && (
          <ErrorBox title={t('car_delete.check_error')}>
            {t('share.load_error.body')}
          </ErrorBox>
        )}
        {failure?.kind === 'stale' && (
          <ErrorBox title={t('car_delete.stale.title')}>
            {t('car_delete.stale.body')}
          </ErrorBox>
        )}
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
        {note}
      </Screen>
    );
  }

  const retained = mode === 'hard' ? preview?.priorErasRetained : undefined;
  let error: { title: string; body: string } | null = null;
  if (failure?.kind === 'incomplete') {
    error = {
      title: t('car_delete.incomplete.title'),
      body: t('car_delete.incomplete.body'),
    };
  } else if (failure?.kind === 'clock_skew') {
    error = { title: t('car_delete.clock.title'), body: t('car_delete.clock.body') };
  } else if (failure) {
    error = { title: t('car_delete.error.title'), body: t('car_delete.error.body') };
  }

  return (
    <Screen
      actions={
        <ActionBar>
          {/* Unconfirmed: leave it kept, or finish it; never sign another from here. */}
          {failure?.kind === 'incomplete' ? (
            <Button variant="secondary" onClick={onCancel} disabled={deleting}>
              {t('common.cancel')}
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
            onClick={() => (failure ? void run() : setConfirming(true))}
            loading={deleting}
            loadingLabel={t('car_delete.deleting')}
          >
            {failure ? t('common.try_again') : t('car_delete.action')}
          </Button>
        </ActionBar>
      }
    >
      {header}
      {error && <ErrorBox title={error.title}>{error.body}</ErrorBox>}
      <div className="flex flex-col gap-0.5 rounded-card bg-card px-4 py-3.5">
        <p className="text-body-sm font-medium text-ink">{t(MODE_COPY[mode].title)}</p>
        <p className="text-body-sm text-muted">{t(MODE_COPY[mode].body)}</p>
      </div>
      {retained === null && (
        <Notice tone="warning">{t('car_delete.prior_eras_unknown')}</Notice>
      )}
      {!!retained?.length && <Notice tone="warning">{t('car_delete.prior_eras')}</Notice>}
      {note}
      <Dialog
        open={confirming}
        onClose={() => setConfirming(false)}
        role="alertdialog"
        title={t('car_delete.confirm.title', { vehicle })}
        description={t('car_delete.confirm.body', { choice: t(MODE_COPY[mode].title) })}
      >
        <div className="flex flex-col gap-2">
          <Button variant="destructive" fullWidth onClick={() => void run()}>
            {t('car_delete.action')}
          </Button>
          <Button
            variant="secondary"
            fullWidth
            onClick={() => setConfirming(false)}
            data-autofocus
          >
            {t('car_delete.confirm.keep')}
          </Button>
        </div>
      </Dialog>
    </Screen>
  );
};

export default DeleteCar;
