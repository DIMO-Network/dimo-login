import React, { Suspense, useEffect, useState } from 'react';
import { captureException } from '@sentry/react';

import { useT } from '../../../i18n';
import { formatList } from '../../../i18n/format';
import { lazyScreen } from '../../../screens';
import type { CarDetails } from '../../../services/v2/carDetails';
import {
  carAccess,
  revoke,
  type CarAccessEntry,
  type CarState,
} from '../../../services/v2/cars';
import type { V2User } from '../../../services/v2/accountsV2';
import { abilityLabelKey } from '../../../utils/v2Abilities';
import { ActionBar, Button, ErrorBox, Screen, ScreenHeader } from '../../ui';
import { VehicleSkeleton } from '../VehicleList';
import { carName, useMakeModelYear } from './CarList';
import { useCarSession } from './useCarSession';
import { useStepFocus } from './useStepFocus';

// The delete flow and the SDK calls only it makes load when it's opened, and
// are preloaded while an active car is managed.
const DeleteCar = lazyScreen(() =>
  import('./DeleteCar').then((m) => ({ default: m.DeleteCar })),
);

/**
 * Manage a car (v2), titled by its name (its short DID without details): who
 * can reach it now, as the org host computes it, and
 * revoke the person's own grants. Grants made below them (an app sharing on)
 * are listed without Stop sharing. A grant the host marks `refused` gives
 * nothing now (one past its end, say), so it isn't listed. The list is read
 * again after every revoke, one that failed included: it may have ended the
 * grant all the same. An active car (listCars' `state`) can be deleted
 * (DeleteCar); `onDeleted` once that changed the car, for the list to be read
 * again.
 */
export const ManageCar = ({
  user,
  car,
  details,
  state,
  onBack,
  onDeleted,
}: {
  user: V2User;
  car: string;
  details?: CarDetails;
  /** The car's state as listed: only an active car offers Delete. */
  state?: CarState;
  onBack: () => void;
  onDeleted?: () => void;
}) => {
  const t = useT();
  const makeModelYear = useMakeModelYear()(details);
  const ready = useCarSession();
  const [access, setAccess] = useState<CarAccessEntry[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [revoking, setRevoking] = useState<string | null>(null);
  const [revokeFailed, setRevokeFailed] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const deletable = state === 'active' && !!onDeleted;
  // Back from the delete flow, the car's heading takes the focus again.
  const root = useStepFocus(deleting, { onMount: false });

  useEffect(() => {
    if (deletable) DeleteCar.preload().catch(() => undefined);
  }, [deletable]);

  const load = async () => {
    setLoadFailed(false);
    try {
      if (!(await ready())) return;
      setAccess(
        (await carAccess(user, car)).filter((entry) => entry.refused === undefined),
      );
    } catch (error) {
      captureException(error);
      setLoadFailed(true);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [car]);

  const stop = async (uri: string) => {
    if (revoking) return;
    setRevoking(uri);
    setRevokeFailed(false);
    try {
      if (!(await ready())) return;
      // Read again either way: a revoke that failed may have ended the grant.
      await revoke(user, uri).finally(() => load());
    } catch (error) {
      captureException(error);
      setRevokeFailed(true);
    } finally {
      setRevoking(null);
    }
  };

  const abilities = (entry: CarAccessEntry) =>
    formatList(
      entry.abilities.map((ability) => {
        const key = abilityLabelKey(ability);
        return key ? t(key) : ability;
      }),
    );

  if (deleting && onDeleted) {
    return (
      <div ref={root} className="contents">
        <Suspense
          fallback={
            <Screen>
              <VehicleSkeleton rows={2} />
            </Screen>
          }
        >
          <DeleteCar
            user={user}
            car={car}
            details={details}
            onCancel={() => setDeleting(false)}
            onDone={onDeleted}
          />
        </Suspense>
      </div>
    );
  }

  return (
    <div ref={root} className="contents">
      <Screen
        actions={
          <ActionBar>
            {deletable && (
              <Button
                variant="destructive-ghost"
                onClick={() => setDeleting(true)}
                disabled={!!revoking}
              >
                {t('car_delete.action')}
              </Button>
            )}
            <Button variant="secondary" onClick={onBack} disabled={!!revoking}>
              {t('common.back')}
            </Button>
          </ActionBar>
        }
      >
        <ScreenHeader
          title={carName(car, details)}
          subtitle={
            <span className="flex flex-col">
              {makeModelYear && <span>{makeModelYear}</span>}
              <span className="wrap-anywhere">{car}</span>
            </span>
          }
        />

        {revokeFailed && (
          <ErrorBox title={t('manage.error.title')}>{t('manage.error.body')}</ErrorBox>
        )}

        <section className="flex flex-col gap-3">
          <h2 className="text-card-title text-ink">{t('cars.access_heading')}</h2>

          {loadFailed ? (
            <div className="flex flex-col items-start gap-2">
              <ErrorBox title={t('cars.access_error')}>
                {t('share.load_error.body')}
              </ErrorBox>
              <Button variant="secondary" size="sm" onClick={() => void load()}>
                {t('common.try_again')}
              </Button>
            </div>
          ) : access === null ? (
            <VehicleSkeleton rows={2} />
          ) : access.length === 0 ? (
            <p className="text-body-sm text-muted">{t('cars.access_none')}</p>
          ) : (
            <ul className="flex flex-col gap-1.5">
              {access.map((entry) => (
                <li
                  key={entry.uri}
                  className="flex min-w-0 items-center gap-3 rounded-control bg-card px-3 py-2.5"
                >
                  <span className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="text-body-sm font-medium text-ink wrap-anywhere">
                      {entry.to}
                    </span>
                    <span className="text-label font-normal text-muted">
                      {abilities(entry)}
                    </span>
                  </span>
                  {entry.revocable && (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => void stop(entry.uri)}
                      loading={revoking === entry.uri}
                      disabled={!!revoking && revoking !== entry.uri}
                    >
                      {t('manage.stop')}
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      </Screen>
    </div>
  );
};

export default ManageCar;
