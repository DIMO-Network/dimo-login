import React, { useRef, useState } from 'react';
import { captureException } from '@sentry/react';

import { useT } from '../../../i18n';
import type { DeviceDefinition } from '../../../models/deviceDefinitions';
import {
  NAME_MAX_LENGTH,
  saveCarDetails,
  type CarDetails,
} from '../../../services/v2/carDetails';
import { addCar, finishCar, type CarEntry } from '../../../services/v2/cars';
import type { V2User } from '../../../services/v2/accountsV2';
import { normalizeVin, validateVin } from '../../../utils/vin';
import {
  ActionBar,
  Button,
  ErrorBox,
  Screen,
  ScreenHeader,
  SegmentedControl,
  TextField,
} from '../../ui';
import { DefinitionPicker } from './DefinitionPicker';
import { useCarSession } from './useCarSession';

type Tab = 'make-model' | 'vin';

/** What the screen ends with: the car added, and the details saved for it, if they were. */
export type AddedCar = { car: string; details?: CarDetails };

const nameLength = (name: string) => [...name.trim()].length;

/**
 * Add a vehicle (v2) with its details, ported from DIMO Driver's
 * EnterVehicleDetails: find it by make, model and year, or enter its VIN and
 * then still pick the make, model and year (no VIN decode in v2); its name
 * starts as the picked definition's and can be changed (until changed, a new
 * pick renames it). Add creates the car (addCar, finishing it if its DID
 * wasn't submitted), then saves its details through din. A save that fails
 * keeps the car: Try again saves again, Back leaves it without details.
 * Shown only while details are configured (carDetailsEnabled).
 */
export const AddCarDetails = ({
  user,
  onBack,
  onDone,
}: {
  user: V2User;
  /** Nothing was added. */
  onBack: () => void;
  /** The car was added, with its details or (Back after a failed save) without. */
  onDone: (added: AddedCar) => void;
}) => {
  const t = useT();
  const ready = useCarSession();
  const [tab, setTab] = useState<Tab>('make-model');
  const [vin, setVin] = useState('');
  const [definition, setDefinition] = useState<DeviceDefinition | null>(null);
  const [name, setName] = useState('');
  const [nameEdited, setNameEdited] = useState(false);
  const [busy, setBusy] = useState(false);
  const [addFailed, setAddFailed] = useState(false);
  // The car once it exists, and the details still to save for it.
  const [added, setAdded] = useState<{ car: CarEntry; details: CarDetails } | null>(null);
  const [saveFailed, setSaveFailed] = useState(false);
  const running = useRef(false);

  const vinValid = validateVin(vin);
  const showPicker = tab === 'make-model' || vinValid;
  const nameValid = nameLength(name) >= 1 && nameLength(name) <= NAME_MAX_LENGTH;
  const canAdd = showPicker && !!definition && nameValid;

  const switchTab = (next: Tab) => {
    setTab(next);
    // The VIN goes with its tab, as in DIMO Driver; the pick stays.
    if (next === 'make-model') setVin('');
  };

  const pick = (picked: DeviceDefinition) => {
    setDefinition(picked);
    if (!nameEdited) setName(picked.name);
  };

  /** Finishes the car if need be, then saves its details. */
  const complete = async (car: CarEntry, details: CarDetails) => {
    setSaveFailed(false);
    try {
      let current = car;
      if (!current.finished) {
        await finishCar(user, current.did);
        current = { did: current.did, finished: true, state: 'active' };
        setAdded({ car: current, details });
      }
      const saved = await saveCarDetails(user, current.did, details);
      onDone({ car: current.did, ...(saved && { details }) });
    } catch (error) {
      captureException(error);
      setSaveFailed(true);
    }
  };

  const add = async () => {
    if (running.current || !canAdd || !definition) return;
    running.current = true;
    setBusy(true);
    setAddFailed(false);
    const details: CarDetails = {
      name: name.trim(),
      make: definition.make,
      model: definition.model,
      year: definition.year,
      definitionId: definition.id,
      ...(tab === 'vin' && { vin: normalizeVin(vin) }),
    };
    try {
      if (!(await ready())) return;
      let car: CarEntry;
      try {
        car = await addCar(user);
      } catch (error) {
        captureException(error);
        setAddFailed(true);
        return;
      }
      // Finished below; Sentry hears why it wasn't.
      if (!car.finished) captureException(car.error);
      setAdded({ car, details });
      await complete(car, details);
    } finally {
      running.current = false;
      setBusy(false);
    }
  };

  const retry = async () => {
    if (running.current || !added) return;
    running.current = true;
    setBusy(true);
    try {
      if (!(await ready())) return;
      await complete(added.car, added.details);
    } finally {
      running.current = false;
      setBusy(false);
    }
  };

  if (added && saveFailed) {
    return (
      <Screen
        actions={
          <ActionBar>
            <Button
              variant="secondary"
              onClick={() => onDone({ car: added.car.did })}
              disabled={busy}
            >
              {t('common.back')}
            </Button>
            <Button onClick={() => void retry()} loading={busy}>
              {t('common.try_again')}
            </Button>
          </ActionBar>
        }
      >
        <ScreenHeader title={t('add.title')} />
        <ErrorBox title={t('cars.save_error')}>{t('cars.save_error_body')}</ErrorBox>
      </Screen>
    );
  }

  const vinError =
    tab === 'vin' && normalizeVin(vin).length >= 17 && !vinValid
      ? t('cars.vin_invalid')
      : undefined;

  return (
    <Screen
      actions={
        <ActionBar>
          <Button variant="secondary" onClick={onBack} disabled={busy}>
            {t('common.back')}
          </Button>
          <Button
            onClick={() => void add()}
            loading={busy}
            loadingLabel={t('cars.adding')}
            disabled={!canAdd}
          >
            {t('compat.add')}
          </Button>
        </ActionBar>
      }
    >
      <ScreenHeader title={t('add.title')} />
      {addFailed && (
        <ErrorBox title={t('cars.add_error')}>{t('share.load_error.body')}</ErrorBox>
      )}
      <SegmentedControl<Tab>
        label={t('add.tabs_label')}
        value={tab}
        onChange={switchTab}
        options={[
          { value: 'make-model', label: t('add.tab.make_model') },
          { value: 'vin', label: t('add.tab.vin') },
        ]}
      />
      {tab === 'vin' && (
        <TextField
          label={t('add.vin')}
          placeholder={t('add.vin_placeholder')}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          value={vin}
          // VINs are ASCII; full-width input from a Japanese keyboard is folded.
          onValueChange={(value) => setVin(normalizeVin(value))}
          error={vinError}
          disabled={busy}
        />
      )}
      {showPicker && (
        <DefinitionPicker selected={definition} onPick={pick} disabled={busy} />
      )}
      {showPicker && definition && (
        <TextField
          label={t('cars.name')}
          value={name}
          maxLength={NAME_MAX_LENGTH}
          onValueChange={(value) => {
            setName(value);
            setNameEdited(true);
          }}
          error={nameLength(name) < 1 ? t('cars.name_required') : undefined}
          disabled={busy}
        />
      )}
    </Screen>
  );
};

export default AddCarDetails;
