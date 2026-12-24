import React, { useCallback, useEffect, useState } from 'react';
import { ExclamationTriangleIcon } from '@heroicons/react/24/outline';

import { useT } from '../../i18n';
import '../../i18n/cars';
import {
  type ConnectedVehicle,
  fetchNode,
  RelayError,
  type RelayNode,
} from '../../services/v2/nodeRelay';
import { connectLink, dropConnectLink } from '../../utils/connectNodePage';
import { ActionBar, Button, DoneHeader, Screen } from '../ui';
import { VehicleSkeleton } from '../Vehicles/VehicleList';
import { useStepFocus } from '../Vehicles/v2/useStepFocus';
import { ConnectCar } from './ConnectCar';
import { ConnectedNodes } from './ConnectedNodes';
import { clearDraft, readDraft, updateDraft } from './draft';
import { LoadProblem } from './LoadProblem';
import { reportNodeFailure } from './reportNodeFailure';
import { useNodeVehicles } from './useNodeVehicles';

/** The node of the connect link, asked of the relay: the only word on it that's shown. */
const useLinkedNode = () => {
  const [link] = useState(connectLink);
  const [node, setNode] = useState<RelayNode | 'invalid' | 'failed' | null>(
    link === 'invalid' ? 'invalid' : null,
  );

  const load = useCallback(async () => {
    if (!link || link === 'invalid') return;
    setNode(null);
    try {
      setNode(await fetchNode(link));
    } catch (error) {
      const gone = error instanceof RelayError && error.code === 'unknown-node';
      if (!gone) reportNodeFailure('node', error);
      setNode(gone ? 'invalid' : 'failed');
    }
  }, [link]);

  useEffect(() => {
    void load();
  }, [load]);

  return { link, node, load };
};

/**
 * /connect-node, on DIMO's own login (docs/flows.md): with a node's connect
 * link, sending a vehicle's data there (ConnectCar); without one, Connected
 * nodes, where that is stopped. Signed in as the dex client node-relay, whose
 * session reads both lists; only a confirmation signs anything.
 */
export const ConnectNode = () => {
  const t = useT();
  const vehicles = useNodeVehicles();
  const { link, node, load } = useLinkedNode();
  const [view, setView] = useState<'link' | 'nodes'>(link ? 'link' : 'nodes');
  const person = vehicles.user.subOrganizationId;
  const [finishing, setFinishing] = useState<ConnectedVehicle | null>(
    () => readDraft(person).finishing ?? null,
  );
  const root = useStepFocus(finishing ? 'finish' : view, { onMount: false });

  const finish = (vehicle: ConnectedVehicle) => {
    updateDraft(person, { finishing: vehicle, interrupted: false });
    setFinishing(vehicle);
  };
  const openNodes = () => {
    clearDraft();
    setFinishing(null);
    setView('nodes');
    void vehicles.reload();
  };

  let content: React.ReactNode;
  if (finishing) {
    content = (
      <ConnectCar
        key="finish"
        node={{
          nodeId: finishing.nodeId,
          hostname: finishing.hostname,
          relayDid: finishing.relayDid,
          address: `https://${finishing.hostname}`,
        }}
        only={finishing.tokenId}
        vehicles={vehicles}
        onNodes={openNodes}
      />
    );
  } else if (view === 'nodes') {
    content = (
      <ConnectedNodes
        vehicles={vehicles}
        onFinish={finish}
        {...(link && link !== 'invalid' && node !== 'invalid'
          ? { onBack: () => setView('link') }
          : {})}
      />
    );
  } else if (node === 'invalid') {
    content = (
      <Screen
        actions={
          <ActionBar>
            <Button
              onClick={() => {
                dropConnectLink();
                openNodes();
              }}
            >
              {t('connected_nodes.title')}
            </Button>
          </ActionBar>
        }
      >
        <DoneHeader
          tone="negative"
          icon={<ExclamationTriangleIcon className="size-6" />}
          title={t('connect_node.link.title')}
        >
          {t('connect_node.link.body')}
        </DoneHeader>
      </Screen>
    );
  } else if (node === 'failed') {
    content = (
      <Screen>
        <LoadProblem signedOut={false} onRetry={() => void load()} />
      </Screen>
    );
  } else if (!node || !link || link === 'invalid') {
    content = (
      <Screen>
        <VehicleSkeleton />
      </Screen>
    );
  } else {
    content = (
      <ConnectCar node={node} code={link.code} vehicles={vehicles} onNodes={openNodes} />
    );
  }

  return (
    <div ref={root} className="contents">
      {content}
    </div>
  );
};

export default ConnectNode;
