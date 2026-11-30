import React, { useId, useState } from 'react';
import { captureException } from '@sentry/react';

import { useT } from '../../../i18n';
import { finishCar, type CarEntry } from '../../../services/v2/cars';
import type { V2User } from '../../../services/v2/accountsV2';
import { Button, Checkbox, ErrorBox, StatusChip } from '../../ui';
import { cn } from '../../ui/cn';
import { VehicleTile } from '../VehicleRow';
import { useCarSession } from './useCarSession';

/**
 * A car by a short form of its DID (`did:dimo:abcdef…wxyz`), until phase 2
 * gives cars names. A DID too short to shorten is shown whole.
 */
export const shortDid = (did: string): string => {
  const at = did.indexOf(':', 4) + 1;
  const id = did.slice(at);
  return at > 0 && id.length > 12 ? `${did.slice(0, at + 6)}…${id.slice(-4)}` : did;
};

/**
 * One car, laid out as VehicleRow lays out a vehicle: a selectable row is a
 * checkbox whose label is the whole row, and the action stays its own control.
 */
const CarRow = ({
  did,
  selectable,
  selected,
  onToggle,
  status,
  action,
}: {
  did: string;
  selectable: boolean;
  selected: boolean;
  onToggle: () => void;
  status?: React.ReactNode;
  action: React.ReactNode;
}) => {
  const id = useId();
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
        <VehicleTile make="#" muted={!!status} />
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="text-body-sm font-medium text-ink wrap-anywhere">
            {shortDid(did)}
          </span>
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
 * The person's cars (v2). A finished car can be chosen (with `onToggle`) and
 * managed; one whose DID wasn't submitted says so and offers Finish, which
 * submits it and then calls `onChanged`.
 */
export const CarList = ({
  user,
  cars,
  selected = [],
  onToggle,
  onManage,
  onChanged,
  disabled = false,
}: {
  user: V2User;
  cars: CarEntry[];
  selected?: string[];
  onToggle?: (car: string) => void;
  onManage: (car: string) => void;
  onChanged: () => void;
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
      {cars.map(({ did, finished }) => {
        const name = shortDid(did);
        return finished ? (
          <CarRow
            key={did}
            did={did}
            selectable={!!onToggle}
            selected={selected.includes(did)}
            onToggle={() => onToggle?.(did)}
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
    </div>
  );
};

export default CarList;
