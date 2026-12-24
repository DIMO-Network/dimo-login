import React, { Suspense, useCallback, useEffect, useRef, useState } from 'react';

import { useUIManager } from '../../context/UIManagerContext';
import { useT, type TranslationKey } from '../../i18n';
import '../../i18n/cars';
import { formatDate, formatList } from '../../i18n/format';
import { lazyScreen } from '../../screens';
import { readBook, type Remembered } from '../../services/v2/nodeBook';
import {
  carsSentBefore,
  connectFailure,
  publicRecord,
  type PublicRecord,
  stopCar,
  type StopResult,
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
// How often it looks whether a car has sent its first data.
const FIRST_SENT_MS = 25_000;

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
 * What a node got before is erased only with the car's DID, so "Erase sent data"
 * deletes that (DeleteCar), and a connection that's still there is then taken
 * away as by Stop. It's offered for as long as there may be data: a car that was
 * stopped stays listed while its public record says that it once named a node and
 * wasn't deleted. Those of another browser are looked for when the person asks,
 * since that needs their sign-in; they have no name here.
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
  // Each car's public record; undefined for one that couldn't be read.
  const [records, setRecords] = useState<Record<string, PublicRecord | undefined>>({});
  /** The node a car's document names now. */
  const namedBy = (did: string) => records[did]?.address;
  const [asking, setAsking] = useState<Row | null>(null);
  const [stopping, setStopping] = useState<string | null>(null);
  /** The car whose link the relay just deleted, while another tab holds up the rest. */
  const [unlinked, setUnlinked] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [askedAgain, setAskedAgain] = useState(0);
  const [erasing, setErasing] = useState<Row | null>(null);
  /** The DIDs that were found deleted here; the relay takes a moment to see it. */
  const [gone, setGone] = useState<string[]>([]);
  /** The person's cars that another browser connected, once they were looked for. */
  const [found, setFound] = useState<string[] | null>(null);
  const [finding, setFinding] = useState<'busy' | 'failed' | null>(null);
  // Back from the erase screen, the page's heading takes the focus again.
  const root = useStepFocus(erasing !== null, { onMount: false });
  const running = useRef(false);
  /** How many searches and stops are over. */
  const [settled, setSettled] = useState(0);
  // So it does when the button that was pressed is gone with what it did: the
  // answer is above it then.
  useEffect(() => {
    if (!settled || document.activeElement !== document.body) return;
    root.current
      ?.querySelector<HTMLElement>('[data-screen-heading]')
      ?.focus({ preventScroll: true });
  }, [settled, root]);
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
  // Connected, or with something left of it.
  const shown = [
    ...sending,
    ...others.filter(({ link, open, did }) => link || open || namedBy(did)),
  ];
  const known = new Set([...shown, ...others].map(({ did }) => did));
  const fromElsewhere: Row[] = (found ?? [])
    .filter((did) => !known.has(did))
    .map((did) => ({ tokenId: null, did, relay: '' }));
  /** A node may still have what it got under this DID. */
  const mayHaveData = (did: string) =>
    !!records[did]?.nodes.length && !records[did].deleted && !gone.includes(did);
  // Stopped whole: all there is to do is to erase what was sent.
  const past = [...others.filter((row) => !shown.includes(row)), ...fromElsewhere].filter(
    ({ did }) => mayHaveData(did),
  );
  const unreadable = others.some(
    ({ link, open, did }) =>
      !link && !open && did in records && records[did] === undefined,
  );

  // The directory is public: reading it signs nothing.
  const readRecords = useCallback((dids: string) => {
    if (!dids) return undefined;
    let current = true;
    void Promise.all(
      dids.split(' ').map(async (did) => [did, await publicRecord(did)] as const),
    ).then((read) => {
      if (current) {
        // One that couldn't be read now keeps the address read before: it may
        // still be there.
        setRecords((before) => ({
          ...before,
          ...Object.fromEntries(
            read.map(([did, record]) => [
              did,
              record ?? (before[did]?.address ? before[did] : undefined),
            ]),
          ),
        }));
      }
    });
    return () => {
      current = false;
    };
  }, []);
  // Read again with each list. For one that sends once is enough: the relay says
  // where to, and the record which nodes it sent to before.
  const wanted = others.map(({ did }) => did).join(' ');
  useEffect(() => readRecords(wanted), [readRecords, wanted, data]);
  const senders = sending.map(({ did }) => did).join(' ');
  useEffect(() => readRecords(senders), [readRecords, senders]);

  /** Connected in full, by the car's own document; the relay is about to see it. */
  const isStarting = ({ link, did }: Row): boolean =>
    !!link?.hostname &&
    (link.state === 'waiting-address' || link.state === 'elsewhere') &&
    namedBy(did) === HTTPS + link.hostname &&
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

  // What the list says of the last sending is old once the person was away. And
  // while nothing was sent yet, they may be watching for the first.
  const refresh = useCallback(async () => {
    if (document.visibilityState === 'visible' && !running.current) {
      await reload({ quiet: true });
    }
  }, [reload]);
  useEffect(() => {
    const onVisible = () => void refresh();
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [refresh]);
  const watching = sending.some(({ link }) => !link?.lastSentAt);
  const [watched, setWatched] = useState(0);
  useEffect(() => {
    if (!watching) return undefined;
    const timer = setTimeout(() => {
      void refresh().then(() => setWatched((times) => times + 1));
    }, FIRST_SENT_MS);
    return () => clearTimeout(timer);
  }, [watching, watched, refresh]);

  /** The address that Stop or Remove takes away: the one the row names. */
  const addressOf = ({ link, open, did }: Row): string | null => {
    const known = link?.hostname ? HTTPS + link.hostname : (open?.address ?? null);
    return link?.state === 'sending' ? known : (namedBy(did) ?? known);
  };
  const hostName = (address: string | null) =>
    address ? hostOf(address) : t('connected_nodes.unknown_node');
  /** The nodes that may have the car's data, by name. */
  const nodesOf = (did: string, ...more: (string | null)[]) => {
    const all = [...(records[did]?.nodes ?? []), ...more].filter((a) => a !== null);
    return [...new Set(all)].map(hostOf);
  };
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
      const named = result.address;
      setRecords((before) => ({
        ...before,
        [did]:
          named === undefined
            ? undefined
            : {
                address: named,
                nodes: [
                  ...new Set([
                    ...(before[did]?.nodes ?? []),
                    ...[named ?? address].filter((a) => a !== null),
                  ]),
                ],
                deleted: before[did]?.deleted ?? false,
              },
      }));
      await reload();
    } finally {
      running.current = false;
      setUnlinked(null);
      setStopping(null);
      setBusy(false);
      setSettled((times) => times + 1);
    }
  };

  const occupied = stopping !== null || finding === 'busy';

  /** Looks for the cars that another browser connected: this one knows only its own. */
  const find = async () => {
    if (running.current) return;
    running.current = true;
    setFinding('busy');
    try {
      if (!(await ready())) return;
      const cars = await carsSentBefore(user);
      setRecords((before) => ({
        ...before,
        ...Object.fromEntries(cars.map(({ did, record }) => [did, record])),
      }));
      setFound(cars.map(({ did }) => did));
      setFinding(null);
    } catch (error) {
      const cancelled = connectFailure(error) === 'cancelled';
      if (!cancelled) reportNodeFailure('find', error);
      setFinding(cancelled ? null : 'failed');
    } finally {
      running.current = false;
      setSettled((times) => times + 1);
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
    const named = namedBy(did);
    let record: string | undefined;
    if (!(did in records)) record = undefined;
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

  // Without its name nobody knows which car a row is. A wrong stop can be put
  // right, but nothing brings back what was erased.
  const nameless = data !== null && !data.owned;
  const eraseButton = (row: Row) =>
    nameless && row.tokenId !== null ? null : (
      <Button
        variant="destructive-ghost"
        size="sm"
        onClick={() => setErasing(row)}
        disabled={occupied}
      >
        <Named
          short={t('erase_sent.action')}
          full={t('erase_sent.title', { vehicle: vehicleOf(row) })}
        />
      </Button>
    );

  const pastCard = (row: Row) => (
    <li
      key={`past ${row.did}`}
      className="flex min-w-0 flex-col gap-2.5 rounded-control bg-card px-3 py-2.5"
    >
      <span className="flex min-w-0 flex-col gap-1">
        <span className="text-body-sm font-medium text-ink wrap-anywhere">
          {vehicleOf(row)}
        </span>
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-label font-normal text-muted">
          {/* While it names a node, somebody else's tool may be sending. */}
          {namedBy(row.did) === null && (
            <StatusChip tone="off">{t('connected_nodes.not_sending')}</StatusChip>
          )}
          <span className="wrap-anywhere">
            {t('connected_nodes.sent_before', {
              host: formatList(nodesOf(row.did)),
            })}
          </span>
        </span>
      </span>
      <span className="flex flex-wrap gap-2">{eraseButton(row)}</span>
    </li>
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
    const checked = live || did in records;
    const erasable =
      link?.reason !== 'vehicle-deleted' &&
      (live ? !gone.includes(did) : mayHaveData(did));
    const address = addressOf(row);
    const before = mayHaveData(did)
      ? nodesOf(did).filter((host) => !address || host !== hostOf(address))
      : [];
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
          {before.length > 0 && (
            <span className="text-label font-normal text-muted wrap-anywhere">
              {t('connected_nodes.sent_before', { host: formatList(before) })}
            </span>
          )}
        </span>
        {checked && (
          <span className="flex flex-wrap gap-2">
            {!live && link?.state === 'waiting-address' && link.hostname && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => onFinish(link)}
                disabled={occupied}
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
              disabled={occupied && stopping !== did}
            >
              <Named
                short={t(live ? 'connected_nodes.stop' : 'connected_nodes.remove')}
                full={t(
                  live ? 'connected_nodes.stop_label' : 'connected_nodes.remove_label',
                  { vehicle },
                )}
              />
            </Button>
            {erasable && eraseButton(row)}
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
        disabled={occupied}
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
      </Notice>
    );
  };

  if (erasing) {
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
            car={erasing.did}
            details={{ name: vehicleOf(erasing) }}
            purpose="erase"
            onCancel={() => setErasing(null)}
            onDone={(deleted) => {
              setErasing(null);
              if (deleted) setGone((before) => [...before, erasing.did]);
              if (deleted && !past.some(({ did }) => did === erasing.did)) {
                void stop(erasing);
              } else {
                setOutcome(null);
                void reload();
              }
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
            <Button variant="secondary" onClick={onBack} disabled={occupied}>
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
      ) : (
        <>
          {nameless && <LoadProblem signedOut={false} onRetry={() => void reload()} />}
          {shown.length === 0 && !unreadable && (
            <p className="text-body-sm text-muted">{t('connected_nodes.empty')}</p>
          )}
          {shown.length + past.length > 0 && (
            <ul className="flex flex-col gap-1.5">
              {shown.map(card)}
              {past.map(pastCard)}
            </ul>
          )}
        </>
      )}
      {unreadable && (
        <Notice tone="warning">{t('connected_nodes.unchecked.records')}</Notice>
      )}
      {finding === 'failed' && (
        <ErrorBox title={t('connect_node.load_error')}>
          {t('share.load_error.body')}
        </ErrorBox>
      )}
      {found && fromElsewhere.length === 0 && finding === null && (
        <p role="status" className="text-body-sm text-muted">
          {t('connected_nodes.find.none')}
        </p>
      )}
      {data && !failed && (!found || finding !== null) && (
        <Button
          variant="ghost"
          fullWidth
          onClick={() => void find()}
          loading={finding === 'busy'}
          loadingLabel={t('car_delete.checking')}
          disabled={occupied}
        >
          {t('connected_nodes.find')}
        </Button>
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
            host: formatList(nodesOf(asking.did, addressOf(asking))) || hostName(null),
            action: t('erase_sent.action'),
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
