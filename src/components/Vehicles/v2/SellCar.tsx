import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { captureException } from '@sentry/react';
import { InformationCircleIcon } from '@heroicons/react/24/outline';

import { useUIManager } from '../../../context/UIManagerContext';
import { useT, type TranslationKey } from '../../../i18n';
import type { V2User } from '../../../services/v2/accountsV2';
import type { CarDetails } from '../../../services/v2/carDetails';
import { isExpected } from '../../../services/v2/carChange';
import {
  forgetUnknownSale,
  forgetUnknownSales,
  hasUnknownSale,
  readAcceptance,
  rememberUnknownSale,
  sellCar,
  startSale,
  type TransferAcceptance,
  transferFailure,
  type TransferFailure,
  unknownSaleChoice,
} from '../../../services/v2/carTransfer';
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
import { cn } from '../../ui/cn';
import { VehicleSkeleton } from '../VehicleList';
import './carCopy';
import { carName, shortDid, useMakeModelYear } from './CarList';
import { TransferCode } from './TransferCode';
import { useCarSession } from './useCarSession';
import { useStepFocus } from './useStepFocus';

// The seller's one choice: may the new owner delete the seller's data from
// before the sale? No (keep) is the default.
const CHOICES = [
  { erasable: false, title: 'car_sell.keep.title', body: 'car_sell.keep.body' },
  { erasable: true, title: 'car_sell.erasable.title', body: 'car_sell.erasable.body' },
] as const;
const choiceTitle = (erasable: boolean) => CHOICES[erasable ? 1 : 0].title;

// Failures that end the flow: the car isn't the person's to sell (any more).
const ENDED: Partial<Record<TransferFailure['kind'], TranslationKey>> = {
  not_controlled: 'cars.ended.not_controlled',
  deleted: 'cars.ended.deleted',
  custody_missing: 'cars.ended.custody_missing',
  unknown_car: 'cars.ended.unknown',
};

// Failures that send the person back for a new acceptance code.
const ACCEPTANCE: Partial<
  Record<TransferFailure['kind'], { title: TranslationKey; body: TranslationKey }>
> = {
  acceptance_invalid: {
    title: 'car_sell.acceptance_invalid.title',
    body: 'car_sell.acceptance_invalid.body',
  },
  self: { title: 'car_sell.self.title', body: 'car_sell.self.body' },
  buyer_unavailable: {
    title: 'car_sell.buyer_unavailable.title',
    body: 'car_sell.buyer_unavailable.body',
  },
};

// Failures shown on the choice: what failed, and the way on.
const SHOWN: Partial<
  Record<TransferFailure['kind'], { title: TranslationKey; body: TranslationKey }>
> = {
  refused: { title: 'car_sell.refused.title', body: 'car_sell.refused.body' },
  grant_kept: { title: 'car_sell.refused.title', body: 'car_sell.grant_kept.body' },
  clock_skew: { title: 'car_sell.clock.title', body: 'car_sell.clock.body' },
  failed: { title: 'car_sell.error.title', body: 'car_sell.error.body' },
};

// The same, once an attempt may have landed (locked): never "Nothing changed".
const SHOWN_LOCKED: typeof SHOWN = {
  ...SHOWN,
  grant_kept: { title: 'car_sell.error.title', body: 'car_sell.locked.grant_kept.body' },
  clock_skew: { title: 'car_sell.clock.title', body: 'car_sell.locked.clock.body' },
};

