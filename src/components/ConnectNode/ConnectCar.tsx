import React, { useEffect, useId, useRef, useState } from 'react';

import { useAuthContext } from '../../context/AuthContext';
import { useUIManager } from '../../context/UIManagerContext';
import { Trans, useT, type TranslationKey } from '../../i18n';
import '../../i18n/cars';
import { formatList } from '../../i18n/format';
import {
  type CarNow,
  checkCar,
  connectCar,
  connectFailure,
  type ConnectFailure,
  failedPublishing,
  publicRecord,
} from '../../services/v2/nodeCars';
import type { ConnectedVehicle, RelayNode } from '../../services/v2/nodeRelay';
import {
  ActionBar,
  Button,
  DoneHeader,
  ErrorBox,
  Notice,
  Screen,
  ScreenHeader,
  StatusChip,
} from '../ui';
import { cn } from '../ui/cn';
import { VehicleTile } from '../Vehicles/VehicleRow';
import { VehicleSkeleton } from '../Vehicles/VehicleList';
import { useCarSession } from '../Vehicles/v2/useCarSession';
import { useStepFocus } from '../Vehicles/v2/useStepFocus';
import { clearDraft, readDraft, updateDraft } from './draft';
import { LoadProblem } from './LoadProblem';
import { reportNodeFailure } from './reportNodeFailure';
import type { useNodeVehicles } from './useNodeVehicles';

// Why it failed, when there's something to say. Where that left the car is
// CarFacts': it's asked, not guessed.
const REASON: Partial<Record<ConnectFailure, TranslationKey>> = {
  bad_link: 'connect_node.error.bad_link',
  not_owner: 'connect_node.error.not_owner',
  node_full: 'connect_node.error.node_full',
  too_often: 'connect_node.error.too_often',
  no_grant: 'connect_node.error.no_grant',
  relay_unavailable: 'connect_node.error.relay_unavailable',
  no_account: 'connect_node.error.account',
  signed_out: 'connect_node.signed_out',
  sign_in_again: 'connect_node.error.sign_in_again',
  changed: 'connect_node.error.changed',
  stopped: 'connect_node.error.stopped',
  other_account: 'connect_node.error.other_account',
  busy: 'connect_node.error.busy',
  unsupported: 'connect_node.error.unsupported',
  failed: 'share.load_error.body',
};

const hostOf = (address: string) => address.replace('https://', '');

/** What the relay and the directory just said of the car, or that they couldn't be asked. */
const CarFacts = ({ now: { link, address } }: { now: CarNow }) => {
  const t = useT();
  return (
    <>
      <span>
        {link === undefined
          ? t('connect_node.unchecked.sending')
          : link?.state === 'sending'
            ? t('connect_node.now.sending', { host: link.hostname })
            : t('connect_node.now.not_sending')}
      </span>
      <span>
        {address === undefined
          ? t('connect_node.unchecked.public')
          : address === null
            ? t('connect_node.now.not_public')
            : t('connect_node.now.public', { host: hostOf(address) })}
      </span>
    </>
  );
};

type Failed = { why: ConnectFailure; publishing: boolean; now: CarNow };

/** One of the person's vehicles, as a radio card laid out as a car row. */
const VehicleOption = ({
  group,
  name,
  status,
  checked,
  disabled,
  onChoose,
}: {
  group: string;
  name: string;
  status?: React.ReactNode;
  checked: boolean;
  disabled: boolean;
  onChoose: () => void;
}) => {
  const id = useId();
  return (
    <label
      htmlFor={id}
      className={cn(
        'flex min-w-0 items-center gap-3 rounded-control bg-card px-3 py-2.5 transition-[background-color,box-shadow] duration-150',
        disabled ? 'cursor-not-allowed' : 'cursor-pointer hover:bg-control',
        checked && 'bg-control shadow-selected',
      )}
    >
      <input
        id={id}
        type="radio"
        name={group}
        checked={checked}
        disabled={disabled}
        onChange={onChoose}
        className="size-4 shrink-0 accent-ink"
      />
      <VehicleTile make={name.replace(/^\d+\s*/, '')} muted={disabled} />
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="text-body-sm font-medium text-ink wrap-anywhere">{name}</span>
        {status}
      </span>
    </label>
  );
};

/**
 * What the person agrees to, and then one vehicle connected. The node goes by
 * its hostname, as DIMO's relay knows it: never a name its owner typed. That it
 * is public stands above the vehicles and the button. Nothing is signed or
 * written until the button is pressed; then the order is nodeCars.ts's, with the
 * public step last. After a failure it says what the relay and the directory say
 * of the car then. `code` is the connect link's; without one (`only`, from
 * Connected nodes) it finishes a vehicle the relay has linked already.
 */
