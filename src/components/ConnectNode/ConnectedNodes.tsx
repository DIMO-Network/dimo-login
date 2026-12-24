import React, { Suspense, useCallback, useEffect, useRef, useState } from 'react';

import { useUIManager } from '../../context/UIManagerContext';
import { useT, type TranslationKey } from '../../i18n';
import { formatDate } from '../../i18n/format';
import { lazyScreen } from '../../screens';
import { readBook, type Remembered } from '../../services/v2/nodeBook';
import { publishedAddress, stopCar, type StopResult } from '../../services/v2/nodeCars';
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
import { shortDid } from '../Vehicles/v2/CarList';
import { useCarSession } from '../Vehicles/v2/useCarSession';
import { useStepFocus } from '../Vehicles/v2/useStepFocus';
import { LoadProblem } from './LoadProblem';
import { reportNodeFailure } from './reportNodeFailure';
import type { useNodeVehicles } from './useNodeVehicles';

// As ManageCar has it: the delete flow loads when it's opened.
const DeleteCar = lazyScreen(() =>
  import('../Vehicles/v2/DeleteCar').then((m) => ({ default: m.DeleteCar })),
);

const REASON: Record<StoppedReason, TranslationKey> = {
  'owner-changed': 'connected_nodes.owner_changed',
  'no-grant': 'connected_nodes.no_grant',
  'node-gone': 'connected_nodes.node_gone',
  'vehicle-deleted': 'connected_nodes.vehicle_deleted',
};

/** A car's DID, what the relay says of it and what this browser remembers. */
type Row = {
  /** null for a DID that is no vehicle's any more (nodeBook). */
  tokenId: number | null;
  did: string;
  relay: string;
  /** The relay's word on it; none for what a stop or a try left behind. */
  link?: ConnectedVehicle;
  open?: Remembered['open'];
};

// The relay reads the directory every few seconds, so it can list a car that was
// just connected as waiting. The page asks again, for a minute.
const ASK_AGAIN_MS = 5_000;
const ASK_AGAIN_TIMES = 12;

const HTTPS = 'https://';
const hostOf = (address: string) => address.slice(HTTPS.length);

type Outcome = { row: Row; address: string | null; result: StopResult };

/**
 * A button's words, with the vehicle for a screen reader. As hidden text, not an
 * aria-label: Sentry records those with a click, and a vehicle that was sold goes
 * by its token id.
 */
const Named = ({ short, full }: { short: string; full: string }) => (
  <>
    <span aria-hidden="true">{short}</span>
    <span className="sr-only">{full}</span>
  </>
);

