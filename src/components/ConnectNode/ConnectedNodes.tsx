import React, { useCallback, useEffect, useRef, useState } from 'react';

import { useUIManager } from '../../context/UIManagerContext';
import { useT, type TranslationKey } from '../../i18n';
import { formatDate } from '../../i18n/format';
import {
  type NodeStep,
  publishedAddress,
  readBook,
  stopCar,
} from '../../services/v2/nodeCars';
import type { ConnectedVehicle, StoppedReason } from '../../services/v2/nodeRelay';
import {
  ActionBar,
  Button,
  Dialog,
  ErrorBox,
  Notice,
  Screen,
  ScreenHeader,
  StatusChip,
} from '../ui';
import { VehicleSkeleton } from '../Vehicles/VehicleList';
import { useCarSession } from '../Vehicles/v2/useCarSession';
import { LoadProblem } from './LoadProblem';
import { reportNodeFailure } from './reportNodeFailure';
import type { useNodeVehicles } from './useNodeVehicles';

const REASON: Record<StoppedReason, TranslationKey> = {
  'owner-changed': 'connected_nodes.owner_changed',
  'no-grant': 'connected_nodes.no_grant',
  'node-gone': 'connected_nodes.node_gone',
  'vehicle-deleted': 'connected_nodes.vehicle_deleted',
};

const PART: Record<NodeStep, TranslationKey> = {
  link: 'connected_nodes.left.link',
  address: 'connected_nodes.left.address',
  grant: 'connected_nodes.left.grant',
};

/** What a row can stop: a vehicle, its DID, and the node whose address it published. */
type Row = {
  tokenId: number;
  did: string;
  relay: string;
  /** Known from the relay, or else from the car's own document. */
  address: string | null;
  /** The relay's word on it; none for what a stop or a try left behind. */
  link?: ConnectedVehicle;
};

const HTTPS = 'https://';
const hostOf = (address: string | null) => address?.slice(HTTPS.length) ?? null;

type Outcome = { row: Row; left: readonly NodeStep[] };

/**
 * The person's vehicles that send their data to a node, each with Stop sending:
 * what the relay lists for this wallet, and what this browser remembers of a
 * connection that wasn't finished or wasn't stopped whole. A node is named by
 * its hostname. Stopping asks first, then goes on past whatever fails, and says
 * what is left (nodeCars.ts).
 */
