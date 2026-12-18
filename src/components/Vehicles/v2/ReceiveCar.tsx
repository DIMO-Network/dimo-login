import React, { useEffect, useRef, useState } from 'react';
import { captureException } from '@sentry/react';
import { InformationCircleIcon } from '@heroicons/react/24/outline';

import { useT, type TranslationKey } from '../../../i18n';
import type { V2User } from '../../../services/v2/accountsV2';
import { isExpected } from '../../../services/v2/carChange';
import {
  claimCar,
  readTransferStart,
  receiveCar,
  transferFailure,
  type TransferFailure,
} from '../../../services/v2/carTransfer';
import type { CarState } from '../../../services/v2/cars';
import {
  ActionBar,
  Button,
  Dots,
  DoneHeader,
  ErrorBox,
  Notice,
  Screen,
  ScreenHeader,
  StatusChip,
  TextField,
} from '../../ui';
import './carCopy';
import { shortDid } from './CarList';
import { TransferCode } from './TransferCode';
import { useCarSession } from './useCarSession';
import { useStepFocus } from './useStepFocus';

/** How often the screen asks whether the sale landed. */
export const RECEIVE_POLL_MS = 5_000;

type Copy = { title: TranslationKey; body?: TranslationKey };

// A transfer code that can't be accepted, shown on its step: another code may do.
const REFUSED: Partial<Record<TransferFailure['kind'], Copy>> = {
  stale: { title: 'car_receive.stale.title', body: 'car_receive.stale.body' },
  self: { title: 'car_receive.self.title' },
  unknown_car: { title: 'car_receive.unknown.title', body: 'car_receive.unknown.body' },
  deleted: { title: 'car_receive.deleted.title', body: 'car_receive.deleted.body' },
  failed: { title: 'car_receive.error.title', body: 'car_receive.error.body' },
};

// A sale that can never land: waiting ends.
const ENDED: Partial<Record<TransferFailure['kind'], Copy>> = {
  not_controlled: {
    title: 'car_receive.not_controlled.title',
    body: 'car_receive.not_controlled.body',
  },
  deleted: { title: 'car_receive.deleted.title', body: 'car_receive.deleted.body' },
  unknown_car: { title: 'car_receive.unknown.title', body: 'car_receive.unknown.body' },
};

// The car as claimCar gives it once the sale landed: Active, or deleted since.
const ARRIVED: Partial<Record<CarState, { tone: 'on' | 'off'; label: TranslationKey }>> =
  {
    'active': { tone: 'on', label: 'cars.active' },
    'deleted-soft': { tone: 'off', label: 'cars.deleted_soft' },
    'deleted-hard': { tone: 'off', label: 'cars.deleted_hard' },
  };

/**
 * Receive a car someone sells or transfers to the person (v2, design L2):
 * paste the seller's transfer code, read on the device first (a code that
 * isn't one says so without a session check), which acceptTransfer accepts
 * (it writes the person's opening, so the car lists Incoming from then on),
 * then the acceptance code for the seller, while the screen asks every
 * `pollMs` whether the sale landed (claimCar), then the car in its state. A
 * failed check is asked again and reported once per run of failures; a closed
 * passkey prompt stops the asking until Check again; a sale that can never
 * land (sold to someone else, or the car deleted) ends the wait. Closing the
 * screen while waiting leaves the car Incoming until the seller finishes.
 * Every car call runs useCarSession first, as the other car screens do. The
 * person's outcomes (an out-of-date code, their own car, a closed prompt) are
 * shown, never reported.
 */
