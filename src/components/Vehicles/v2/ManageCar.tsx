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
import { abilityLabelKey, isSaleSummary } from '../../../utils/v2Abilities';
import { ActionBar, Button, ErrorBox, Screen, ScreenHeader } from '../../ui';
import { VehicleSkeleton } from '../VehicleList';
import './carCopy';
import { carName, useMakeModelYear } from './CarList';
import { useCarSession } from './useCarSession';
import { useStepFocus } from './useStepFocus';

// The delete, move and sale flows and the SDK calls only they make load when
// one is opened, and are preloaded while an active car is managed.
const DeleteCar = lazyScreen(() =>
  import('./DeleteCar').then((m) => ({ default: m.DeleteCar })),
);
const MoveCar = lazyScreen(() =>
  import('./MoveCar').then((m) => ({ default: m.MoveCar })),
);
const SellCar = lazyScreen(() =>
  import('./SellCar').then((m) => ({ default: m.SellCar })),
);
const FLOWS = { delete: DeleteCar, move: MoveCar, sell: SellCar } as const;
// Finishing a move is the move flow, opened on the moved car.
type Flow = keyof typeof FLOWS | 'finish';

/**
 * Manage a car (v2), titled by its name (its short DID without details): who
 * can reach it now, as the org host computes it, and
 * revoke the person's own grants. Grants made below them (an app sharing on)
 * are listed without Stop sharing. A grant the host marks `refused` gives
 * nothing now (one past its end, say), so it isn't listed. The list is read
 * again after every revoke, one that failed included: it may have ended the
 * grant all the same. An active car (listCars' `state`) can be moved to
 * another account of the person's (MoveCar), sold or transferred to someone
 * else (SellCar), or deleted (DeleteCar), each flow shown in place. A car
 * moved away whose move didn't carry every share over (the person's own grants
 * of it are still here, a sale's summary grant and expired ones aside: those
 * a move never carries) offers Finish moving, the move flow in finish mode.
 * The org host lists the grants of a moved car to the account it left (it asks
 * only that the caller is the org's admin); once it sees the move they give
 * nothing now (`not_covered`), so that check reads every grant, not the list
 * shown. `onDeleted` once one changed the car (or may have), for the list to
 * be read again.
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
  /** The car's state as listed: only an active car offers Move, Sell and Delete. */
  state?: CarState;
  onBack: () => void;
  /** The car was deleted, moved or sold, or may have been: back to the list, read again. */
  onDeleted?: () => void;
}) => {
  const t = useT();
  const makeModelYear = useMakeModelYear()(details);
  const ready = useCarSession();
  const [access, setAccess] = useState<CarAccessEntry[] | null>(null);
  // Every grant the host lists, those that give nothing now included.
  const [listed, setListed] = useState<CarAccessEntry[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [revoking, setRevoking] = useState<string | null>(null);
  const [revokeFailed, setRevokeFailed] = useState(false);
  const [flow, setFlow] = useState<Flow | null>(null);
  const changeable = state === 'active' && !!onDeleted;
  const finishable =
    state === 'moved' &&
    !!onDeleted &&
    !!listed?.some(
      (entry) =>
        entry.revocable &&
        entry.refused !== 'not_valid' &&
        !isSaleSummary(entry.abilities),
    );
  // Back from a flow, the car's heading takes the focus again.
  const root = useStepFocus(flow, { onMount: false });

  useEffect(() => {
    if (changeable) {
      for (const lazy of Object.values(FLOWS)) lazy.preload().catch(() => undefined);
    } else if (finishable) {
      MoveCar.preload().catch(() => undefined);
    }
  }, [changeable, finishable]);

  const load = async () => {
    setLoadFailed(false);
    try {
      if (!(await ready())) return;
      const entries = await carAccess(user, car);
      setListed(entries);
      setAccess(entries.filter((entry) => entry.refused === undefined));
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

  if (flow && onDeleted) {
    const FlowScreen = FLOWS[flow === 'finish' ? 'move' : flow];
    return (
      <div ref={root} className="contents">
        <Suspense
          fallback={
            <Screen>
              <VehicleSkeleton rows={2} />
            </Screen>
          }
        >
          <FlowScreen
            user={user}
            car={car}
            details={details}
            {...(flow === 'finish' && { finish: true })}
            onCancel={() => setFlow(null)}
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
            {changeable && (
              <Button
                variant="destructive-ghost"
                onClick={() => setFlow('delete')}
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

        {finishable && (
          <Button
            variant="secondary"
            fullWidth
            onClick={() => setFlow('finish')}
            disabled={!!revoking}
          >
            {t('car_move.finish_action')}
          </Button>
        )}

        {/* Changing hands, beside Delete: to another account of theirs, or a sale. */}
        {changeable && (
          <div className="flex flex-col gap-1.5">
            <Button
              variant="secondary"
              fullWidth
              onClick={() => setFlow('move')}
              disabled={!!revoking}
            >
              {t('car_move.action')}
            </Button>
            <Button
              variant="secondary"
              fullWidth
              onClick={() => setFlow('sell')}
              disabled={!!revoking}
            >
              {t('car_sell.action')}
            </Button>
          </div>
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
