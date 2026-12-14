import React, { useId, useState } from 'react';
import { captureException } from '@sentry/react';
import { InboxArrowDownIcon } from '@heroicons/react/24/outline';

import { useT, type TranslationKey } from '../../../i18n';
import type { CarDetails } from '../../../services/v2/carDetails';
import {
  canShare,
  finishCar,
  type CarEntry,
  type CarState,
} from '../../../services/v2/cars';
import type { V2User } from '../../../services/v2/accountsV2';
import { Button, Checkbox, ErrorBox, StatusChip } from '../../ui';
import { cn } from '../../ui/cn';
import { VehicleTile } from '../VehicleRow';
import './carCopy';
import { useCarSession } from './useCarSession';

/**
 * A car by a short form of its DID (`did:dimo:abcdef…wxyz`), for a car whose
 * details (its name) can't be read. A DID too short to shorten is shown whole.
 */
export const shortDid = (did: string): string => {
  const at = did.indexOf(':', 4) + 1;
  const id = did.slice(at);
  return at > 0 && id.length > 12 ? `${did.slice(0, at + 6)}…${id.slice(-4)}` : did;
};

/** A car's name: the one in its details, else its short DID. */
export const carName = (did: string, details?: CarDetails): string =>
  details?.name ?? shortDid(did);

/**
 * The make, model and year in a car's details ("2021 Ford Bronco"), shown
 * under its name; none when they have none, or when the name says just that.
 */
export const useMakeModelYear = () => {
  const t = useT();
  return (details?: CarDetails): string | undefined => {
    if (!details) return undefined;
    const { year, make, model } = details;
    if (!year && !make && !model) return undefined;
    const line = t('vehicle.name', {
      year: year ?? '',
      make: make ?? '',
      model: model ?? '',
    })
      .replace(/\s+/g, ' ')
      .trim();
    return line.toLowerCase() === details.name.trim().toLowerCase() ? undefined : line;
  };
};

// A finished car that can't be shared (any more, or yet) says why, as an
// unfinished one does: moved to another of the person's accounts, or on its
// way to them (a sale or move that hasn't landed).
const STATE_LABEL: Partial<Record<CarState, TranslationKey>> = {
  'deleted-soft': 'cars.deleted_soft',
  'deleted-hard': 'cars.deleted_hard',
  'sold': 'cars.sold',
  'moved': 'cars.moved',
  'incoming': 'cars.incoming',
};

/**
 * One car, laid out as VehicleRow lays out a vehicle: a selectable row is a
 * checkbox whose label is the whole row, and the action stays its own control.
 */
const CarRow = ({
  did,
  details,
  selectable,
  selected,
  onToggle,
  status,
  action,
}: {
  did: string;
  details?: CarDetails;
  selectable: boolean;
  selected: boolean;
  onToggle: () => void;
  status?: React.ReactNode;
  action: React.ReactNode;
}) => {
  const id = useId();
  const makeModelYear = useMakeModelYear()(details);
  const Text = selectable ? 'label' : 'span';
  return (
    <div
      className={cn(
        'flex min-w-0 items-center gap-3 rounded-control bg-card px-3 py-2.5 transition-[background-color,box-shadow] duration-150',
        selectable && 'hover:bg-control',
        selected && 'bg-control shadow-selected',
      )}
    >
      {selectable && <Checkbox id={id} checked={selected} onChange={onToggle} />}
      <Text
        {...(selectable && { htmlFor: id })}
        title={did}
        className={cn(
          'flex min-w-0 flex-1 items-center gap-3',
          selectable && 'cursor-pointer',
        )}
      >
        <VehicleTile make={details?.make ?? details?.name ?? '#'} muted={!!status} />
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="text-body-sm font-medium text-ink wrap-anywhere">
            {carName(did, details)}
          </span>
          {makeModelYear && (
            <span className="text-label font-normal text-muted wrap-anywhere">
              {makeModelYear}
            </span>
          )}
          {status && (
            <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-label font-normal text-muted">
              {status}
            </span>
          )}
        </span>
      </Text>
      {action}
    </div>
  );
};

