import React, { Suspense, useEffect, useId, useMemo, useState } from 'react';
import { captureException } from '@sentry/react';

import { useAuthContext } from '../../../context/AuthContext';
import { useDevCredentials } from '../../../context/DevCredentialsContext';
import { useUIManager } from '../../../context/UIManagerContext';
import { useT, type TranslationKey } from '../../../i18n';
import { formatDate, formatList } from '../../../i18n/format';
import { lazyScreen } from '../../../screens';
import { signInCodeForApp } from '../../../services/v2/appSignIn';
import { carDetailsEnabled } from '../../../services/v2/carDetails';
import {
  canShare,
  loadCars,
  ShareCarsError,
  shareCars,
  type CarEntry,
  type SharedCar,
} from '../../../services/v2/cars';
import type { V2User } from '../../../services/v2/accountsV2';
import { VehicleManagerMandatoryParams } from '../../../types';
import { PERMISSIONS } from '../../../types/permissions';
import { shareEndOf } from '../../../utils/dateUtils';
import { sendErrorToParent } from '../../../utils/errorUtils';
import { backToThirdParty, sendMessageToReferrer } from '../../../utils/messageHandler';
import { getRedirectHost } from '../../../utils/urlHelpers';
import { abilitiesFromRequest, abilityLabelKey } from '../../../utils/v2Abilities';
import { LegalNotice } from '../../Shared/LegalNotice';
import {
  ActionBar,
  Button,
  DoneHeader,
  ErrorBox,
  Notice,
  Screen,
  ScreenHeader,
} from '../../ui';
import { getShareButtonLabel } from '../shareButtonLabel';
import { VehicleSkeleton } from '../VehicleList';
import { AddCar } from './AddCar';
import type { AddedCar } from './AddCarDetails';
import { carName, CarList, shortDid } from './CarList';
import { ManageCar } from './ManageCar';
import {
  clearSharedCars,
  readSharedCars,
  saveSharedCars,
  shareProgressKey,
} from './shareProgress';
import { useCarDetails } from './useCarDetails';
import { useCarSession } from './useCarSession';

// The add-a-vehicle screen (make, model, VIN and name) loads only when shown,
// and is preloaded while car details are configured.
const AddCarDetails = lazyScreen(() =>
  import('./AddCarDetails').then((m) => ({ default: m.AddCarDetails })),
);
// Receiving a car (a sale or transfer to the person) loads only when opened.
const ReceiveCar = lazyScreen(() =>
  import('./ReceiveCar').then((m) => ({ default: m.ReceiveCar })),
);

/**
 * A share request from an app DID (design 4.6): the
 * grantee (`grantee`, else the app itself), what it may read (`abilities`,
 * else the v1 `permissions` mapped), until when, and the person's cars to
 * choose, by name while car details are configured (carDetails.ts: Add a
 * vehicle then asks for the make, model, VIN and name), and Receive a vehicle
 * (ReceiveCar: one someone sells or transfers to the person). Each chosen car gets a delegation on the org host, ending at the
 * request's expirationDate when it names one, and limited to the app when the
 * grantee is another DID; then the app hears which cars and their grants, and
 * the login returns to it as a v1 share does. Cancel after a share that
 * stopped partway answers with the cars it shared. Every car action here and
 * in the screens below runs useCarSession first, and stops quietly when that
 * sends the person to sign in; the cars shared before then are kept for the
 * screen that comes back (shareProgress), so they're neither shared twice nor
 * left out of the answer.
 * The app is named as it published itself (its profile, which
 * DevCredentialsContext checked the redirect URI against). When the request
 * sends the app's key (jkt), the answer also signs the person in to the app
 * (clientId, even when the grantee is another DID), which the request card
 * names with its redirect host: a sign-in code (appSignIn.ts), made once the
 * cars are shared so it has its whole 5 minutes, goes with the cars and
 * grants, in the redirect's fragment unless the request set
 * responseMode=query, and dimoState with it in the message. A code that can't
 * be made keeps the cars shared and offers Try again; Cancel then answers with
 * the cars alone. Never a dex token.
 */
