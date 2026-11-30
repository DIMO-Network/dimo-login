/* eslint-disable import/first -- vi.mock calls must precede the imports they mock */
import React, { Suspense } from 'react';
import { render, screen } from '@testing-library/react';

const mockCreds: Record<string, unknown> = {};
vi.mock('../../../context/DevCredentialsContext', () => ({
  useDevCredentials: () => mockCreds,
}));
vi.mock('../../../context/UIManagerContext', () => ({
  useUIManager: () => ({ setComponentData: vi.fn() }),
}));
vi.mock('../SelectVehicles', () => ({ default: () => <p>v1 share</p> }));
vi.mock('../v2/ShareRequest', () => ({ ShareRequest: () => <p>v2 share</p> }));

import { VehicleManager } from '../VehicleManager';

const ON = {
  REACT_APP_V2_CARS: 'true',
  REACT_APP_ACCOUNTS_V2_SENDS: 'true',
  REACT_APP_ENVIRONMENT: 'dev',
  REACT_APP_ORG_HOST_URL: 'https://org-host.example',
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

it('keeps an app DID off v2 while the flag is off', async () => {
  process.env.REACT_APP_ENVIRONMENT = 'prod';
  renderManager({ clientId: APP, entryState: 'VEHICLE_MANAGER', permissions: '1' });
  expect(await screen.findByText('v1 share')).toBeInTheDocument();
});
