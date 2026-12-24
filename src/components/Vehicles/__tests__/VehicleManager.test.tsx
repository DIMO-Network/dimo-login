/* eslint-disable import/first -- vi.mock calls must precede the imports they mock */
import React, { Suspense } from 'react';
import { render, screen } from '@testing-library/react';

const OWNER = '0x00000000000000000000000000000000000000aa';
const mockSetUiState = vi.fn();
const mockCreds: Record<string, unknown> = {};
vi.mock('../../../context/DevCredentialsContext', () => ({
  useDevCredentials: () => mockCreds,
}));
vi.mock('../../../context/UIManagerContext', () => ({
  useUIManager: () => ({ setComponentData: vi.fn(), setUiState: mockSetUiState }),
}));
vi.mock('../../../context/AuthContext', () => ({
  useAuthContext: () => ({ user: { smartContractAddress: OWNER } }),
}));
vi.mock('../SelectVehicles', () => ({ default: () => <p>v1 share</p> }));
vi.mock('../v2/ShareRequest', () => ({ ShareRequest: () => <p>v2 share</p> }));

import { VehicleManager } from '../VehicleManager';
import {
  markTeslaResumed,
  resetTeslaFlow,
  saveTeslaProgress,
} from '../../../utils/teslaFlow';

const ON = {
  REACT_APP_ORG_HOST_URL: 'https://org-host.example',
  REACT_APP_DAUTH_URL: 'https://dauth.example',
  REACT_APP_DID_DIRECTORY_URL: 'https://did.example',
};

const renderManager = (creds: Record<string, unknown>) => {
  Object.keys(mockCreds).forEach((key) => delete mockCreds[key]);
  Object.assign(mockCreds, creds);
  render(
    <Suspense fallback={<p>loading</p>}>
      <VehicleManager />
    </Suspense>,
  );
};

beforeEach(() => Object.assign(process.env, ON));
afterEach(() => Object.keys(ON).forEach((key) => delete process.env[key]));

const APP = 'did:dimo:appappappappappappappapp';

it('sends a share request from an app DID to the v2 share request', async () => {
  renderManager({ clientId: APP, entryState: 'VEHICLE_MANAGER', abilities: 'raw:read' });
  expect(await screen.findByText('v2 share')).toBeInTheDocument();
});

it('keeps an app DID off v2 outside the share entry state', async () => {
  renderManager({ clientId: APP, entryState: 'ACCOUNT_MANAGER', permissions: '1' });
  expect(await screen.findByText('v1 share')).toBeInTheDocument();
});

it('keeps a request from a v1 client ID on the v1 share', async () => {
  renderManager({
    clientId: '0x2222222222222222222222222222222222222222',
    permissions: '1',
  });
  expect(await screen.findByText('v1 share')).toBeInTheDocument();
});

it('keeps an app DID off v2 without the config', async () => {
  delete process.env.REACT_APP_DID_DIRECTORY_URL;
  renderManager({ clientId: APP, entryState: 'VEHICLE_MANAGER', permissions: '1' });
  expect(await screen.findByText('v1 share')).toBeInTheDocument();
});

describe('a Tesla left half connected', () => {
  const clientId = '0x2222222222222222222222222222222222222222';
  beforeEach(resetTeslaFlow);

  it('goes on with the Tesla step, with the list behind it', () => {
    saveTeslaProgress({ owner: OWNER, clientId }, { tokenId: 42 });
    renderManager({ clientId, permissions: '1' });
    expect(mockSetUiState).toHaveBeenCalledWith('CONNECT_TESLA', { setBack: true });
    expect(screen.queryByText('v1 share')).not.toBeInTheDocument();
  });

  it('stays on the list after Back from it', async () => {
    saveTeslaProgress({ owner: OWNER, clientId }, { tokenId: 42 });
    markTeslaResumed();
    renderManager({ clientId, permissions: '1' });
    expect(await screen.findByText('v1 share')).toBeInTheDocument();
    expect(mockSetUiState).not.toHaveBeenCalled();
  });

  it('is nothing to another account or app', async () => {
    saveTeslaProgress({ owner: OWNER, clientId: '0xother' }, { tokenId: 42 });
    renderManager({ clientId, permissions: '1' });
    expect(await screen.findByText('v1 share')).toBeInTheDocument();
  });
});