export const ShareRequest: React.FC = () => {
  const t = useT();
  const hintId = useId();
  const { user } = useAuthContext();
  const {
    clientId,
    redirectUri,
    utm,
    grantee,
    abilities,
    permissions,
    expirationDate,
    dimoState,
    jkt,
    devLicenseAlias,
    oemBrand,
  } = useDevCredentials<VehicleManagerMandatoryParams>();
  const { setUiState, setBusy } = useUIManager();
  const ready = useCarSession();
  const person = user as V2User;

  const to = grantee || String(clientId);
  // The app (clientId) by the name it published, which a sign-in code is for;
  // another grantee by its DID.
  const appName = oemBrand?.name || devLicenseAlias || shortDid(String(clientId));
  const toName = to === String(clientId) ? appName : shortDid(to);
  const host = getRedirectHost(redirectUri);
  const request = useMemo(
    () => abilitiesFromRequest({ abilities, permissions }),
    [abilities, permissions],
  );
  const end = shareEndOf(expirationDate);
  // The app exchanging a grant to itself is the caller, and dauth refuses a
  // client assertion naming the caller: such a grant names no client.
  const client = to === String(clientId) ? undefined : String(clientId);
  const progressKey = shareProgressKey({
    person: person.subOrganizationId,
    dimoState,
    clientId,
    redirectUri,
    to,
    abilities: 'abilities' in request ? request.abilities : [],
  });

  const [cars, setCars] = useState<CarEntry[] | null>(null);
  // Car details (names): read, and asked for when adding, while configured.
  const detailsOn = carDetailsEnabled();
  const { details, refresh: refreshDetails, remember } = useCarDetails(person);
  const [adding, setAdding] = useState(false);
  const [receiving, setReceiving] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [managing, setManaging] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const [shareFailed, setShareFailed] = useState(false);
  // The cars are shared but the sign-in code couldn't be made (jkt).
  const [signInFailed, setSignInFailed] = useState(false);
  // Cars a share that stopped partway granted: not shared again, still
  // reported, and kept until the request is answered (shareProgress).
  const [sharedBefore, setSharedBefore] = useState<SharedCar[]>(() =>
    readSharedCars(progressKey),
  );
  // Embedded, the page stays once the app has its answer.
  const [done, setDone] = useState(false);

  const load = async () => {
    setLoadFailed(false);
    try {
      if (!(await ready())) return;
      const list = await loadCars(person);
      setCars(list);
      refreshDetails(list);
      // A car can only stay chosen while it's listed and can be shared (active).
      setSelected((current) =>
        current.filter((did) => list.some((car) => car.did === did && canShare(car))),
      );
    } catch (error) {
      captureException(error);
      setLoadFailed(true);
    }
  };

  const answerable = 'abilities' in request;
  useEffect(() => {
    if (answerable && cars === null) void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [answerable]);

  useEffect(() => {
    if (answerable && detailsOn) AddCarDetails.preload().catch(() => undefined);
  }, [answerable, detailsOn]);

  if (done) {
    return (
      <Screen>
        <DoneHeader
          title={t('success.shared_title', {
            count: sharedBefore.length,
            appName: toName,
          })}
        />
      </Screen>
    );
  }

  if (managing) {
    return (
      <ManageCar
        user={person}
        car={managing}
        details={details[managing]}
        state={cars?.find(({ did }) => did === managing)?.state}
        onBack={() => setManaging(null)}
        // Deleted, maybe deleted (unconfirmed), or found deleted or sold: no
        // longer chosen, even if the list can't be read again, and read again.
        onDeleted={() => {
          setSelected((current) => current.filter((did) => did !== managing));
          setManaging(null);
          void load();
        }}
      />
    );
  }

  if (receiving) {
    return (
      <Suspense
        fallback={
          <Screen>
            <VehicleSkeleton />
          </Screen>
        }
      >
        <ReceiveCar
          user={person}
          onCancel={() => setReceiving(false)}
          onDone={() => {
            setReceiving(false);
            void load();
          }}
        />
      </Suspense>
    );
  }

  if (adding) {
    const added = ({ car, details: saved }: AddedCar) => {
      if (saved) remember(car, saved);
      setAdding(false);
      void load();
    };
    return (
      <Suspense
        fallback={
          <Screen>
            <VehicleSkeleton />
          </Screen>
        }
      >
        <AddCarDetails user={person} onBack={() => setAdding(false)} onDone={added} />
      </Suspense>
    );
  }

  const toggle = (car: string) => {
    if (sharing) return;
    setShareFailed(false);
    setSelected((current) =>
      current.includes(car) ? current.filter((did) => did !== car) : [...current, car],
    );
  };

  const handleShare = async () => {
    if (!('abilities' in request) || (!selected.length && !signInFailed)) return;
    // A car shared before (on this screen, or before the code step) isn't shared again.
    const toShare = selected.filter((car) => !sharedBefore.some((s) => s.car === car));
    if (!toShare.length && !jkt) {
      setSelected([]);
      void answer(sharedBefore);
      return;
    }
    setShareFailed(false);
    setSharing(true);
    setBusy(true);
    try {
      if (!(await ready())) return;
      if (!toShare.length) {
        // Shared already: only the sign-in code is left to make.
        setSelected([]);
        await answer(sharedBefore);
        return;
      }
      const granted = await shareCars(person, {
        cars: toShare,
        to,
        abilities: request.abilities,
        ...(!end.noEnd && { validTo: end.date }),
        ...(client && { client }),
      });
      // Shared now, whatever happens next: never shared again from here.
      const shared = [...sharedBefore, ...granted];
      setSharedBefore(shared);
      setSelected([]);
      await answer(shared);
    } catch (error) {
      captureException(error);
      const granted = error instanceof ShareCarsError ? error.shared : [];
      if (granted.length) {
        const shared = [...sharedBefore, ...granted];
        setSharedBefore(shared);
        saveSharedCars(progressKey, shared);
        setSelected((current) =>
          current.filter((did) => !granted.some(({ car }) => car === did)),
        );
      }
      setShareFailed(true);
    } finally {
      setSharing(false);
      setBusy(false);
    }
  };

  // The app hears which cars were shared and their grants, as a v1 share
  // answers, and with its key (jkt) a sign-in code, which a cancel never sends.
  // A code that can't be made leaves the cars shared and kept, for Try again.
  const answer = async (shared: SharedCar[], { signIn = true } = {}) => {
    let signInCode: string | undefined;
    if (signIn && jkt) {
      setSignInFailed(false);
      try {
        signInCode = await signInCodeForApp(person, { app: String(clientId), jkt });
      } catch (error) {
        captureException(error);
        saveSharedCars(progressKey, shared);
        setSignInFailed(true);
        return;
      }
    }
    clearSharedCars(progressKey);
    const sharedVehicles = shared.map(({ car }) => car);
    const grants = shared.map(({ uri }) => uri);
    sendMessageToReferrer(
      {
        eventType: 'authResponse',
        sharedVehicles,
        grants,
        ...(signInCode && { signInCode, ...(dimoState && { dimoState }) }),
      },
      redirectUri,
    );
    backToThirdParty(
      {
        sharedVehicles: sharedVehicles.join(','),
        grants: grants.join(','),
        ...(signInCode && { signInCode }),
      },
      redirectUri,
      utm,
      () => setDone(true),
      // A sign-in code stays out of the query unless the request asked for it.
      { defaultResponseMode: 'fragment' },
    );
  };

  // Cars a share that stopped partway granted stay shared, so the app hears of them.
  const handleCancel = () => {
    if (sharedBefore.length) {
      void answer(sharedBefore, { signIn: false });
      return;
    }
    clearSharedCars(progressKey);
    sendErrorToParent('User cancelled vehicle sharing', redirectUri, utm, setUiState);
  };

  // A refused v1 permission is named by its label, an ability as sent.
  const refusedName = (name: string) =>
    name in PERMISSIONS && Number.isNaN(Number(name))
      ? t(`permission.${name}.label` as TranslationKey)
      : name;

  if ('refused' in request) {
    return (
      <Screen
        actions={
          <ActionBar>
            <Button variant="secondary" onClick={handleCancel}>
              {t('common.cancel')}
            </Button>
          </ActionBar>
        }
      >
        <ScreenHeader title={t('share.title', { appName: toName })} host={host} />
        <ErrorBox title={t('share.error.title')}>
          {request.refused
            ? t('cars.refused', { name: refusedName(request.refused) })
            : t('cars.refused_none')}
        </ErrorBox>
      </Screen>
    );
  }

  const shareableCars = cars?.filter(canShare) ?? [];
  let hint: string | undefined;
  if (sharing) hint = t('share.keep_open');
  else if (shareableCars.length && !selected.length && !signInFailed) {
    hint = t('share.hint.select');
  }

  return (
    <Screen
      actions={
        <ActionBar hint={hint} hintId={hintId}>
          <Button variant="secondary" onClick={handleCancel} disabled={sharing}>
            {t('common.cancel')}
          </Button>
          <Button
            onClick={handleShare}
            loading={sharing}
            loadingLabel={t('share.sharing')}
            disabled={!selected.length && !signInFailed}
            disabledReasonId={hintId}
          >
            {shareFailed || (signInFailed && !selected.length)
              ? t('common.try_again')
              : getShareButtonLabel(selected.length, 0, t)}
          </Button>
        </ActionBar>
      }
    >
      <ScreenHeader title={t('share.title', { appName: toName })} host={host} />

      <div className="flex flex-col gap-3 rounded-card bg-card px-4 py-3.5">
        <div className="flex flex-col gap-0.5">
          <p className="text-label text-muted">{t('cars.grantee')}</p>
          <p className="text-body-sm font-medium text-ink wrap-anywhere">{to}</p>
        </div>
        {/* The code is for the app, whoever gets the cars: say which, by name and host. */}
        {jkt && (
          <div className="flex flex-col gap-0.5">
            <p className="text-label text-muted">{t('share.signs_in_to')}</p>
            <p className="text-body-sm font-medium text-ink wrap-anywhere">{appName}</p>
            <p className="text-body-sm text-muted wrap-anywhere">{host}</p>
          </div>
        )}
        <div className="flex flex-col gap-0.5">
          <p className="text-label text-muted">{t('cars.abilities')}</p>
          <ul className="flex flex-col gap-0.5 text-body-sm text-ink">
            {request.abilities.map((ability) => (
              <li key={ability}>{t(abilityLabelKey(ability)!)}</li>
            ))}
          </ul>
        </div>
        <div className="flex flex-col gap-0.5">
          <p className="text-label text-muted">{t('terms.duration')}</p>
          <p className="text-body-sm text-ink">
            {end.noEnd
              ? t('share_end.no_end')
              : t('share_end.until', { date: formatDate(end.date) })}
          </p>
        </div>
      </div>

      <section className="flex flex-col gap-2.5" aria-labelledby={`${hintId}-cars`}>
        <h2 id={`${hintId}-cars`} className="text-card-title text-ink">
          {t('share.vehicles_heading')}
        </h2>

        {signInFailed && (
          <ErrorBox title={t('app_sign_in.error.title', { appName })}>
            {t('share.sign_in_error.body')}
          </ErrorBox>
        )}

        {/* "Nothing was shared" only while it's true; else which cars were. */}
        {shareFailed && (
          <ErrorBox title={t('share.error.title')}>
            {sharedBefore.length ? (
              <>
                {t('share.load_error.body')}
                <span className="mt-1 font-medium text-ink">
                  {t('share.group.shared')}
                </span>
                <span>
                  {formatList(sharedBefore.map(({ car }) => carName(car, details[car])))}
                </span>
              </>
            ) : (
              t('share.error.body')
            )}
          </ErrorBox>
        )}

        {loadFailed ? (
          <Notice tone="warning" role="alert" title={t('share.load_error.title')}>
            <p>{t('share.load_error.body')}</p>
            <Button
              variant="secondary"
              size="sm"
              className="mt-2"
              onClick={() => void load()}
            >
              {t('common.try_again')}
            </Button>
          </Notice>
        ) : cars === null ? (
          <VehicleSkeleton />
        ) : (
          <>
            {cars.length === 0 && (
              <p className="text-body-sm text-muted">{t('cars.empty')}</p>
            )}
            <CarList
              user={person}
              cars={cars}
              details={details}
              selected={selected}
              onToggle={toggle}
              onManage={setManaging}
              onChanged={() => void load()}
              onReceive={() => setReceiving(true)}
              disabled={sharing}
            />
            <AddCar
              user={person}
              onAdded={() => void load()}
              {...(detailsOn && { onStart: () => setAdding(true) })}
              disabled={sharing}
            />
          </>
        )}
      </section>

      <LegalNotice />
    </Screen>
  );
};

export default ShareRequest;
