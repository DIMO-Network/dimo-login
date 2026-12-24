/**
 * useTeslaConnect.ts
 *
 * Connecting a Tesla, step by step: Tesla's sign-in, the car, what the car
 * needs, creating it on DIMO, its plan, starting its data. ConnectTesla draws
 * the step this returns.
 *
 * Tesla's sign-in and the plan's checkout leave the page. Whatever comes back,
 * a reload included, this goes on from the step it was left at (teslaFlow.ts),
 * and asks the oracle and the backend where things stand rather than assume:
 * nothing is created or paid twice.
 */
import { useEffect, useRef, useState } from 'react';
import { captureException } from '@sentry/react';

import { useAuthContext } from '../context/AuthContext';
import { useDevCredentials } from '../context/DevCredentialsContext';
import { useOracles } from '../context/OraclesContext';
import { useUIManager } from '../context/UIManagerContext';
import { UiStates } from '../enums';
import {
  createCar,
  MintFailedError,
  MintSlowError,
  type MintPhase,
} from '../services/teslaMint';
import {
  type CarNeed,
  type CarStatus,
  getCarNeed,
  getCarStatuses,
  getNeedBeforeConnecting,
  getTeslaSettings,
  listTeslaCars,
  reauthenticateTesla,
  startCarData,
  type TeslaCar,
  TeslaOracleError,
  teslaReason,
  type TeslaSettings,
} from '../services/teslaOracleService';
import {
  type CarPlan,
  getCarPlan,
  getTeslaPrice,
  startCheckout,
  TeslaPlanError,
  type TeslaPrice,
  waitForPlan,
} from '../services/teslaPlanService';
import { signInStepsWithSigner } from '../services/walletLoader';
import { INVALID_SESSION_ERROR, isInvalidSessionError } from '../utils/authUtils';
import { buildFlowSnapshot, saveFlowSnapshot } from '../utils/flowSnapshot';
import { goTo } from '../utils/navigate';
import {
  clearTeslaProgress,
  markTeslaResumed,
  readTeslaProgress,
  resumeTeslaAfterSignIn,
  saveTeslaProgress,
  setConnectedCar,
  type TeslaProgress,
} from '../utils/teslaFlow';
import type { VehicleToAdd } from '../types';
import type { MintPayload } from '../utils/teslaMintPayload';
import { takeTeslaReturn } from '../utils/teslaReturn';
import {
  getTeslaRedirectUri,
  teslaAuthorizeUrl,
  teslaCheckoutReturnUrl,
  teslaKeyUrl,
} from '../utils/teslaUrls';
import { withTimeout } from '../utils/withTimeout';

/** Why Tesla's sign-in is asked for again. */
export type SignInNotice =
  'refused' | 'missing_scopes' | 'code_used' | 'login_again' | 'other_account';

export type Working =
  'cars' | 'checking' | 'creating' | 'finishing' | 'plan' | 'confirming' | 'starting';

export type TeslaFailure =
  | 'network'
  | 'tesla_down'
  | 'unsupported'
  | 'not_connectable'
  | 'too_many_apps'
  | 'mint_failed'
  | 'mint_slow'
  | 'confirm'
  | 'unknown';

export type ListedCar = TeslaCar & CarStatus;

/** What the person does in Tesla's app or the car. The others are a new sign-in. */
export type ShownNeed = Exclude<CarNeed, 'login' | 'scopes'>;

export type TeslaStep =
  | { name: 'sign_in'; notice?: SignInNotice }
  | { name: 'working'; on: Working }
  | { name: 'cars'; cars: ListedCar[] }
  | { name: 'need'; need: ShownNeed; again: boolean }
  | { name: 'plan'; plan: CarPlan; cancelled: boolean }
  | { name: 'unconfirmed' }
  | { name: 'failed'; failure: TeslaFailure };

const WORKING_ON: Record<MintPhase, Working> = {
  preparing: 'checking',
  signing: 'creating',
  creating: 'creating',
  finishing: 'finishing',
};

