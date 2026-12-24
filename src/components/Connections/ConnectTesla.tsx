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

const TeslaSteps: FC = () => {
  const t = useT();
  const tesla = useTeslaConnect();
  const { step, connected } = tesla;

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
        </TeslaScreen>
      );
    case 'failed':
      return (
        <TeslaScreen
          title={
            connected ? t('tesla.failed.data_title') : t('tesla.failed.connect_title')
          }
          primary={{ label: t('common.try_again'), onClick: tesla.retry }}
          secondary={{
            label: connected ? t('tesla.go_on') : t('tesla.to_vehicles'),
            onClick: tesla.leave,
          }}
        >
          <p role="alert" className="text-body-sm text-fg">
            {t(`tesla.failed.${step.failure}`)}
          </p>
        </TeslaScreen>
      );
    default:
      return (
        <TeslaScreen title={t(`tesla.working.${step.on}`)}>
          <div role="status" className="flex flex-col items-start gap-4 text-muted">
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