/**
 * The person's cars (v2), each by its name with its make, model and year
 * under it, or by its short DID without details. A finished car can be
 * managed, and chosen (with `onToggle`) only while it can be shared (active);
 * a deleted (soft or hard), sold, moved or incoming one says so. One whose
 * DID wasn't submitted says so and offers Finish, which submits it and then
 * calls `onChanged`. With `onReceive`, the list ends with Receive a vehicle
 * (a car someone sells or transfers to the person).
 */
export const CarList = ({
  user,
  cars,
  selected = [],
  onToggle,
  onManage,
  onChanged,
  onReceive,
  details = {},
  disabled = false,
}: {
  user: V2User;
  cars: CarEntry[];
  /** Each car's details, by DID: a car without shows its short DID. */
  details?: Record<string, CarDetails>;
  selected?: string[];
  onToggle?: (car: string) => void;
  onManage: (car: string) => void;
  onChanged: () => void;
  /** Opens the receive flow (ReceiveCar). */
  onReceive?: () => void;
  disabled?: boolean;
}) => {
  const t = useT();
  const ready = useCarSession();
  const [finishing, setFinishing] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  const finish = async (car: string) => {
    if (finishing) return;
    setFinishing(car);
    setFailed(false);
    try {
      if (!(await ready())) return;
      await finishCar(user, car);
      onChanged();
    } catch (error) {
      captureException(error);
      setFailed(true);
    } finally {
      setFinishing(null);
    }
  };

  return (
    <div className="flex flex-col gap-1.5">
      {failed && (
        <ErrorBox title={t('cars.finish_error')}>{t('share.load_error.body')}</ErrorBox>
      )}
      {cars.map((car) => {
        const { did, finished, state } = car;
        const name = carName(did, details[did]);
        const selectable = !!onToggle && canShare(car);
        const label = STATE_LABEL[state];
        return finished ? (
          <CarRow
            key={did}
            did={did}
            details={details[did]}
            selectable={selectable}
            selected={selectable && selected.includes(did)}
            onToggle={() => onToggle?.(did)}
            status={
              label && (
                <StatusChip tone={state === 'incoming' ? 'pending' : 'off'}>
                  {t(label)}
                </StatusChip>
              )
            }
            action={
              <Button
                variant="secondary"
                size="sm"
                onClick={() => onManage(did)}
                disabled={disabled}
                aria-label={t('vehicle.manage_label', { vehicle: name })}
              >
                {t('vehicle.manage')}
              </Button>
            }
          />
        ) : (
          <CarRow
            key={did}
            did={did}
            details={details[did]}
            selectable={false}
            selected={false}
            onToggle={() => {}}
            status={<StatusChip tone="pending">{t('cars.unfinished')}</StatusChip>}
            action={
              <Button
                variant="secondary"
                size="sm"
                onClick={() => finish(did)}
                loading={finishing === did}
                disabled={disabled || (!!finishing && finishing !== did)}
                aria-label={t('cars.finish_label', { vehicle: name })}
              >
                {t('cars.finish')}
              </Button>
            }
          />
        );
      })}
      {/* Laid out as Add a vehicle (AddCar), which follows the list. */}
      {onReceive && (
        <button
          type="button"
          onClick={() => !disabled && onReceive()}
          aria-disabled={disabled || undefined}
          className="flex items-center gap-3 rounded-control border border-dashed border-outline px-3 py-2.5 text-left text-body-sm font-medium text-ink transition-colors hover:bg-card aria-disabled:cursor-not-allowed aria-disabled:opacity-60"
        >
          <span className="flex size-9 shrink-0 items-center justify-center rounded-control bg-card">
            <InboxArrowDownIcon className="size-[18px]" aria-hidden="true" />
          </span>
          {t('cars.receive')}
        </button>
      )}
    </div>
  );
};

export default CarList;
