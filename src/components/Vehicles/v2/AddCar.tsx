import React, { useRef, useState } from 'react';
import { captureException } from '@sentry/react';
import { PlusIcon } from '@heroicons/react/24/outline';

import { useT } from '../../../i18n';
import { addCar, type CarEntry } from '../../../services/v2/cars';
import type { V2User } from '../../../services/v2/accountsV2';
import { Dots, ErrorBox } from '../../ui';
import { useCarSession } from './useCarSession';

/**
 * Adds a car (v2). With `onStart` (car details configured), the button opens
 * the add-a-vehicle screen, which asks for the make, model, year or VIN and a
 * name. Without, one press adds a car with no details, once per press
 * however often it's pressed meanwhile; then `onAdded` refreshes the list.
 */
export const AddCar = ({
  user,
  onAdded,
  onStart,
  disabled = false,
}: {
  user: V2User;
  onAdded: (car: CarEntry) => void;
  onStart?: () => void;
  disabled?: boolean;
}) => {
  const t = useT();
  const ready = useCarSession();
  const running = useRef(false);
  const [adding, setAdding] = useState(false);
  const [failed, setFailed] = useState(false);

  const add = async () => {
    if (running.current || disabled) return;
    if (onStart) {
      onStart();
      return;
    }
    running.current = true;
    setAdding(true);
    setFailed(false);
    try {
      if (!(await ready())) return;
      const car = await addCar(user);
      // Listed as not finished, for Finish to complete; Sentry hears why.
      if (!car.finished) captureException(car.error);
      onAdded(car);
    } catch (error) {
      captureException(error);
      setFailed(true);
    } finally {
      running.current = false;
      setAdding(false);
    }
  };

  return (
    <div className="flex flex-col gap-1.5">
      {failed && (
        <ErrorBox title={t('cars.add_error')}>{t('share.load_error.body')}</ErrorBox>
      )}
      <button
        type="button"
        onClick={add}
        aria-busy={adding || undefined}
        aria-disabled={adding || disabled || undefined}
        className="flex items-center gap-3 rounded-control border border-dashed border-outline px-3 py-2.5 text-left text-body-sm font-medium text-ink transition-colors hover:bg-card aria-disabled:cursor-not-allowed aria-disabled:opacity-60"
      >
        <span className="flex size-9 shrink-0 items-center justify-center rounded-control bg-card">
          {adding ? <Dots /> : <PlusIcon className="size-[18px]" aria-hidden="true" />}
        </span>
        {adding ? t('cars.adding') : t('share.add_vehicle')}
      </button>
    </div>
  );
};

export default AddCar;
