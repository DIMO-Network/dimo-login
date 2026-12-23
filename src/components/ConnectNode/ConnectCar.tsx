import React, { useId, useRef, useState } from 'react';

import { useAuthContext } from '../../context/AuthContext';
import { useUIManager } from '../../context/UIManagerContext';
import { Trans, useT, type TranslationKey } from '../../i18n';
import {
  connectCar,
  connectFailure,
  type ConnectFailure,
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
import { LoadProblem } from './LoadProblem';
import { reportNodeFailure } from './reportNodeFailure';
import type { useNodeVehicles } from './useNodeVehicles';

// Why, when there's more to say than that nothing happened.
const REASON: Partial<Record<ConnectFailure, TranslationKey>> = {
  bad_link: 'connect_node.error.bad_link',
  not_owner: 'connect_node.error.not_owner',
  node_full: 'connect_node.error.node_full',
  no_account: 'connect_node.error.account',
  signed_out: 'connect_node.signed_out',
  failed: 'share.load_error.body',
};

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
 * public step last. `code` is the connect link's; without one (`only`, from
 * Connected nodes) it finishes a vehicle the relay has linked already.
 */
export const ConnectCar = ({
  node,
  code,
  only,
  vehicles,
  onConnected,
  onNodes,
}: {
  node: RelayNode;
  code?: string;
  /** Just this vehicle, which was left half connected. */
  only?: number;
  vehicles: ReturnType<typeof useNodeVehicles>;
  /** A vehicle was connected here: the lists have changed. */
  onConnected?: () => void;
  onNodes: () => void;
}) => {
  const t = useT();
  const hintId = useId();
  const group = useId();
  const { switchAccount } = useAuthContext();
  const { setBusy } = useUIManager();
  const ready = useCarSession();
  const { user, jwt, data, failed, reload, nameOf } = vehicles;
  const [chosen, setChosen] = useState<number | null>(only ?? null);
  const [connecting, setConnecting] = useState(false);
  const [failure, setFailure] = useState<ConnectFailure | null>(null);
  const [done, setDone] = useState<number | null>(null);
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
    data?.owned.filter((v) => only === undefined || v.tokenId === only) ?? [];
  const choice =
    chosen !== null && listed.some((v) => v.tokenId === chosen) && !sendsHere(chosen)
      ? chosen
      : null;
  const leaving = choice === null ? undefined : sendsElsewhere(choice);

  const connect = async () => {
    if (choice === null || running.current || !data) return;
    running.current = true;
    setConnecting(true);
    setBusy(true);
    setFailure(null);
    try {
      if (!(await ready())) return;
      await connectCar({
        user,
        jwt,
        tokenId: choice,
        node,
        ...(code !== undefined && { code }),
        connected: data.connected,
      });
      setDone(choice);
      onConnected?.();
    } catch (error) {
      const why = connectFailure(error);
      if (why !== 'cancelled') reportNodeFailure('connect', error);
      setFailure(why);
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
                <Button
                  variant="secondary"
                  onClick={() => {
                    setDone(null);
                    setChosen(null);
                    void reload();
                  }}
                >
                  {t('connect_node.another')}
                </Button>
              )}
              <Button onClick={onNodes}>{t('connected_nodes.title')}</Button>
            </ActionBar>
          }
        >
          <DoneHeader title={t('connect_node.done.title')}>
            <span className="wrap-anywhere">
              {t('connect_node.done.body', { vehicle: nameOf(done), host })}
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
    return link?.state === 'waiting-address' ? (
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

        {failure === 'unconfirmed' ? (
          <ErrorBox title={t('connect_node.error.unconfirmed.title')}>
            {t('connect_node.error.unconfirmed.body')}
          </ErrorBox>
        ) : (
          failure && (
            <ErrorBox title={t('connect_node.error.title')}>
              {REASON[failure] && <span>{t(REASON[failure])}</span>}
              <span>
                {t(
                  leaving ? 'connect_node.error.unchanged' : 'connect_node.error.nothing',
                )}
              </span>
              {failure === 'signed_out' && (
                <Button
                  variant="secondary"
                  size="sm"
                  className="mt-2 self-start"
                  onClick={switchAccount}
                >
                  {t('connect_node.sign_in_again')}
                </Button>
              )}
            </ErrorBox>
          )
        )}

        {failed ? (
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
                  setFailure(null);
                }}
              />
            ))}
          </fieldset>
        )}
        {leaving && !failure && (
          <Notice role="status">
            <span className="wrap-anywhere">
              {t('connect_node.moves', { host: leaving })}
            </span>
          </Notice>
        )}
        <Button variant="ghost" fullWidth onClick={onNodes} disabled={connecting}>
          {t('connected_nodes.title')}
        </Button>
      </Screen>
    </div>
  );
};