/**
 * The person's vehicles that send their data to a node, each with Stop sending:
 * what the relay lists for this wallet, and what else has something left, by what
 * this browser remembers and the cars' own public documents. A car that sends
 * nothing is shown once its document was read, with the node that names, since
 * that is what Remove takes away. A node is named by its hostname. After a stop
 * the page says what the relay and the directory answered then (nodeCars.ts).
 * What a node got before is erased only with the car's DID, so each car can be
 * deleted from here too (DeleteCar), also right after a stop; its connection is
 * then taken away as by Stop.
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
  // The node each car's document names; undefined for one that couldn't be read.
  const [published, setPublished] = useState<Record<string, string | null | undefined>>(
    {},
  );
  const [asking, setAsking] = useState<Row | null>(null);
  const [stopping, setStopping] = useState<string | null>(null);
  /** The car whose link the relay just deleted, while another tab holds up the rest. */
  const [unlinked, setUnlinked] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [askedAgain, setAskedAgain] = useState(0);
  const [deleting, setDeleting] = useState<Row | null>(null);
  /** The DIDs that were found deleted here; the relay takes a moment to see it. */
  const [gone, setGone] = useState<string[]>([]);
  // Back from the delete screen, the page's heading takes the focus again.
  const root = useStepFocus(deleting !== null, { onMount: false });
  const running = useRef(false);
  const closeDialog = useCallback(() => setAsking(null), []);

  const sending: Row[] = [];
  const others: Row[] = [];
  if (data) {
    const book = readBook(user);
    for (const link of data.connected) {
      const { tokenId, vehicleDid: did, relayDid: relay } = link;
      const open = book.cars[tokenId]?.open;
      (link.state === 'sending' ? sending : others).push({
        tokenId,
        did,
        relay,
        link,
        open,
      });
    }
    for (const [id, { did, relay, open }] of Object.entries(book.cars)) {
      // Without a relay it was never connected: nothing of it is anywhere. And one
      // begun here may be another vehicle's by now, taken up in another browser.
      const elsewhere = data.connected.some(
        (v) => v.tokenId === Number(id) || v.vehicleDid === did,
      );
      if (!relay || elsewhere) continue;
      others.push({ tokenId: Number(id), did, relay, open });
    }
    for (const { did, relay, open } of book.aside) {
      if (!relay || data.connected.some((v) => v.vehicleDid === did)) continue;
      others.push({ tokenId: null, did, relay, open });
    }
  }
  // Remembered but stopped whole, a car has nothing to show unless its document does.
  const shown = [
    ...sending,
    ...others.filter(({ link, open, did }) => link || open || published[did]),
  ];
  const unreadable = others.some(
    ({ link, open, did }) =>
      !link && !open && did in published && published[did] === undefined,
  );

  // The directory is public: reading it signs nothing. Read again with each list.
  const wanted = others.map(({ did }) => did).join(' ');
  useEffect(() => {
    if (!wanted) return undefined;
    let current = true;
    void Promise.all(
      wanted.split(' ').map(async (did) => [did, await publishedAddress(did)] as const),
    ).then((read) => {
      if (current) {
        // One that couldn't be read now keeps the address read before: it may
        // still be there.
        setPublished((before) =>
          Object.fromEntries(
            read.map(([did, address]) => [
              did,
              address === undefined && before[did] ? before[did] : address,
            ]),
          ),
        );
      }
    });
    return () => {
      current = false;
    };
  }, [wanted, data]);

  /** Connected in full, by the car's own document; the relay is about to see it. */
  const isStarting = ({ link, did }: Row): boolean =>
    !!link?.hostname &&
    (link.state === 'waiting-address' || link.state === 'elsewhere') &&
    published[did] === HTTPS + link.hostname &&
    askedAgain < ASK_AGAIN_TIMES;
  const starting = shown.some(isStarting) && stopping === null;
  useEffect(() => {
    if (!starting) return undefined;
    // Counted once it's answered, also when it failed: that starts the next one.
    const timer = setTimeout(() => {
      void reload({ quiet: true }).then(() => setAskedAgain((times) => times + 1));
    }, ASK_AGAIN_MS);
    return () => clearTimeout(timer);
  }, [starting, askedAgain, reload]);

  /** The address that Stop or Remove takes away: the one the row names. */
  const addressOf = ({ link, open, did }: Row): string | null => {
    const known = link?.hostname ? HTTPS + link.hostname : (open?.address ?? null);
    return link?.state === 'sending' ? known : (published[did] ?? known);
  };
  const hostName = (address: string | null) =>
    address ? hostOf(address) : t('connected_nodes.unknown_node');
  const vehicleOf = ({ tokenId, did }: Row) =>
    tokenId === null ? shortDid(did) : nameOf(tokenId);

  const stop = async (row: Row, address = addressOf(row)) => {
    if (running.current) return;
    running.current = true;
    setAsking(null);
    setOutcome(null);
    setStopping(row.did);
    setBusy(true);
    try {
      const { tokenId, did, relay } = row;
      const result = await stopCar({
        user,
        jwt,
        tokenId,
        did,
        relay,
        address,
        ready,
        onHeld: () => setUnlinked(did),
      });
      if (result.left.length || result.sending !== 'no') {
        reportNodeFailure('stop', undefined);
      }
      setOutcome({ row, address, result });
      setPublished((before) => ({ ...before, [did]: result.address }));
      await reload();
    } finally {
      running.current = false;
      setUnlinked(null);
      setStopping(null);
      setBusy(false);
    }
  };

  const about = (row: Row): React.ReactNode => {
    const { link, open, did } = row;
    if (link?.state === 'sending') {
      return link.lastSentAt
        ? t('connected_nodes.last_sent', { date: formatDate(link.lastSentAt) })
        : t('connected_nodes.never_sent');
    }
    if (isStarting(row)) return t('connected_nodes.soon');
    const why = link?.reason && t(REASON[link.reason]);
    const named = published[did];
    let record: string | undefined;
    if (!(did in published)) record = undefined;
    else if (named === undefined) record = t('connect_node.unchecked.public');
    else if (named !== null) {
      const same = !link || !link.hostname || named === HTTPS + link.hostname;
      record = t(same ? 'connected_nodes.still_public' : 'connected_nodes.elsewhere', {
        host: hostOf(named),
      });
    } else if (link?.state === 'waiting-address' || open?.step === 'connecting') {
      record = t('connected_nodes.unfinished');
    } else if (!link) record = t('connected_nodes.something_left');
    return [why, record].filter(Boolean).join(' ');
  };

  const deleteButton = (row: Row) =>
    row.link?.reason !== 'vehicle-deleted' &&
    !gone.includes(row.did) && (
      <Button
        variant="destructive-ghost"
        size="sm"
        onClick={() => setDeleting(row)}
        disabled={stopping !== null}
      >
        <Named
          short={t('car_delete.action')}
          full={t('car_delete.title', { vehicle: vehicleOf(row) })}
        />
      </Button>
    );

  const card = (row: Row) => {
    const { link, tokenId, did } = row;
    const vehicle = vehicleOf(row);
    // Nothing goes out for the others: they're cleared away without asking.
    const soon = isStarting(row);
    const live = link?.state === 'sending' || soon;
    // The relay deleted its link since the list was read.
    const sends = live && unlinked !== did;
    const status = soon ? 'connected_nodes.starting' : 'connected_nodes.sending';
    const checked = live || did in published;
    const address = addressOf(row);
    return (
      <li
        key={`${tokenId} ${did}`}
        className="flex min-w-0 flex-col gap-2.5 rounded-control bg-card px-3 py-2.5"
      >
        <span className="flex min-w-0 flex-col gap-1">
          <span className="text-body-sm font-medium text-ink wrap-anywhere">
            {vehicle}
          </span>
          {address && (
            <span className="text-body-sm text-ink wrap-anywhere">
              {link?.hostname || hostOf(address)}
            </span>
          )}
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-label font-normal text-muted">
            <StatusChip
              tone={
                sends && !soon
                  ? 'ok'
                  : soon || link?.state === 'waiting-address'
                    ? 'pending'
                    : 'off'
              }
            >
              {t(sends ? status : 'connected_nodes.not_sending')}
            </StatusChip>
            {(sends || !live) && <span className="wrap-anywhere">{about(row)}</span>}
          </span>
        </span>
        {checked && (
          <span className="flex flex-wrap gap-2">
            {!live && link?.state === 'waiting-address' && link.hostname && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => onFinish(link)}
                disabled={stopping !== null}
              >
                <Named
                  short={t('cars.finish')}
                  full={t('cars.finish_label', { vehicle })}
                />
              </Button>
            )}
            <Button
              variant="secondary"
              size="sm"
              onClick={() => (live ? setAsking(row) : void stop(row))}
              loading={stopping === did}
              loadingLabel={t('manage.busy.revoke')}
              disabled={stopping !== null && stopping !== did}
            >
              <Named
                short={t(live ? 'connected_nodes.stop' : 'connected_nodes.remove')}
                full={t(
                  live ? 'connected_nodes.stop_label' : 'connected_nodes.remove_label',
                  { vehicle },
                )}
              />
            </Button>
            {deleteButton(row)}
          </span>
        )}
      </li>
    );
  };

  const told = () => {
    if (!outcome) return null;
    const { row, address, result } = outcome;
    const vehicle = vehicleOf(row);
    const host = hostName(address);
    const again = (
      <Button
        variant="secondary"
        size="sm"
        className="mt-2 self-start"
        // What is there now is what goes: the address just read, by the name below.
        onClick={() => void stop(row, result.address ?? address)}
        disabled={stopping !== null}
      >
        {t('common.try_again')}
      </Button>
    );
    if (result.sending === 'yes') {
      return (
        <ErrorBox title={t('connected_nodes.failed.title')}>
          <span>{t('connected_nodes.failed.body', { vehicle, host })}</span>
          {again}
        </ErrorBox>
      );
    }
    const left = [
      ...(result.left.includes('link') ? [t('connected_nodes.left.link')] : []),
      ...(result.address
        ? [t('connected_nodes.left.address', { host: hostOf(result.address) })]
        : []),
      ...(result.left.includes('grant') ? [t('connected_nodes.left.grant')] : []),
    ];
    const list = left.length > 0 && (
      <>
        <p>{t('connected_nodes.left.body', { vehicle })}</p>
        <ul className="mt-1 list-disc pl-4 wrap-anywhere">
          {left.map((part) => (
            <li key={part}>{part}</li>
          ))}
        </ul>
      </>
    );
    if (result.sending === 'unknown') {
      return (
        <Notice tone="warning" role="alert" title={t('connected_nodes.unchecked.title')}>
          <p>{t('connected_nodes.unchecked.body')}</p>
          {list}
          {again}
        </Notice>
      );
    }
    if (left.length || result.address === undefined) {
      return (
        <Notice tone="warning" role="alert" title={t('connected_nodes.left.title')}>
          {list}
          {result.address === undefined && <p>{t('connect_node.unchecked.public')}</p>}
          {again}
        </Notice>
      );
    }
    return (
      <Notice tone="positive" role="status" title={t('connected_nodes.stopped.title')}>
        <span className="wrap-anywhere">
          {t('connected_nodes.stopped.body', { vehicle, host })}
        </span>
        {deleteButton(row)}
      </Notice>
    );
  };

  if (deleting) {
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
            car={deleting.did}
            details={{ name: vehicleOf(deleting) }}
            onCancel={() => setDeleting(null)}
            onDone={(deleted) => {
              setDeleting(null);
              if (!deleted) {
                void reload();
                return;
              }
              setGone((before) => [...before, deleting.did]);
              void stop(deleting);
            }}
          />
        </Suspense>
      </div>
    );
  }

  const list = (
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

      {unlinked !== null && !outcome && (
        <Notice role="status" title={t('connected_nodes.stopped.title')}>
          {t('connected_nodes.removing')}
        </Notice>
      )}
      {told()}

      {failed ? (
        <LoadProblem signedOut={failed === 'signed_out'} onRetry={() => void reload()} />
      ) : !data ? (
        <VehicleSkeleton rows={2} />
      ) : shown.length === 0 ? (
        !unreadable && (
          <p className="text-body-sm text-muted">{t('connected_nodes.empty')}</p>
        )
      ) : (
        <ul className="flex flex-col gap-1.5">{shown.map(card)}</ul>
      )}
      {unreadable && (
        <Notice tone="warning">{t('connected_nodes.unchecked.records')}</Notice>
      )}

      <Dialog
        open={asking !== null}
        onClose={closeDialog}
        role="alertdialog"
        title={
          asking && t('connected_nodes.confirm.title', { vehicle: vehicleOf(asking) })
        }
        description={
          asking &&
          t('connected_nodes.confirm.body', {
            host: hostName(addressOf(asking)),
            choice: t('car_delete.hard.title'),
          })
        }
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

  return (
    <div ref={root} className="contents">
      {list}
    </div>
  );
};
