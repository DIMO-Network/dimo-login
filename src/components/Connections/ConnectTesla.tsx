import { useEffect, useRef, type FC } from 'react';

import { useAuthContext } from '../../context/AuthContext';
import { useTeslaConnect } from '../../hooks/useTeslaConnect';
import { useT } from '../../i18n';
import { LoadingScreen } from '../Shared/LoadingScreen';
import { Dots } from '../ui';
import { CarsStep } from './tesla/CarsStep';
import { NeedStep } from './tesla/NeedStep';
import { PlanStep } from './tesla/PlanStep';
import { SignInStep } from './tesla/SignInStep';
import { TeslaScreen } from './tesla/TeslaScreen';
import { useVehicleName } from '../Vehicles/VehicleRow';

const TeslaSteps: FC = () => {
  const t = useT();
  const tesla = useTeslaConnect();
  const vehicleName = useVehicleName();
  const { step, connected, paid } = tesla;

  // The steps share one screen of the app, so each new one focuses its own
  // heading, as FocusScreenHeading does for a new screen.
  const shown = useRef(false);
  useEffect(() => {
    if (shown.current) {
      document
        .querySelector<HTMLElement>('[data-screen-heading]')
        ?.focus({ preventScroll: true });
    }
    shown.current = true;
  }, [step.name]);

  // Stopping here doesn't stop a plan that was just set up.
  const planRunning = paid && (
    <p className="text-body-sm text-fg">
      {t('tesla.plan.running')} {t('tesla.plan.cancel')}
    </p>
  );

  switch (step.name) {
    case 'sign_in':
      return <SignInStep tesla={tesla} notice={step.notice} />;
    case 'cars':
      return <CarsStep tesla={tesla} cars={step.cars} />;
    case 'need':
      return (
        <NeedStep key={step.need} tesla={tesla} need={step.need} again={step.again} />
      );
    case 'plan':
      return <PlanStep tesla={tesla} plan={step.plan} cancelled={step.cancelled} />;
    case 'unconfirmed':
      return (
        <TeslaScreen
          title={t('tesla.unconfirmed.title')}
          primary={{ label: t('tesla.check_again'), onClick: tesla.confirmAgain }}
          secondary={{ label: t('tesla.go_on'), onClick: tesla.leave }}
        >
          <p className="text-body-sm text-fg">{t('tesla.unconfirmed.body')}</p>
          {planRunning}
        </TeslaScreen>
      );
    case 'failed': {
      const { failure } = step;
      const title = () => {
        if (failure === 'mint_slow') return t('tesla.failed.slow_title');
        return connected ? t('tesla.failed.data_title') : t('tesla.failed.connect_title');
      };
      const again =
        failure === 'mint_slow' ? t('tesla.check_again') : t('common.try_again');
      return (
        <TeslaScreen
          title={title()}
          storageBlocked={tesla.storageBlocked}
          primary={
            // The same cars would come back.
            failure === 'unsupported'
              ? {
                  label: t('tesla.other_account'),
                  onClick: () => tesla.goToTesla({ anotherAccount: true }),
                  loading: tesla.leaving,
                }
              : { label: again, onClick: tesla.retry }
          }
          secondary={{
            label: connected ? t('tesla.go_on') : t('tesla.to_vehicles'),
            onClick: tesla.leave,
          }}
        >
          <p role="alert" className="text-body-sm text-fg">
            {t(`tesla.failed.${failure}`)}
          </p>
          {connected && tesla.car && (
            <p className="text-body-sm text-fg">
              {t('tesla.failed.still_connected', { vehicle: vehicleName(tesla.car) })}
            </p>
          )}
          {planRunning}
        </TeslaScreen>
      );
    }
    default:
      return (
        <TeslaScreen title={t(`tesla.working.${step.on}`)}>
          <div role="status" className="flex flex-col items-start gap-4 text-muted">
            {/* The title changes in place from one of these to the next. */}
            <span className="sr-only">{t(`tesla.working.${step.on}`)}</span>
            <Dots />
            {(step.on === 'creating' || step.on === 'finishing') && (
              <p className="text-body-sm">{t('tesla.working.keep_open')}</p>
            )}
          </div>
        </TeslaScreen>
      );
  }
};

/** Connects a Tesla, from Tesla's sign-in to its data. */
export const ConnectTesla: FC = () => {
  const { jwt, user } = useAuthContext();
  // Opened straight onto this step, the stored session is still being read.
  if (!jwt || !user?.smartContractAddress) return <LoadingScreen />;
  return <TeslaSteps />;
};