export const ConnectedNodes = ({
  vehicles,
  onFinish,
  onBack,
}: {
  vehicles: ReturnType<typeof useNodeVehicles>;
  /** Goes on with a vehicle the relay has linked but whose address isn't published. */
  onFinish: (link: ConnectedVehicle) => void;
  /** Back to the connect link's page, when there is one. */
  onBack?: () => void;
}) => {
  const t = useT();
  const { setBusy } = useUIManager();
  const ready = useCarSession();
  const { user, jwt, data, failed, reload, nameOf } = vehicles;
  // What each car's document names now, for the rows the relay can't say it of.
  const [published, setPublished] = useState<Record<string, string | null>>({});
  const [asking, setAsking] = useState<Row | null>(null);
  const [stopping, setStopping] = useState<number | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const running = useRef(false);
  const closeDialog = useCallback(() => setAsking(null), []);

  const rows: Row[] = [];
  if (data) {
    for (const link of data.connected) {
      rows.push({
        tokenId: link.tokenId,
        did: link.vehicleDid,
        relay: link.relayDid,
        address: link.hostname
          ? HTTPS + link.hostname
          : (published[link.vehicleDid] ?? null),
        link,
      });
    }
    for (const [id, { did, open }] of Object.entries(readBook(user))) {
      const tokenId = Number(id);
      if (!open || rows.some((row) => row.tokenId === tokenId)) continue;
      rows.push({ tokenId, did, relay: open.relay, address: open.address });
    }
  }

  // The directory is public: reading it signs nothing.
  const unknown = rows
    .filter(({ link, did }) => (!link || !link.hostname) && !(did in published))
    .map(({ did }) => did)
    .join(' ');
  useEffect(() => {
    if (!unknown) return undefined;
    let current = true;
    void Promise.all(
      unknown.split(' ').map(async (did) => [did, await publishedAddress(did)] as const),
    ).then((read) => {
      if (!current) return;
      const known = read.filter((entry) => entry[1] !== undefined);
      if (known.length) {
        setPublished((before) => ({
          ...before,
          ...(Object.fromEntries(known) as Record<string, string | null>),
        }));
      }
    });
    return () => {
      current = false;
    };
  }, [unknown]);

  const stop = async (row: Row) => {
    if (running.current) return;
    running.current = true;
    setAsking(null);
    setOutcome(null);
    setStopping(row.tokenId);
    setBusy(true);
    try {
      const left = await stopCar({ ...row, user, jwt, ready });
      if (left.length) reportNodeFailure('stop', undefined);
      setOutcome({ row, left });
      setPublished(({ [row.did]: _read, ...rest }) => rest);
      await reload();
    } finally {
      running.current = false;
      setStopping(null);
      setBusy(false);
    }
  };

  const host = (row: Row) => hostOf(row.address) ?? t('connected_nodes.unknown_node');

  const about = (row: Row): React.ReactNode => {
    const { link } = row;
    if (!link) {
      const named = published[row.did];
      if (named && named === row.address) {
        return t('connected_nodes.still_public', { host: host(row) });
      }
      const open = readBook(user)[row.tokenId]?.open;
      return t(
        open?.step === 'connecting'
          ? 'connected_nodes.unfinished'
          : 'connected_nodes.something_left',
      );
    }
    switch (link.state) {
      case 'sending':
        return link.lastSentAt
          ? t('connected_nodes.last_sent', { date: formatDate(link.lastSentAt) })
          : t('connected_nodes.never_sent');
      case 'waiting-address':
        return t('connected_nodes.unfinished');
      case 'elsewhere':
        return t('connected_nodes.elsewhere');
      default:
        return link.reason && t(REASON[link.reason]);
    }
  };

  const card = (row: Row) => {
    const { link, tokenId } = row;
    const vehicle = nameOf(tokenId);
    // Nothing goes out for the others: they're cleared away without asking.
    const live = link?.state === 'sending';
    const busyElsewhere = stopping !== null && stopping !== tokenId;
    return (
      <li
        key={tokenId}
        className="flex min-w-0 flex-col gap-2.5 rounded-control bg-card px-3 py-2.5"
      >
        <span className="flex min-w-0 flex-col gap-1">
          <span className="text-body-sm font-medium text-ink wrap-anywhere">
            {vehicle}
          </span>
          {row.address && (
            <span className="text-body-sm text-ink wrap-anywhere">{host(row)}</span>
          )}
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-label font-normal text-muted">
            <StatusChip
              tone={live ? 'ok' : link?.state === 'waiting-address' ? 'pending' : 'off'}
            >
              {t(live ? 'connected_nodes.sending' : 'connected_nodes.not_sending')}
            </StatusChip>
            <span className="wrap-anywhere">{about(row)}</span>
          </span>
        </span>
        <span className="flex flex-wrap gap-2">
          {link?.state === 'waiting-address' && link.hostname && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => onFinish(link)}
              disabled={stopping !== null}
              aria-label={t('cars.finish_label', { vehicle })}
            >
              {t('cars.finish')}
            </Button>
          )}
          <Button
            variant="secondary"
            size="sm"
            onClick={() => (live ? setAsking(row) : void stop(row))}
            loading={stopping === tokenId}
            loadingLabel={t('manage.busy.revoke')}
            disabled={busyElsewhere}
            aria-label={t(
              live ? 'connected_nodes.stop_label' : 'connected_nodes.remove_label',
              { vehicle },
            )}
          >
            {t(live ? 'connected_nodes.stop' : 'connected_nodes.remove')}
          </Button>
        </span>
      </li>
    );
  };

  const told = outcome && {
    vehicle: nameOf(outcome.row.tokenId),
    host: host(outcome.row),
  };

  return (
    <Screen
      actions={
        onBack && (
          <ActionBar>
            <Button variant="secondary" onClick={onBack} disabled={stopping !== null}>
              {t('common.back')}
            </Button>
          </ActionBar>
        )
      }
    >
      <ScreenHeader
        title={t('connected_nodes.title')}
        subtitle={t('connected_nodes.intro')}
      />

      {/* Any one of the three gone stops new data; all three left stops nothing. */}
      {outcome &&
        told &&
        (outcome.left.length === 3 ? (
          <ErrorBox title={t('connected_nodes.failed.title')}>
            {t('connected_nodes.failed.body', told)}
          </ErrorBox>
        ) : outcome.left.length ? (
          <Notice tone="warning" role="alert" title={t('connected_nodes.left.title')}>
            <p>{t('connected_nodes.left.body', { vehicle: told.vehicle })}</p>
            <ul className="mt-1 list-disc pl-4">
              {outcome.left.map((step) => (
                <li key={step}>{t(PART[step])}</li>
              ))}
            </ul>
            <Button
              variant="secondary"
              size="sm"
              className="mt-2"
              onClick={() => void stop(outcome.row)}
              disabled={stopping !== null}
            >
              {t('common.try_again')}
            </Button>
          </Notice>
        ) : (
          <Notice
            tone="positive"
            role="status"
            title={t('connected_nodes.stopped.title')}
          >
            <span className="wrap-anywhere">
              {t('connected_nodes.stopped.body', told)}
            </span>
          </Notice>
        ))}

      {failed ? (
        <LoadProblem signedOut={failed === 'signed_out'} onRetry={() => void reload()} />
      ) : !data ? (
        <VehicleSkeleton rows={2} />
      ) : rows.length === 0 ? (
        <p className="text-body-sm text-muted">{t('connected_nodes.empty')}</p>
      ) : (
        <ul className="flex flex-col gap-1.5">{rows.map(card)}</ul>
      )}

      <Dialog
        open={asking !== null}
        onClose={closeDialog}
        role="alertdialog"
        title={
          asking &&
          t('connected_nodes.confirm.title', { vehicle: nameOf(asking.tokenId) })
        }
        description={asking && t('connected_nodes.confirm.body', { host: host(asking) })}
      >
        <div className="flex flex-col gap-2">
          <Button
            variant="destructive"
            fullWidth
            onClick={() => asking && void stop(asking)}
          >
            {t('connected_nodes.stop')}
          </Button>
          <Button variant="secondary" fullWidth onClick={closeDialog} data-autofocus>
            {t('connected_nodes.confirm.keep')}
          </Button>
        </div>
      </Dialog>
    </Screen>
  );
};