export const ConnectCar = ({
  node,
  code,
  only,
  vehicles,
  onDone,
  onNodes,
}: {
  node: RelayNode;
  code?: string;
  /** Just this vehicle, which was left half connected. */
  only?: number;
  vehicles: ReturnType<typeof useNodeVehicles>;
  /** Connected: this gets a history entry of its own, and Back is another car. */
  onDone?: () => void;
  onNodes: () => void;
}) => {
  const t = useT();
  const hintId = useId();
  const group = useId();
  const { switchAccount } = useAuthContext();
  const { setBusy } = useUIManager();
  const ready = useCarSession();
  const { user, jwt, data, failed, reload, nameOf } = vehicles;
  const person = user.subOrganizationId;
  // Back from signing in again, the car is still chosen: only the click is missing.
  const [{ chosen: kept, interrupted }] = useState(() => readDraft(person));
  const [chosen, setChosen] = useState<number | null>(only ?? kept ?? null);
  const signInAgain = () => {
    updateDraft(person, { interrupted: true });
    switchAccount();
  };
  const [connecting, setConnecting] = useState(false);
  const [failure, setFailure] = useState<Failed | null>(null);
  /** The vehicle connected here, and whether the relay sends already. */
  const [done, setDone] = useState<{ tokenId: number; sending: boolean } | null>(null);
  /** Those connected here before it: the relay may be yet to see their address. */
  const [connectedHere, setConnectedHere] = useState<number[]>([]);
  const running = useRef(false);
  const root = useStepFocus(done === null ? 'choose' : 'done', { onMount: false });

  const host = node.hostname;
  const linkOf = (tokenId: number): ConnectedVehicle | undefined =>
    data?.connected.find((v) => v.tokenId === tokenId);
  const sendsHere = (tokenId: number) => {
    const link = linkOf(tokenId);
    return link?.state === 'sending' && link.nodeId === node.nodeId;
  };
  /** The other node a vehicle sends to now. */
  const sendsElsewhere = (tokenId: number) => {
    const link = linkOf(tokenId);
    return link?.state === 'sending' && link.nodeId !== node.nodeId
      ? link.hostname
      : undefined;
  };
  const listed =
    data?.owned?.filter((v) => only === undefined || v.tokenId === only) ?? [];
  // One that sends here already needs nothing, unless a try at it wasn't confirmed.
  const choice =
    chosen !== null &&
    listed.some((v) => v.tokenId === chosen) &&
    (failure !== null || !sendsHere(chosen))
      ? chosen
      : null;
  const leaving = choice === null ? undefined : sendsElsewhere(choice);
  const reason = failure && REASON[failure.why];
  // Moving it takes nothing back from the nodes it sent to before.
  const leavingDid =
    choice !== null && leaving !== undefined ? linkOf(choice)?.vehicleDid : undefined;
  const [sentTo, setSentTo] = useState<{ did: string; nodes: string[] } | null>(null);
  useEffect(() => {
    if (!leavingDid) return undefined;
    let current = true;
    void publicRecord(leavingDid).then((record) => {
      if (current) setSentTo({ did: leavingDid, nodes: record?.nodes ?? [] });
    });
    return () => {
      current = false;
    };
  }, [leavingDid]);
  const keepers =
    leaving === undefined || !sentTo || sentTo.did !== leavingDid
      ? []
      : [...new Set([...sentTo.nodes.map(hostOf), leaving])].filter((h) => h !== host);

  const finished = (vehicle: { tokenId: number; sending: boolean }) => {
    clearDraft();
    onDone?.();
    setDone(vehicle);
  };
  useEffect(() => {
    if (!onDone || done === null) return undefined;
    // From "Connected" back to the cars, and the list is read again meanwhile.
    const onPop = () => {
      setConnectedHere((before) => [...before, done.tokenId]);
      setDone(null);
      setChosen(null);
    };
    window.addEventListener('popstate', onPop, { once: true });
    return () => window.removeEventListener('popstate', onPop);
  }, [done, onDone]);

  const connect = async () => {
    if (choice === null || running.current || !data) return;
    running.current = true;
    setConnecting(true);
    setBusy(true);
    setFailure(null);
    try {
      if (!(await ready())) {
        // On to the sign-in screens, and back here from them.
        updateDraft(person, { interrupted: true });
        return;
      }
      const link = await connectCar({
        user,
        jwt,
        tokenId: choice,
        node,
        ...(code !== undefined && { code }),
        ...(leaving !== undefined && { leaving }),
      });
      finished({ tokenId: choice, sending: link.state === 'sending' });
    } catch (error) {
      const why = connectFailure(error);
      if (why !== 'cancelled') reportNodeFailure('connect', error);
      // Whatever failed may have landed all the same: both are asked again, and
      // the page says what they say. Both may say that it's done.
      const now = await checkCar(user, jwt, choice);
      const { link, address } = now;
      if (
        link?.state === 'sending' &&
        link.nodeId === node.nodeId &&
        address === node.address
      ) {
        finished({ tokenId: choice, sending: true });
      } else {
        setFailure({ why, publishing: failedPublishing(error), now });
        void reload();
      }
    } finally {
      running.current = false;
      setConnecting(false);
      setBusy(false);
    }
  };

  if (done !== null) {
    return (
      <div key="done" ref={root} className="contents">
        <Screen
          actions={
            <ActionBar>
              {only === undefined && listed.length > 1 && (
                <Button variant="secondary" onClick={() => window.history.back()}>
                  {t('connect_node.another')}
                </Button>
              )}
              <Button onClick={onNodes}>{t('connected_nodes.title')}</Button>
            </ActionBar>
          }
        >
          <DoneHeader title={t('connect_node.done.title')}>
            <span className="wrap-anywhere">
              {t(done.sending ? 'connect_node.done.body' : 'connect_node.done.soon', {
                vehicle: nameOf(done.tokenId),
                host,
              })}
            </span>
          </DoneHeader>
        </Screen>
      </div>
    );
  }

  const status = (tokenId: number) => {
    const link = linkOf(tokenId);
    if (sendsHere(tokenId)) {
      return <StatusChip tone="ok">{t('connect_node.sending_here')}</StatusChip>;
    }
    const other = sendsElsewhere(tokenId);
    if (other) {
      return (
        <StatusChip tone="on">{t('connect_node.sends_to', { host: other })}</StatusChip>
      );
    }
    return link?.state === 'waiting-address' && !connectedHere.includes(tokenId) ? (
      <StatusChip tone="pending">{t('cars.unfinished')}</StatusChip>
    ) : undefined;
  };

  return (
    <div key="choose" ref={root} className="contents">
      <Screen
        actions={
          <ActionBar
            hintId={hintId}
            hint={
              connecting
                ? t('connect_node.keep_open')
                : choice === null && listed.length > 0
                  ? t('connect_node.choose')
                  : undefined
            }
          >
            <Button
              onClick={() => void connect()}
              loading={connecting}
              loadingLabel={t('connect_node.connecting')}
              disabled={choice === null}
              disabledReasonId={hintId}
            >
              {t(failure ? 'common.try_again' : 'connect_node.action')}
            </Button>
          </ActionBar>
        }
      >
        <ScreenHeader title={<span className="wrap-anywhere">{host}</span>} />
        <p className="text-body-sm text-fg wrap-anywhere">
          <Trans
            k="connect_node.consent"
            values={{ host }}
            components={{ b: <b className="font-semibold text-ink" /> }}
          />
        </p>
        <Notice tone="warning">
          <span className="wrap-anywhere">
            <Trans
              k="connect_node.public"
              values={{ host }}
              components={{ b: <b className="font-semibold text-ink" /> }}
            />
          </span>
        </Notice>

        {interrupted && choice !== null && !failure && !connecting && (
          <Notice role="status">{t('connect_node.signed_in_again')}</Notice>
        )}
        {failure && (
          <ErrorBox
            title={t(
              failure.publishing
                ? 'connect_node.error.unconfirmed.title'
                : 'connect_node.error.title',
            )}
          >
            {failure.publishing ? (
              <span>{t('connect_node.error.unconfirmed.body')}</span>
            ) : (
              reason && <span>{t(reason)}</span>
            )}
            <CarFacts now={failure.now} />
            {(failure.why === 'signed_out' || failure.why === 'sign_in_again') && (
              <Button
                variant="secondary"
                size="sm"
                className="mt-2 self-start"
                onClick={signInAgain}
              >
                {t('connect_node.sign_in_again')}
              </Button>
            )}
          </ErrorBox>
        )}

        {failed || (data && !data.owned) ? (
          <LoadProblem
            signedOut={failed === 'signed_out'}
            onRetry={() => void reload()}
          />
        ) : !data ? (
          <VehicleSkeleton rows={2} />
        ) : listed.length === 0 ? (
          <p className="text-body-sm text-muted">{t('connect_node.none')}</p>
        ) : (
          <fieldset className="flex flex-col gap-1.5" disabled={connecting}>
            <legend className="mb-2.5 text-card-title text-ink">
              {t('connect_node.choose')}
            </legend>
            {listed.map(({ tokenId }) => (
              <VehicleOption
                key={tokenId}
                group={group}
                name={nameOf(tokenId)}
                status={status(tokenId)}
                checked={choice === tokenId}
                disabled={connecting || sendsHere(tokenId)}
                onChoose={() => {
                  setChosen(tokenId);
                  updateDraft(person, { chosen: tokenId, interrupted: false });
                  setFailure(null);
                }}
              />
            ))}
          </fieldset>
        )}
        {leaving && !failure && (
          <Notice role="status">
            <p className="wrap-anywhere">{t('connect_node.moves', { host: leaving })}</p>
            {keepers.length > 0 && (
              <p className="wrap-anywhere">
                {t('connected_nodes.sent_before', { host: formatList(keepers) })}
              </p>
            )}
          </Notice>
        )}
        <Button variant="ghost" fullWidth onClick={onNodes} disabled={connecting}>
          {t('connected_nodes.title')}
        </Button>
      </Screen>
    </div>
  );
};
