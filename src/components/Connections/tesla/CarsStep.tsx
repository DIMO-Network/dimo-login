import React, { useId, useState } from 'react';

import type { ListedCar, TeslaConnect } from '../../../hooks/useTeslaConnect';
import { useT } from '../../../i18n';
import { Button } from '../../ui';
import { cn } from '../../ui/cn';
import { useVehicleName, VehicleTile } from '../../Vehicles/VehicleRow';
import { TeslaScreen } from './TeslaScreen';

const CarOption: React.FC<{
  car: ListedCar;
  group: string;
  selected: boolean;
  onSelect: () => void;
}> = ({ car, group, selected, onSelect }) => {
  const t = useT();
  const name = useVehicleName();
  return (
    <label
      className={cn(
        'flex min-w-0 cursor-pointer items-center gap-3 rounded-control bg-card px-3 py-2.5 transition-[background-color,box-shadow] duration-150 hover:bg-control has-focus-visible:ring-[3px] has-focus-visible:ring-accent-soft',
        selected && 'bg-control shadow-selected',
      )}
    >
      <input
        type="radio"
        name={group}
        checked={selected}
        onChange={onSelect}
        className="m-0 size-[18px] shrink-0 cursor-pointer appearance-none rounded-full border border-control-border bg-sheet checked:border-[5px] checked:border-ink focus-visible:outline-hidden"
      />
      <VehicleTile make={car.make} />
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="text-body-sm font-medium text-ink wrap-anywhere">
          {name(car)}
        </span>
        <span className="text-label font-normal text-muted">
          {t('tesla.cars.vin', { end: car.vin.slice(-4) })}{' '}
          <span aria-hidden="true">·</span> {t(`tesla.cars.${car.status}`)}
        </span>
      </span>
    </label>
  );
};

/** The Tesla account's cars: pick the one to connect. */
export const CarsStep: React.FC<{ tesla: TeslaConnect; cars: ListedCar[] }> = ({
  tesla,
  cars,
}) => {
  const t = useT();
  const group = useId();
  const { wanted } = tesla;
  const suggested =
    cars.find(({ vin }) => vin === wanted?.vin) ??
    cars.find(({ definitionId }) => definitionId === wanted?.definitionId) ??
    (cars.length === 1 ? cars[0] : undefined);
  const [picked, setPicked] = useState(suggested?.vin);
  const car = cars.find(({ vin }) => vin === picked);
  const otherAccount = () => tesla.goToTesla({ anotherAccount: true });

  if (!cars.length) {
    return (
      <TeslaScreen
        title={t('tesla.cars.none.title')}
        storageBlocked={tesla.storageBlocked}
        primary={{
          label: t('tesla.other_account'),
          onClick: otherAccount,
          loading: tesla.leaving,
        }}
        secondary={{ label: t('tesla.to_vehicles'), onClick: tesla.leave }}
      >
        <p className="text-body-sm text-fg">{t('tesla.cars.none.body')}</p>
      </TeslaScreen>
    );
  }

  return (
    <TeslaScreen
      title={t('tesla.cars.title')}
      storageBlocked={tesla.storageBlocked}
      primary={{
        label:
          car?.status === 'connected' ? t('common.continue') : t('tesla.cars.connect'),
        onClick: () => car && tesla.choose(car),
        disabled: !car || tesla.leaving,
      }}
      hint={car ? undefined : t('tesla.cars.hint')}
    >
      {cars.length > 1 && <p className="text-body-sm text-fg">{t('tesla.cars.body')}</p>}
      <div
        role="radiogroup"
        aria-label={t('tesla.cars.title')}
        className="flex flex-col gap-1.5"
      >
        {cars.map((listed) => (
          <CarOption
            key={listed.vin}
            car={listed}
            group={group}
            selected={listed.vin === picked}
            onSelect={() => setPicked(listed.vin)}
          />
        ))}
      </div>
      <Button
        variant="ghost"
        size="sm"
        className="self-start"
        onClick={otherAccount}
        loading={tesla.leaving}
        loadingLabel={t('tesla.other_account')}
      >
        {t('tesla.other_account')}
      </Button>
    </TeslaScreen>
  );
};