/** Asks for Tesla's sign-in again, with what to say. */
const SIGN_IN_AGAIN: Partial<Record<string, SignInNotice>> = {
  missing_scopes: 'missing_scopes',
  invalid_auth_code: 'code_used',
  tesla_login_required: 'login_again',
  tesla_login_expired: 'login_again',
};

const FAILURES: Partial<Record<string, TeslaFailure>> = {
  network: 'network',
  tesla_unavailable: 'tesla_down',
  tesla_region: 'tesla_down',
  vin_not_supported: 'unsupported',
  vin_not_onboardable: 'not_connectable',
  not_owner: 'not_connectable',
  telemetry_limit: 'too_many_apps',
};

const failureOf = (error: unknown): TeslaFailure => {
  if (error instanceof TeslaOracleError || error instanceof TeslaPlanError) {
    return FAILURES[error.reason] ?? 'unknown';
  }
  if (error instanceof MintFailedError) return 'mint_failed';
  if (error instanceof MintSlowError) return 'mint_slow';
  // The passkey prompt was closed, or the browser wants a click before it.
  if ((error as Error | null)?.name === 'NotAllowedError') return 'confirm';
  return 'unknown';
};

const SIGN_TIMEOUT_MS = 90_000;

export const useTeslaConnect = () => {
  const { user, jwt, validateSession, switchAccount } = useAuthContext();
  const devCredentials = useDevCredentials();
  const { onboardingEnabled } = useOracles();
  const { componentData, entryState, setUiState, setBusy } = useUIManager();
  const who = { owner: user?.smartContractAddress, clientId: devCredentials.clientId };

  const [step, setStep] = useState<TeslaStep>({ name: 'working', on: 'checking' });
  const [progress, setProgress] = useState<TeslaProgress>({});
  const [settings, setSettings] = useState<TeslaSettings | null>(null);
  const [price, setPrice] = useState<TeslaPrice | null>(null);
  // On the way to Tesla or the checkout.
  const [leaving, setLeaving] = useState(false);
  const [storageBlocked, setStorageBlocked] = useState(false);

  const signal = useRef(new AbortController().signal);
  const latest = useRef(progress);
  const lastTask = useRef<() => Promise<void>>(async () => {});
  const signingInAgain = useRef(false);
  const openingSession = useRef(false);

  const keep = (next: TeslaProgress) => {
    latest.current = next;
    setProgress(next);
    saveTeslaProgress(who, next);
  };
  const working = (on: Working) => setStep({ name: 'working', on });

  /** The DIMO sign-in ran out. Signing in again leads back to this step. */
  const signInAgain = (leave: () => void) => {
    signingInAgain.current = true;
    resumeTeslaAfterSignIn();
    leave();
  };

  const fail = (error: unknown) => {
    // validateSession has already gone to the sign-in screen.
    if (isInvalidSessionError(error)) return signInAgain(() => {});
    const reason =
      error instanceof TeslaPlanError ? error.reason : (teslaReason(error) ?? '');
    if (reason === 'session_expired') return signInAgain(switchAccount);
    const notice = SIGN_IN_AGAIN[reason];
    if (notice) return setStep({ name: 'sign_in', notice });
    const failure = failureOf(error);
    if (failure !== 'network' && failure !== 'confirm') captureException(error);
    setStep({ name: 'failed', failure });
  };

  /** Runs a task that ends in a step. A failed one can be run again. */
  const run = async (task: () => Promise<void>) => {
    lastTask.current = task;
    try {
      await task();
    } catch (error) {
      if (!signal.current.aborted) fail(error);
    } finally {
      setLeaving(false);
    }
  };

  /** Runs `then` unless the screen was left in the meantime. */
  const still = <T>(value: T): T => {
    signal.current.throwIfAborted();
    return value;
  };

  const openSession = async () => {
    // Without a session, validateSession goes to the sign-in screen by itself, and
    // this one is gone before it answers. What was kept has to outlive that.
    openingSession.current = true;
    const open = await validateSession().finally(() => {
      openingSession.current = false;
    });
    if (!open) {
      signingInAgain.current = true;
      resumeTeslaAfterSignIn();
      throw new Error(INVALID_SESSION_ERROR);
    }
    // Left with Back in the meantime.
    if (signal.current.aborted) clearTeslaProgress();
    still(null);
    return signInStepsWithSigner();
  };

  const sign = async (payload: MintPayload): Promise<string> => {
    const signer = (await openSession()).getKernelSigner();
    return withTimeout(
      signer.signTypedData(payload as Parameters<typeof signer.signTypedData>[0]),
      SIGN_TIMEOUT_MS,
      'signTypedData',
    );
  };

  /** To the vehicle list, with the car ticked. */
  const finish = (data: boolean) => {
    const { car, tokenId } = latest.current;
    if (tokenId && who.owner) {
      setConnectedCar({
        owner: who.owner,
        tokenId,
        make: car?.make ?? 'Tesla',
        model: car?.model ?? '',
        year: car?.year ?? 0,
        data,
      });
    }
    setUiState(UiStates.VEHICLE_MANAGER);
  };

  const startData = async (tokenId: number) => {
    working('starting');
    try {
      await startCarData(tokenId, jwt);
    } catch (error) {
      if (teslaReason(error) !== 'vehicle_not_ready') throw error;
      // Something changed since it was checked.
      const need = still(await getCarNeed(tokenId, jwt));
      if (!need) throw error;
      return showNeed(need);
    }
    still(null);
    finish(true);
  };

  /** `asked`: what it needed when the person last looked. */
  const showNeed = (need: CarNeed, asked?: ShownNeed) => {
    if (need === 'login') throw new TeslaOracleError('tesla_login_expired');
    if (need === 'scopes') throw new TeslaOracleError('missing_scopes');
    // The key step is no use without Tesla's page to add it on.
    if (need === 'key' && !settings) loadSettings();
    setStep({ name: 'need', need, again: need === asked });
  };

  /** The car is on DIMO. What's left: what it needs, its plan, its data. */
  const setUpData = async (
    tokenId: number,
    { asked, cancelled = false }: { asked?: ShownNeed; cancelled?: boolean } = {},
  ) => {
    if (latest.current.later) return finish(false);
    working('checking');
    const need = still(await getCarNeed(tokenId, jwt));
    if (need) return showNeed(need, asked);
    working('plan');
    await openSession();
    const plan = still(await getCarPlan(tokenId, signal.current));
    if (plan.live || !plan.required) return startData(tokenId);
    setStep({ name: 'plan', plan, cancelled });
  };

  const confirmPlan = async (tokenId: number) => {
    working('confirming');
    await openSession();
    const live = still(await waitForPlan(tokenId, signal.current));
    if (!live) return setStep({ name: 'unconfirmed' });
    await startData(tokenId);
  };

  const connect = async (car: TeslaCar, { asked }: { asked?: ShownNeed } = {}) => {
    working('checking');
    // First, as a browser may open a passkey prompt only right after a click.
    await openSession();
    // It may have been connected since: the last step can finish without this page,
    // and nothing after it would stop a second car from being made.
    const now = still(await getCarStatuses([car.vin], jwt))[car.vin];
    const connectedAs = (tokenId: number) => {
      keep({ ...latest.current, car, tokenId });
      // Connecting used up the Tesla sign-in, so a retry starts from here.
      lastTask.current = () => setUpData(tokenId);
      return setUpData(tokenId);
    };
    if (now.status === 'connected') return connectedAs(now.tokenId);
    if (!latest.current.later) {
      const need = await getNeedBeforeConnecting(car.vin, jwt).catch((error: unknown) => {
        // Not being able to tell is no reason to stop: it's asked again once
        // the car is connected.
        const reason = teslaReason(error);
        if (reason === 'tesla_unavailable' || reason === 'unknown') return undefined;
        throw error;
      });
      still(null);
      if (need) return showNeed(need, asked);
    }
    const created = await createCar({
      vin: car.vin,
      vehicleTokenId: now.status === 'disconnected' ? now.tokenId : undefined,
      owner: user.smartContractAddress!,
      jwt,
      sign,
      signal: signal.current,
      onPhase: (phase) => working(WORKING_ON[phase]),
    });
    return connectedAs(still(created));
  };

  const tradeSignIn = async (code: string) => {
    working('cars');
    // The code is good once: until there's something to go on from, trying again
    // means signing in to Tesla again.
    lastTask.current = async () => setStep({ name: 'sign_in' });
    const { car, tokenId } = latest.current;
    if (tokenId) {
      // The car only needed a new sign-in.
      const cars = still(await reauthenticateTesla(code, getTeslaRedirectUri(), jwt));
      if (car && !cars.some(({ vin }) => vin === car.vin)) {
        return setStep({ name: 'sign_in', notice: 'other_account' });
      }
      lastTask.current = () => setUpData(tokenId);
      return setUpData(tokenId);
    }
    const cars = still(await listTeslaCars(code, getTeslaRedirectUri(), jwt));
    if (!cars.length) return setStep({ name: 'cars', cars: [] });
    const showCars = async () => {
      working('cars');
      const statuses = still(
        await getCarStatuses(
          cars.map(({ vin }) => vin),
          jwt,
        ),
      );
      setStep({ name: 'cars', cars: cars.map((c) => ({ ...c, ...statuses[c.vin] })) });
    };
    // Chosen before this sign-in: go on with it.
    const chosen = car && cars.some(({ vin }) => vin === car.vin);
    lastTask.current = chosen ? () => connect(car) : showCars;
    return lastTask.current();
  };

  const goOn = () => {
    const { car, tokenId, paid } = latest.current;
    if (tokenId) return run(() => (paid ? confirmPlan(tokenId) : setUpData(tokenId)));
    if (car) return run(() => connect(car));
    setStep({ name: 'sign_in' });
    return undefined;
  };

  /** Without them the sign-in button asks again itself, and says so if it fails. */
  const loadSettings = () => void getTeslaSettings(jwt).then(setSettings, () => {});

  const begin = () => {
    markTeslaResumed();
    const saved = readTeslaProgress(who);
    // Leaving always saves progress, so an answer without any is another account's.
    const returned = takeTeslaReturn();
    const answer = saved && returned;
    latest.current = saved ?? {};
    setProgress(latest.current);
    loadSettings();
    getTeslaPrice().then(setPrice, () => {});

    const { tokenId } = latest.current;
    if (answer?.refused) return setStep({ name: 'sign_in', notice: 'refused' });
    if (answer?.code) {
      const { code } = answer;
      return void run(() => tradeSignIn(code));
    }
    if (answer?.checkout === 'success' && tokenId) {
      keep({ ...latest.current, paid: true });
      return void run(() => confirmPlan(tokenId));
    }
    if (answer?.checkout === 'cancelled' && tokenId) {
      return void run(() => setUpData(tokenId, { cancelled: true }));
    }
    void goOn();
  };

  useEffect(() => {
    const controller = new AbortController();
    signal.current = controller.signal;
    let begun = false;
    // After StrictMode's trial run of this effect, which must not use up the
    // answer Tesla sent.
    const start = setTimeout(() => {
      begun = true;
      begin();
    });
    // The browser may keep this page while the person is at Tesla or the
    // checkout, and show it again as it was when they press Back.
    const onShow = (event: PageTransitionEvent) => {
      if (event.persisted) setLeaving(false);
    };
    window.addEventListener('pageshow', onShow);
    return () => {
      clearTimeout(start);
      controller.abort();
      window.removeEventListener('pageshow', onShow);
      setBusy(false);
      // Left for good: Back, or done. A reload doesn't come through here.
      if (begun && !signingInAgain.current && !openingSession.current) {
        clearTeslaProgress();
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // While the car is being created there's nothing to go back to.
  const creating =
    step.name === 'working' && (step.on === 'creating' || step.on === 'finishing');
  useEffect(() => {
    setBusy(creating);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [creating]);

  /** Saves the app's request for the way back. */
  const saveFlow = (): string | null => {
    const ref = saveFlowSnapshot(
      buildFlowSnapshot({ devCredentials, entryState, onboardingEnabled }),
    );
    setStorageBlocked(!ref);
    return ref ?? null;
  };

  const goToTesla = ({ anotherAccount = false } = {}) => {
    const flowRef = saveFlow();
    if (!flowRef) return;
    // The car looked up on Add a vehicle, to have it picked on the way back.
    const lookedUp = componentData?.vehicleToAdd as VehicleToAdd | undefined;
    keep({
      ...latest.current,
      ...(lookedUp && {
        wanted: { vin: lookedUp.vin, definitionId: lookedUp.deviceDefinitionId },
      }),
    });
    setLeaving(true);
    void (async () => {
      try {
        const { authUrl, clientId } = settings ?? (await getTeslaSettings(jwt));
        still(null);
        goTo(teslaAuthorizeUrl({ authUrl, clientId }, flowRef, { anotherAccount }));
      } catch (error) {
        if (signal.current.aborted) return;
        setLeaving(false);
        lastTask.current = async () => setStep({ name: 'sign_in' });
        fail(error);
      }
    })();
  };

  const choose = (car: ListedCar) => {
    const { vin, definitionId, make, model, year } = car;
    const chosen = { vin, definitionId, make, model, year };
    if (car.status === 'connected') {
      const { tokenId } = car;
      keep({ car: chosen, tokenId });
      return void run(() => setUpData(tokenId));
    }
    keep({ car: chosen });
    void run(() => connect(chosen));
  };

  const checkAgain = () => {
    const { car, tokenId } = latest.current;
    const asked = step.name === 'need' ? step.need : undefined;
    if (tokenId) void run(() => setUpData(tokenId, { asked }));
    else if (car) void run(() => connect(car, { asked }));
  };

  const later = () => {
    keep({ ...latest.current, later: true });
    void goOn();
  };

  const pay = (countryCode?: string) => {
    const { tokenId } = latest.current;
    const flowRef = saveFlow();
    if (!tokenId || !flowRef) return;
    setLeaving(true);
    lastTask.current = () => setUpData(tokenId);
    void (async () => {
      try {
        await openSession();
        const checkout = await startCheckout(tokenId, {
          email: user.email,
          countryCode,
          returnUrl: teslaCheckoutReturnUrl(flowRef),
        });
        still(null);
        if (checkout) return goTo(checkout);
        // Nothing to pay: there's a plan already, or the country needs none.
        await run(() => startData(tokenId));
      } catch (error) {
        if (signal.current.aborted) return;
        setLeaving(false);
        fail(error);
      }
    })();
  };

  return {
    step,
    car: progress.car,
    connected: progress.tokenId !== undefined,
    /** The checkout was completed, so a plan is running or about to. */
    paid: Boolean(progress.paid),
    wanted: progress.wanted,
    price,
    keyUrl: settings ? teslaKeyUrl(settings.virtualKeyUrl) : null,
    leaving,
    storageBlocked,
    goToTesla,
    choose,
    checkAgain,
    later,
    pay,
    confirmAgain: () => {
      const { tokenId } = latest.current;
      if (tokenId) void run(() => confirmPlan(tokenId));
    },
    retry: () => void run(lastTask.current),
    /** Leaves without the car's data, or without the car. */
    leave: () => finish(false),
  };
};

export type TeslaConnect = ReturnType<typeof useTeslaConnect>;
