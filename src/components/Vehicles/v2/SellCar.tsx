import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { captureException } from '@sentry/react';
import { InformationCircleIcon } from '@heroicons/react/24/outline';

import { useUIManager } from '../../../context/UIManagerContext';
import { useT, type TranslationKey } from '../../../i18n';
import type { V2User } from '../../../services/v2/accountsV2';
import type { CarDetails } from '../../../services/v2/carDetails';
import {
  readAcceptance,
  sellCar,
  startSale,
  type TransferAcceptance,
  transferFailure,
  type TransferFailure,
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
import { carName, useMakeModelYear } from './CarList';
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
        'flex cursor-pointer items-start gap-3 rounded-control bg-card px-3 py-2.5 transition-[background-color,box-shadow] duration-150 hover:bg-control',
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
        className="mt-0.5 size-4 shrink-0 cursor-pointer accent-ink"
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
 * choice as `erasable`). A refused sale says so and sells nothing; one whose
 * outcome is unknown is finished by Try again, which never sells twice.
 * Every car call runs useCarSession first, as the other car screens do.
 * `onDone` once the car is sold, or isn't the person's to sell.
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
  /** The car was sold, or isn't the person's: back to the list. */
  onDone: () => void;
}) => {
  const t = useT();
  const legendId = useId();
  const groupName = useId();
  const ready = useCarSession();
  const { setBusy } = useUIManager();
  const vehicle = carName(car, details);
  const makeModelYear = useMakeModelYear()(details);

  const [step, setStep] = useState<'code' | 'accept' | 'choose'>('code');
  const [startCode, setStartCode] = useState<string | null>(null);
  const [startFailed, setStartFailed] = useState(false);
  const [pasted, setPasted] = useState('');
  const [pasteError, setPasteError] = useState<TranslationKey | null>(null);
  const [acceptance, setAcceptance] = useState<TransferAcceptance | null>(null);
  const [erasable, setErasable] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [selling, setSelling] = useState(false);
  const [failure, setFailure] = useState<TransferFailure | null>(null);
  const [sold, setSold] = useState<{ erasable: boolean } | null>(null);
  const running = useRef(false);
  const closeConfirm = useCallback(() => setConfirming(false), []);

  const endedBody = failure ? ENDED[failure.kind] : undefined;
  const view = sold ? 'done' : endedBody ? 'ended' : step;
  const root = useStepFocus(view);

  // The transfer code: on opening, and again for Try again or Start again.
  const start = async () => {
    if (running.current) return;
    running.current = true;
    setStartFailed(false);
    try {
      if (!(await ready())) return;
      setStartCode(await startSale(user, car));
    } catch (error) {
      captureException(error);
      const failed = transferFailure(error);
      if (ENDED[failed.kind]) setFailure(failed);
      else setStartFailed(true);
    } finally {
      running.current = false;
    }
  };

  useEffect(() => {
    void start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const startAgain = () => {
    setFailure(null);
    setAcceptance(null);
    setPasted('');
    setStartCode(null);
    setStep('code');
    void start();
  };

  // The acceptance code is read here, without a call.
  const accept = () => {
    setPasteError(null);
    setFailure(null);
    try {
      setAcceptance(readAcceptance(car, pasted));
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
      await sellCar(user, car, acceptance, erasable);
      setSold({ erasable });
    } catch (error) {
      captureException(error);
      const failed = transferFailure(error);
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
          {t(sold.erasable ? 'car_sell.done.erasable' : 'car_sell.done.keep')}
        </DoneHeader>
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
            <Button variant="secondary" onClick={onCancel}>
              {t('common.cancel')}
            </Button>
            <Button onClick={() => setStep('accept')} disabled={!startCode}>
              {t('common.continue')}
            </Button>
          </ActionBar>
        }
      >
        {header}
        {startFailed ? (
          <div className="flex flex-col items-start gap-2">
            <ErrorBox title={t('car_sell.code_error')}>
              {t('share.load_error.body')}
            </ErrorBox>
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
    content = (
      <Screen
        actions={
          <ActionBar>
            <Button variant="secondary" onClick={() => setStep('code')}>
              {t('common.back')}
            </Button>
            <Button onClick={accept} disabled={!pasted.trim()}>
              {t('common.continue')}
            </Button>
          </ActionBar>
        }
      >
        {header}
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
    const shown = failure && SHOWN[failure.kind];
    const again = failure?.kind === 'grant_kept';
    const retry = !!shown && !again;
    // A sale that may have landed keeps its choice: Try again finishes that sale.
    const locked = failure?.kind === 'failed';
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
            <Button
              variant="secondary"
              onClick={() => setStep('accept')}
              disabled={selling}
            >
              {t('common.back')}
            </Button>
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
          <Notice role="status">{t('car_sell.cancelled')}</Notice>
        )}
        <fieldset className="flex flex-col gap-1.5" aria-labelledby={legendId}>
          <legend id={legendId} className="mb-2.5 text-body-sm font-medium text-ink">
            {t('car_sell.choice')}
          </legend>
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