export const ReceiveCar = ({
  user,
  onCancel,
  onDone,
  pollMs = RECEIVE_POLL_MS,
}: {
  user: V2User;
  /** Nothing was accepted: back to the list. */
  onCancel: () => void;
  /** A code was accepted (the car is Incoming, or arrived): back to the list. */
  onDone: () => void;
  pollMs?: number;
}) => {
  const t = useT();
  const ready = useCarSession();

  const [pasted, setPasted] = useState('');
  const [pasteError, setPasteError] = useState(false);
  const [accepting, setAccepting] = useState(false);
  const [refused, setRefused] = useState<TransferFailure | null>(null);
  const [received, setReceived] = useState<{
    car: string;
    to: string;
    code: string;
  } | null>(null);
  const [arrived, setArrived] = useState<CarState | null>(null);
  const [ended, setEnded] = useState<Copy | null>(null);
  // Asking stopped (a closed passkey prompt) until Check again.
  const [paused, setPaused] = useState(false);
  const running = useRef(false);
  const checkNow = useRef(false);
  const reported = useRef(false);

  const view = arrived ? 'done' : ended ? 'ended' : received ? 'wait' : 'paste';
  const root = useStepFocus(view);

  const accept = async () => {
    if (!pasted.trim() || running.current) return;
    running.current = true;
    setAccepting(true);
    setPasteError(false);
    setRefused(null);
    try {
      const start = readTransferStart(pasted);
      if (!(await ready())) return;
      setReceived(await receiveCar(user, start));
    } catch (error) {
      const failed = transferFailure(error);
      if (failed.kind === 'code_invalid') {
        setPasteError(true);
      } else {
        if (!isExpected(failed)) captureException(error);
        setRefused(failed);
      }
    } finally {
      running.current = false;
      setAccepting(false);
    }
  };

  // While the acceptance code is shown: ask whether the sale landed.
  useEffect(() => {
    if (!received || arrived || ended || paused) return undefined;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const check = async () => {
      try {
        // Sent to sign in: the wait stops; the car stays Incoming.
        if (!(await ready()) || stopped) return;
        const { state } = await claimCar(user, received.car);
        if (!stopped) setArrived(state);
      } catch (error) {
        if (stopped) return;
        const failed = transferFailure(error);
        const end = ENDED[failed.kind];
        if (end) {
          setEnded(end);
          return;
        }
        // A closed prompt would only open again: asking stops until Check again.
        if (failed.kind === 'cancelled') {
          setPaused(true);
          return;
        }
        if (failed.kind === 'not_yet') {
          reported.current = false;
        } else if (!reported.current) {
          // Once per run of failures, not every check.
          reported.current = true;
          captureException(error);
        }
        timer = setTimeout(() => void check(), pollMs);
      }
    };
    const delay = checkNow.current ? 0 : pollMs;
    checkNow.current = false;
    timer = setTimeout(() => void check(), delay);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [received, arrived, ended, paused, pollMs]);

  const checkAgain = () => {
    checkNow.current = true;
    setPaused(false);
  };

  const doneBar = (
    <ActionBar>
      <Button onClick={onDone}>{t('cars.done')}</Button>
    </ActionBar>
  );
  const header = <ScreenHeader title={t('car_receive.title')} />;

  let content: React.ReactNode;
  if (arrived && received) {
    const chip = ARRIVED[arrived];
    content = (
      <Screen actions={doneBar}>
        <DoneHeader title={t('car_receive.done.title')}>
          {t('car_receive.done.body')}
        </DoneHeader>
        <div className="flex min-w-0 items-center justify-between gap-3 rounded-control bg-card px-3 py-2.5">
          <span className="text-body-sm font-medium text-ink wrap-anywhere">
            {shortDid(received.car)}
          </span>
          {chip && <StatusChip tone={chip.tone}>{t(chip.label)}</StatusChip>}
        </div>
      </Screen>
    );
  } else if (ended) {
    content = (
      <Screen actions={doneBar}>
        <DoneHeader
          tone="neutral"
          icon={<InformationCircleIcon className="size-[26px]" />}
          title={t(ended.title)}
        >
          {ended.body && t(ended.body)}
        </DoneHeader>
      </Screen>
    );
  } else if (received) {
    content = (
      <Screen
        actions={
          <ActionBar>
            <Button variant="secondary" onClick={onDone}>
              {t('common.close')}
            </Button>
          </ActionBar>
        }
      >
        {header}
        <TransferCode label={t('car_receive.code_heading')} code={received.code} />
        <p className="text-body-sm text-muted">{t('car_receive.code_body')}</p>
        {/* The car and this account, for the two to compare with the seller's screen. */}
        <div className="flex flex-col gap-0.5 text-body-sm text-muted wrap-anywhere">
          <p>{t('car_receive.vehicle', { car: shortDid(received.car) })}</p>
          <p>{t('car_receive.account', { account: shortDid(received.to) })}</p>
        </div>
        {paused ? (
          <div className="flex flex-col items-start gap-2">
            <Notice role="status">{t('car_receive.paused')}</Notice>
            <Button variant="secondary" size="sm" onClick={checkAgain}>
              {t('car_receive.check_again')}
            </Button>
          </div>
        ) : (
          <Notice role="status" icon={<Dots />}>
            {t('car_receive.waiting')}
          </Notice>
        )}
        <p className="text-label font-normal text-muted">{t('car_receive.leave_note')}</p>
      </Screen>
    );
  } else {
    const shown =
      refused && refused.kind !== 'cancelled'
        ? (REFUSED[refused.kind] ?? REFUSED.failed)
        : undefined;
    content = (
      <Screen
        actions={
          <ActionBar>
            <Button variant="secondary" onClick={onCancel} disabled={accepting}>
              {t('common.cancel')}
            </Button>
            <Button
              onClick={() => void accept()}
              loading={accepting}
              loadingLabel={t('car_receive.checking')}
              disabled={!pasted.trim()}
            >
              {t('common.continue')}
            </Button>
          </ActionBar>
        }
      >
        {header}
        {shown && (
          <ErrorBox title={t(shown.title)}>{shown.body && t(shown.body)}</ErrorBox>
        )}
        {refused?.kind === 'cancelled' && (
          <Notice role="status">{t('car_receive.cancelled')}</Notice>
        )}
        <TextField
          label={t('car_receive.paste_label')}
          hint={t('car_receive.paste_hint')}
          error={pasteError ? t('car_receive.code_invalid') : undefined}
          value={pasted}
          onValueChange={(value) => {
            setPasted(value);
            setPasteError(false);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') void accept();
          }}
          autoComplete="off"
          spellCheck={false}
          disabled={accepting}
        />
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

export default ReceiveCar;