/** One answer to the seller's choice, as a radio card laid out as a car row. */
const ChoiceOption = ({
  choice,
  checked,
  name,
  disabled = false,
  onChange,
}: {
  choice: (typeof CHOICES)[number];
  checked: boolean;
  name: string;
  disabled?: boolean;
  onChange: (erasable: boolean) => void;
}) => {
  const t = useT();
  const id = useId();
  return (
    <label
      htmlFor={id}
      className={cn(
        'flex items-start gap-3 rounded-control bg-card px-3 py-2.5 transition-[background-color,box-shadow] duration-150',
        disabled ? 'cursor-default opacity-60' : 'cursor-pointer hover:bg-control',
        checked && 'bg-control shadow-selected',
      )}
    >
      <input
        id={id}
        type="radio"
        name={name}
        checked={checked}
        disabled={disabled}
        onChange={() => onChange(choice.erasable)}
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-body`}
        className={cn(
          'mt-0.5 size-4 shrink-0 accent-ink',
          disabled ? 'cursor-default' : 'cursor-pointer',
        )}
      />
      <span className="flex min-w-0 flex-col gap-0.5">
        <span id={`${id}-title`} className="text-body-sm font-medium text-ink">
          {t(choice.title)}
        </span>
        <span id={`${id}-body`} className="text-label font-normal text-muted">
          {t(choice.body)}
        </span>
      </span>
    </label>
  );
};

/**
 * Sell a car, or transfer it to someone else (v2, design L1). The steps
 * follow the SDK's sale on two devices: the transfer code for the new owner
 * (startTransfer, which checks the car is the person's and withdraws what an
 * earlier attempt left), then the new owner's acceptance code, pasted and
 * read here without a call, then the seller's one choice, whether the new
 * owner may delete the seller's data from before the sale (No, keep my data
 * by default), with the note that the new owner sees a summary of the
 * vehicle and never the seller's trips or locations. Then a confirmation
 * naming the car and the choice; only that sells it (sellCar, with the
 * choice as `erasable`). A refused sale says so and sells nothing. One whose
 * outcome is unknown (a 409 included: an earlier attempt may have landed) locks
 * the choice until Start again: Try again finishes that sale, never sells
 * twice, and a later refusal reads as unknown too, since it says nothing of the
 * earlier attempt, as no copy then says nothing changed; Not now and Cancel
 * then go back to the list, read again. The lock is kept by car and acceptance
 * for the page's life (rememberUnknownSale), so a screen opened again with the
 * same acceptance code keeps it. The done screen states the choice the sale
 * landed with (`priorEra`), which can be an earlier attempt's: it says so.
 * Every car call runs useCarSession first, as the other car screens do.
 * `onDone` once the car is sold, may have been, or isn't the person's to sell.
 */
export const SellCar = ({
  user,
  car,
  details,
  onCancel,
  onDone,
}: {
  user: V2User;
  car: string;
  details?: CarDetails;
  /** Nothing was sold: back to the car. */
  onCancel: () => void;
  /** The car was sold, may have been, or isn't the person's: back to the list. */
  onDone: () => void;
}) => {
  const t = useT();
  const legendId = useId();
  const lockedWhyId = useId();
  const groupName = useId();
  const ready = useCarSession();
  const { setBusy } = useUIManager();
  const vehicle = carName(car, details);
  const makeModelYear = useMakeModelYear()(details);

  // A sale of this car whose outcome is unknown is kept (rememberUnknownSale):
  // straight to its acceptance code, with no new transfer code, whose sweep
  // would revoke the summary grant of a sale that landed but reads late.
  const [resuming, setResuming] = useState(() => hasUnknownSale(car));
  const [step, setStep] = useState<'code' | 'accept' | 'choose'>(() =>
    resuming ? 'accept' : 'code',
  );
  const [startCode, setStartCode] = useState<string | null>(null);
  const [startProblem, setStartProblem] = useState<'failed' | 'cancelled' | null>(null);
  const [pasted, setPasted] = useState('');
  const [pasteError, setPasteError] = useState<TranslationKey | null>(null);
  const [acceptance, setAcceptance] = useState<TransferAcceptance | null>(null);
  const [erasable, setErasable] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [selling, setSelling] = useState(false);
  const [failure, setFailure] = useState<TransferFailure | null>(null);
  // The choice the sale landed with, and the one this attempt sent.
  const [sold, setSold] = useState<{ landed: boolean; sent: boolean } | null>(null);
  // An attempt may have landed with this choice: it stays until Start again.
  const [locked, setLocked] = useState(false);
  const running = useRef(false);
  const closeConfirm = useCallback(() => setConfirming(false), []);

  const endedBody = failure ? ENDED[failure.kind] : undefined;
  const view = sold ? 'done' : endedBody ? 'ended' : step;
  const root = useStepFocus(view);
  // Leaving after a sale that may have landed reads the list again.
  const leave = locked ? onDone : onCancel;

  // The transfer code: on opening, and again for Try again or Start again.
  const start = async () => {
    if (running.current) return;
    running.current = true;
    setStartProblem(null);
    try {
      if (!(await ready())) return;
      setStartCode(await startSale(user, car));
    } catch (error) {
      const failed = transferFailure(error);
      if (!isExpected(failed)) captureException(error);
      if (ENDED[failed.kind]) setFailure(failed);
      else setStartProblem(failed.kind === 'cancelled' ? 'cancelled' : 'failed');
    } finally {
      running.current = false;
    }
  };

  // The transfer code once the code step shows: on opening, or after Back from
  // the paste step a kept sale opened on (a new sale is the person's own step).
  useEffect(() => {
    if (step === 'code' && !startCode && !startProblem) void start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  // A new transfer code (startTransfer withdraws what this attempt left) and
  // the choice back on No, the safe default.
  // A new sale from scratch: no lock, no acceptance or paste, and the choice
  // back on No, the safe default; the code step then takes a new transfer code.
  const resetForNewSale = () => {
    setLocked(false);
    setErasable(false);
    setFailure(null);
    setAcceptance(null);
    setPasted('');
    setStartCode(null);
    setStep('code');
  };

  const startAgain = () => {
    if (acceptance) forgetUnknownSale(car, acceptance);
    resetForNewSale();
    void start();
  };

  // From the paste step a kept sale opened on: a new sale after all, whose
  // transfer code withdraws what the kept attempts left.
  const startOver = () => {
    forgetUnknownSales(car);
    setResuming(false);
    resetForNewSale();
  };

  // The acceptance code is read here, without a call.
  const accept = () => {
    setPasteError(null);
    setFailure(null);
    try {
      const next = readAcceptance(car, pasted);
      // An attempt with this acceptance may have landed (this screen's, or one
      // opened before): its choice stays, and Try again finishes it.
      const kept = unknownSaleChoice(car, next);
      if (kept !== undefined) {
        setErasable(kept);
        setLocked(true);
        setFailure({ kind: 'failed' });
      }
      setAcceptance(next);
      setStep('choose');
    } catch (error) {
      setPasteError(
        transferFailure(error).kind === 'wrong_car'
          ? 'car_sell.accept_wrong_car'
          : 'car_sell.accept_invalid',
      );
    }
  };

  const run = async () => {
    if (!acceptance || running.current) return;
    running.current = true;
    setConfirming(false);
    setSelling(true);
    setBusy(true);
    setFailure(null);
    try {
      if (!(await ready())) return;
      const sale = await sellCar(user, car, acceptance, erasable);
      forgetUnknownSale(car, acceptance);
      setSold({ landed: sale.priorEra === 'erasable', sent: erasable });
    } catch (error) {
      let failed = transferFailure(error);
      // After an attempt that may have landed, this one's refusal says nothing of it.
      if (locked && failed.kind === 'refused') failed = { kind: 'failed' };
      if (!isExpected(failed)) captureException(error);
      if (failed.kind === 'failed') {
        setLocked(true);
        rememberUnknownSale(car, acceptance, erasable);
      } else if (ENDED[failed.kind]) {
        forgetUnknownSale(car, acceptance);
      }
      setFailure(failed);
      if (failed.kind === 'wrong_car') {
        setPasteError('car_sell.accept_wrong_car');
        setStep('accept');
      } else if (ACCEPTANCE[failed.kind]) {
        setStep('accept');
      }
    } finally {
      running.current = false;
      setSelling(false);
      setBusy(false);
    }
  };

  const doneBar = (
    <ActionBar>
      <Button onClick={onDone}>{t('cars.done')}</Button>
    </ActionBar>
  );
  const header = (
    <ScreenHeader title={t('car_sell.title', { vehicle })} subtitle={makeModelYear} />
  );

  let content: React.ReactNode;
  if (sold) {
    content = (
      <Screen actions={doneBar}>
        <DoneHeader title={t('car_sell.done.title')}>
          {t(sold.landed ? 'car_sell.done.erasable' : 'car_sell.done.keep')}
        </DoneHeader>
        {sold.landed !== sold.sent && (
          <Notice>
            {t('car_sell.done.earlier', { choice: t(choiceTitle(sold.landed)) })}
          </Notice>
        )}
      </Screen>
    );
  } else if (endedBody) {
    content = (
      <Screen actions={doneBar}>
        <DoneHeader
          tone="neutral"
          icon={<InformationCircleIcon className="size-[26px]" />}
          title={t('car_sell.ended.title')}
        >
          {t(endedBody)}
        </DoneHeader>
      </Screen>
    );
  } else if (step === 'code') {
    content = (
      <Screen
        actions={
          <ActionBar>
            <Button variant="secondary" onClick={leave}>
              {t('common.cancel')}
            </Button>
            <Button onClick={() => setStep('accept')} disabled={!startCode}>
              {t('common.continue')}
            </Button>
          </ActionBar>
        }
      >
        {header}
        {startProblem ? (
          <div className="flex flex-col items-start gap-2">
            {startProblem === 'cancelled' ? (
              <Notice role="status">{t('car_sell.cancelled')}</Notice>
            ) : (
              <ErrorBox title={t('car_sell.code_error')}>
                {t('share.load_error.body')}
              </ErrorBox>
            )}
            <Button variant="secondary" size="sm" onClick={() => void start()}>
              {t('common.try_again')}
            </Button>
          </div>
        ) : startCode ? (
          <>
            <TransferCode label={t('car_sell.code_heading')} code={startCode} />
            <p className="text-body-sm text-muted">{t('car_sell.code_body')}</p>
          </>
        ) : (
          <VehicleSkeleton rows={1} />
        )}
      </Screen>
    );
  } else if (step === 'accept' || !acceptance) {
    const shown = failure && ACCEPTANCE[failure.kind];
    // Opened on a kept sale, there's no transfer code to go back to.
    const opened = resuming && !startCode;
    content = (
      <Screen
        actions={
          <ActionBar>
            <Button variant="secondary" onClick={opened ? leave : () => setStep('code')}>
              {t(opened ? 'common.cancel' : 'common.back')}
            </Button>
            <Button onClick={accept} disabled={!pasted.trim()}>
              {t('common.continue')}
            </Button>
          </ActionBar>
        }
      >
        {header}
        {opened && !shown && (
          <div className="flex flex-col items-start gap-2">
            <Notice>{t('car_sell.resume')}</Notice>
            {/* A new sale is the person's own step: its transfer code sweeps. */}
            <Button variant="ghost" size="sm" onClick={startOver}>
              {t('car_sell.start_again')}
            </Button>
          </div>
        )}
        {shown && <ErrorBox title={t(shown.title)}>{t(shown.body)}</ErrorBox>}
        <TextField
          label={t('car_sell.accept_label')}
          hint={t('car_sell.accept_hint')}
          error={pasteError && t(pasteError)}
          value={pasted}
          onValueChange={(value) => {
            setPasted(value);
            setPasteError(null);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') accept();
          }}
          autoComplete="off"
          spellCheck={false}
        />
      </Screen>
    );
  } else {
    const shown = failure && (locked ? SHOWN_LOCKED : SHOWN)[failure.kind];
    // Start again withdraws a kept summary grant with a new transfer code; once
    // an attempt may have landed, Try again finishes that sale instead.
    const again = failure?.kind === 'grant_kept' && !locked;
    // Once locked, the way on is Try again: it finishes that sale, with its choice.
    const retry = (!!shown || locked) && !again;
    // A sale that may have landed keeps its choice (locked): Try again finishes it.
    const choose = (next: boolean) => {
      if (selling || locked || next === erasable) return;
      setErasable(next);
      // Another choice is confirmed afresh, never sent by Try again.
      if (shown) setFailure(null);
    };
    content = (
      <Screen
        actions={
          <ActionBar>
            {/* Locked, nothing goes back to change it: Not now leaves, read again. */}
            {locked ? (
              <Button variant="secondary" onClick={onDone} disabled={selling}>
                {t('cars.not_now')}
              </Button>
            ) : (
              <Button
                variant="secondary"
                onClick={() => setStep('accept')}
                disabled={selling}
              >
                {t('common.back')}
              </Button>
            )}
            {again ? (
              <Button onClick={startAgain}>{t('car_sell.start_again')}</Button>
            ) : (
              <Button
                variant="destructive"
                onClick={() => (retry ? void run() : setConfirming(true))}
                loading={selling}
                loadingLabel={t('car_sell.selling')}
              >
                {retry ? t('common.try_again') : t('car_sell.sell_action')}
              </Button>
            )}
          </ActionBar>
        }
      >
        {header}
        {shown && <ErrorBox title={t(shown.title)}>{t(shown.body)}</ErrorBox>}
        {failure?.kind === 'cancelled' && (
          <Notice role="status">
            {t(locked ? 'car_sell.locked.cancelled' : 'car_sell.cancelled')}
          </Notice>
        )}
        <fieldset
          className="flex flex-col gap-1.5"
          aria-labelledby={legendId}
          aria-describedby={locked ? lockedWhyId : undefined}
        >
          <legend id={legendId} className="mb-2.5 text-body-sm font-medium text-ink">
            {t('car_sell.choice')}
          </legend>
          {locked && (
            <p id={lockedWhyId} className="text-label font-normal text-muted">
              {t('car_sell.locked.why')}
            </p>
          )}
          {CHOICES.map((choice) => (
            <ChoiceOption
              key={String(choice.erasable)}
              choice={choice}
              name={groupName}
              checked={erasable === choice.erasable}
              disabled={locked}
              onChange={choose}
            />
          ))}
        </fieldset>
        <Notice>{t('car_sell.summary_note')}</Notice>
        <Dialog
          open={confirming}
          onClose={closeConfirm}
          role="alertdialog"
          title={t('car_sell.confirm.title', { vehicle })}
          description={t('car_sell.confirm.body', { choice: t(choiceTitle(erasable)) })}
        >
          {/* Who it goes to, for the two to compare with the buyer's own screen. */}
          <p className="mb-4 text-body-sm text-muted wrap-anywhere">
            {t('car_sell.confirm.buyer', { account: shortDid(acceptance.to) })}
          </p>
          <div className="flex flex-col gap-2">
            <Button variant="destructive" fullWidth onClick={() => void run()}>
              {t('car_sell.sell_action')}
            </Button>
            <Button variant="secondary" fullWidth onClick={closeConfirm} data-autofocus>
              {t('car_sell.confirm.keep')}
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
    </div>
  );
};

export default SellCar;
