import React, {
  type FC,
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import { ChatBubbleLeftIcon, DevicePhoneMobileIcon } from '@heroicons/react/24/outline';
import type { PhoneCodeStatus } from '@dimo-network/transactions/accounts';

import { useAuthContext } from '../../context/AuthContext';
import { useDevCredentials } from '../../context/DevCredentialsContext';
import { useUIManager } from '../../context/UIManagerContext';
import { UiStates } from '../../enums';
import { useAccountPhone } from '../../hooks/useAccountPhone';
import { useAppName } from '../../hooks/useAppName';
import { useStepHeading } from '../../hooks/useStepHeading';
import { message, useT, type TranslationKey } from '../../i18n';
import { formatDate } from '../../i18n/format';
import {
  getSessionJwt,
  getSessionStamperExpiry,
  SEND_MARGIN_MS,
} from '../../services/sessionStamper';
import {
  setSmsConsent,
  smsConsent,
  type SmsConsent,
} from '../../services/smsConsentService';
import type { AccountPhone } from '../../services/v2/accountPhone';
import { phoneOffered, phoneStatus } from '../../services/v2/phoneStatus';
import { signInStepsWithSigner } from '../../services/walletLoader';
import { statusOf } from '../../utils/errorStatus';
import { isFramed } from '../../utils/isEmbed';
import { backToThirdParty } from '../../utils/messageHandler';
import { formatUsPhone } from '../../utils/phoneNumber';
import { reportOnce } from '../../utils/reportOnce';
import { withTimeout } from '../../utils/withTimeout';
import { ErrorContent } from '../Shared/ErrorScreen';
import { Loader } from '../Shared/Loader';
import {
  ActionBar,
  Button,
  Dialog,
  ErrorBox,
  Notice,
  Screen,
  ScreenHeader,
  Switch,
} from '../ui';
import { PhoneAdd } from './PhoneAdd';
import { SmsConsentBox } from './SmsConsentBox';
import { SupportLink } from './SupportLink';

/** How long the page waits to know what else it can offer, besides the number itself. */
const EXTRAS_WAIT_MS = 4_000;

type View =
  /** `again`: accounts or Turnkey no longer takes the session there was. */
  | { step: 'locked'; again?: boolean }
  | { step: 'loading' }
  /** What the account has isn't known. `removing`: nor whether the number just went. */
  | { step: 'unknown'; removing?: boolean }
  | {
      step: 'shown';
      phone: AccountPhone;
      /** Texts can be sent here, so a number can be added or changed. */
      canText: boolean;
      consent: SmsConsent | null;
    }
  | { step: 'adding'; replace: boolean };

/** What the person is waiting for. One at a time. */
type Doing = 'opening' | 'removing' | 'texts';

/** One from before numbers were confirmed is there too, though accounts can't name it. */
const isThere = ({ number, hasPhone }: AccountPhone) => number !== null || hasPhone;

const isPromptClosed = (error: unknown) =>
  error instanceof DOMException && ['NotAllowedError', 'AbortError'].includes(error.name);

const Row: FC<{
  icon: typeof DevicePhoneMobileIcon;
  title: ReactNode;
  titleId?: string;
  detail: ReactNode;
  children?: ReactNode;
}> = ({ icon: Icon, title, titleId, detail, children }) => (
  <div className="flex min-w-0 items-center gap-3 rounded-control bg-card px-3 py-2.5">
    <Icon className="size-5 shrink-0 text-ink" aria-hidden="true" />
    <span className="flex min-w-0 flex-1 flex-col gap-1">
      <b id={titleId} className="text-body-sm font-semibold text-ink">
        {title}
      </b>
      <span className="text-label font-normal text-muted">{detail}</span>
    </span>
    {children}
  </div>
);

/**
 * The account's phone number: add one, change it, take it off, and texts about
 * the person's vehicles on or off. Reading it takes a live Turnkey session, which
 * may have ended long before the app's token, so without one the page first
 * shows a button: Safari opens a passkey's prompt only inside a click. The app
 * that opened the page is told nothing; the way back is only the redirect.
 */
const PhoneNumberPage: FC = () => {
  const t = useT();
  const appName = useAppName();
  const { redirectUri } = useDevCredentials();
  const { user, validateSession } = useAuthContext();
  const { setBusy, setUiState } = useUIManager();
  const { read, detach, endSession } = useAccountPhone();
  const [view, setView] = useState<View>(() => ({
    step: getSessionJwt() ? 'loading' : 'locked',
  }));
  const [doing, setDoing] = useState<Doing | null>(null);
  const [error, setError] = useState<TranslationKey | null>(null);
  const [dialog, setDialog] = useState<'remove' | 'texts' | null>(null);
  const [removal, setRemoval] = useState<'failed' | 'cannot_hold_phone' | null>(null);
  const [agreed, setAgreed] = useState(false);
  // Only the latest load, of a page still there, shows its answer.
  const latest = useRef(0);
  const none = view.step === 'shown' && !isThere(view.phone);
  useStepHeading(none ? 'none' : view.step);

  // Nothing of the account can be switched, or left with Back, half way.
  useEffect(() => {
    if (!doing) return undefined;
    setBusy(true);
    return () => setBusy(false);
  }, [doing, setBusy]);

  const askAgain = async () => {
    await endSession().catch(() => undefined);
    setDialog(null);
    setView({ step: 'locked', again: true });
  };

  const load = async () => {
    latest.current += 1;
    const request = latest.current;
    const isLatest = () => request === latest.current;
    setView({ step: 'loading' });
    const canAdd = withTimeout<PhoneCodeStatus>(phoneStatus(), EXTRAS_WAIT_MS).then(
      phoneOffered,
      () => false,
    );
    const answer = await read();
    if (!isLatest()) return;
    if (answer === 'signed_out') return askAgain();
    if (!answer) return setView({ step: 'unknown' });
    const canText = await canAdd;
    // Nothing about texts shows without a number, or where only removing is offered.
    const consent =
      answer.number && canText
        ? await withTimeout(smsConsent(), EXTRAS_WAIT_MS).catch(() => null)
        : null;
    if (isLatest()) setView({ step: 'shown', phone: answer, canText, consent });
  };

  useEffect(() => {
    // Ready for the click: Safari doesn't wait for it to load.
    signInStepsWithSigner().catch(() => undefined);
    if (getSessionJwt()) void load();
    return () => {
      latest.current += 1;
    };
    // Once, as the page opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /**
   * A session with time left for a change, asked for by a click. False when
   * there is none: the person closed the passkey's prompt, or was sent to sign
   * in, which leads back here.
   */
  const openSession = async (): Promise<boolean> => {
    try {
      if (!(await validateSession())) return false;
    } catch (failure) {
      if (!isPromptClosed(failure)) {
        reportOnce('Phone page session not opened', statusOf(failure));
        setError('signin.error.passkey');
      }
      return false;
    }
    const left = (getSessionStamperExpiry() ?? 0) - Date.now();
    if (getSessionJwt() && left >= SEND_MARGIN_MS) return true;
    // An emailed code's session, about to end: only a new code makes another.
    setUiState(UiStates.OTP_INPUT);
    return false;
  };

  const during = async (what: Doing, work: () => Promise<void>) => {
    if (doing) return;
    setDoing(what);
    setError(null);
    try {
      if (await openSession()) await work();
    } finally {
      setDoing(null);
    }
  };

  const open = () => during('opening', load);
  const add = (replace: boolean) =>
    during('opening', async () => setView({ step: 'adding', replace }));

  const remove = () =>
    during('removing', async () => {
      setRemoval(null);
      const { kind } = await detach();
      if (kind === 'signed_out') return askAgain();
      if (kind === 'failed' || kind === 'cannot_hold_phone') return setRemoval(kind);
      setDialog(null);
      if (kind === 'unknown') return setView({ step: 'unknown', removing: true });
      setView((shown) =>
        shown.step === 'shown'
          ? {
              ...shown,
              phone: { number: null, verifiedAt: null, hasPhone: false },
              consent: null,
            }
          : shown,
      );
    });

  const setTexts = (on: boolean) =>
    during('texts', async () => {
      // An answer that was lost may still have been saved: what holds now decides.
      const now = await setSmsConsent(on).catch(() => smsConsent());
      if (now) {
        setView((shown) => (shown.step === 'shown' ? { ...shown, consent: now } : shown));
      }
      const stopped = now?.state === 'stopped';
      if (now?.state !== (on ? 'on' : 'off') && !stopped) setError('number.texts_error');
      setDialog(null);
    });

  const busy = doing !== null;
  const closeDialog = useCallback(() => setDialog(null), []);

  if (view.step === 'loading') return <Loader />;
  if (view.step === 'adding') {
    return (
      <PhoneAdd
        replace={view.replace}
        onDone={load}
        onNotNow={load}
        onSignedOut={askAgain}
      />
    );
  }

  const problem = error && <ErrorBox title={t(error)} />;
  const title = t('phone.number_label');

  if (view.step === 'locked') {
    return (
      <Screen
        actions={
          <ActionBar>
            <Button fullWidth onClick={open} loading={doing === 'opening'}>
              {t('number.open')}
            </Button>
          </ActionBar>
        }
      >
        <ScreenHeader title={title} subtitle={t('number.why')} />
        {view.again && <Notice role="status">{t('number.again')}</Notice>}
        {problem}
      </Screen>
    );
  }

  // Nothing but the redirect (and the SDK's dimoState), as CONNECTED_APPS.
  const back = (
    <Button
      variant="secondary"
      fullWidth
      disabled={busy}
      onClick={() => backToThirdParty({}, redirectUri, '')}
    >
      {t('common.back_to_app', { appName })}
    </Button>
  );

  if (view.step === 'unknown') {
    return (
      <Screen
        actions={
          <ActionBar className="[&>div]:flex-col">
            <Button fullWidth onClick={open} loading={doing === 'opening'}>
              {t('common.try_again')}
            </Button>
            {back}
          </ActionBar>
        }
      >
        <ScreenHeader title={title} />
        {problem ?? (
          <ErrorBox
            title={t(view.removing ? 'number.remove_unknown' : 'number.error_load')}
          />
        )}
      </Screen>
    );
  }

  const { phone, canText, consent } = view;
  const shownNumber = phone.number && formatUsPhone(phone.number);
  const textsOn = consent?.state === 'on';
  const showsTexts = textsOn || (consent?.state === 'off' && consent.canAsk);

  return (
    <Screen
      actions={
        <ActionBar className="[&>div]:flex-col">
          {none && canText && (
            <Button fullWidth onClick={() => add(false)} loading={doing === 'opening'}>
              {t('phone.title')}
            </Button>
          )}
          {back}
        </ActionBar>
      }
    >
      <ScreenHeader
        title={title}
        subtitle={none ? canText && t('number.why_none') : t('number.why')}
      />
      {!dialog && problem}
      {none && !canText && <Notice>{t('number.none')}</Notice>}
      {!none && (
        <>
          <Row
            icon={DevicePhoneMobileIcon}
            title={shownNumber ?? title}
            detail={
              phone.verifiedAt
                ? t('number.confirmed', { date: formatDate(phone.verifiedAt) })
                : t('number.not_confirmed')
            }
          />
          {consent?.state === 'stopped' && (
            <Row
              icon={ChatBubbleLeftIcon}
              title={t('number.texts')}
              detail={t('number.texts_stopped')}
            />
          )}
          {showsTexts && (
            <Row
              icon={ChatBubbleLeftIcon}
              title={t('number.texts')}
              titleId="vehicle-texts"
              detail={t('number.texts_rates')}
            >
              <Switch
                checked={textsOn}
                labelledBy="vehicle-texts"
                disabled={busy}
                onChange={(on) => {
                  if (!on) return void setTexts(false);
                  setError(null);
                  setAgreed(false);
                  setDialog('texts');
                }}
              />
            </Row>
          )}
          <div className="flex flex-col gap-2">
            {canText && (
              <Button
                variant="secondary"
                fullWidth
                disabled={busy}
                loading={doing === 'opening'}
                onClick={() => add(true)}
              >
                {t('number.change')}
              </Button>
            )}
            <Button
              variant="ghost"
              fullWidth
              disabled={busy}
              onClick={() => {
                setError(null);
                setRemoval(null);
                setDialog('remove');
              }}
            >
              {t('number.remove')}
            </Button>
          </div>
        </>
      )}

      <Dialog
        open={dialog === 'remove'}
        onClose={closeDialog}
        dismissible={!busy}
        role="alertdialog"
        title={
          shownNumber
            ? t('number.remove_title', { phone: shownNumber })
            : t('number.remove_title_unnamed')
        }
        description={t('number.remove_body', { email: user.email })}
      >
        {removal === 'failed' && <ErrorBox title={t('number.error_remove')} />}
        {removal === 'cannot_hold_phone' && (
          <ErrorBox title={t('number.error_remove_support')}>
            {t('otp.error.support_next')}
          </ErrorBox>
        )}
        {problem}
        <div className="flex flex-col gap-2">
          {removal === 'cannot_hold_phone' ? (
            <SupportLink />
          ) : (
            <Button
              variant="destructive"
              fullWidth
              loading={doing === 'removing'}
              onClick={remove}
            >
              {t('number.remove')}
            </Button>
          )}
          <Button
            variant="ghost"
            fullWidth
            disabled={busy}
            onClick={closeDialog}
            data-autofocus
          >
            {t('number.keep')}
          </Button>
        </div>
      </Dialog>

      <Dialog
        open={dialog === 'texts'}
        onClose={closeDialog}
        dismissible={!busy}
        title={t('number.texts')}
      >
        <SmsConsentBox checked={agreed} onChange={setAgreed} disabled={busy} />
        {problem}
        <div className="flex flex-col gap-2">
          <Button
            fullWidth
            disabled={!agreed}
            loading={doing === 'texts'}
            onClick={() => setTexts(true)}
          >
            {t('common.continue')}
          </Button>
          <Button variant="ghost" fullWidth disabled={busy} onClick={closeDialog}>
            {t('phone.not_now')}
          </Button>
        </div>
      </Dialog>
    </Screen>
  );
};

/**
 * entryState=PHONE_NUMBER, linked from account.dimo.org and from the emails
 * about a number. In a frame it is refused (also before sign-in, see
 * phoneNumberValidations): a page around it could draw over what it changes.
 */
export const PhoneNumber: FC = () =>
  isFramed() ? (
    <ErrorContent
      title={message('phone.number_label')}
      message={message('apps.embedded')}
    />
  ) : (
    <PhoneNumberPage />
  );
