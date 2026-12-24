/* eslint-disable import/first -- vi.mock calls must precede the imports they mock */
import React from 'react';
import { act, render, screen } from '@testing-library/react';

let mockComponentData: unknown = null;
vi.mock('../../../context/UIManagerContext', () => ({
  useUIManager: () => ({ componentData: mockComponentData, goBack: vi.fn() }),
}));
vi.mock('../../../context/DevCredentialsContext', () => ({
  useDevCredentials: () => ({
    devLicenseAlias: 'Hanami Insurance',
    redirectUri: 'https://hanami-insurance.example/callback',
  }),
}));

import { ConnectDevice } from '../ConnectDevice';
import { changeLanguage } from '../../../i18n';

afterEach(async () => {
  await act(async () => {
    await changeLanguage('en');
  });
});

it('names the vehicle the compatibility check found', () => {
  // What CompatibilityCheck leaves in componentData before Add this vehicle.
  mockComponentData = {
    vehicleToAdd: {
      name: '2021 Ford Bronco',
      vin: '1FMEE5DP5MLA00000',
      deviceDefinitionId: 'ford_bronco_2021',
    },
  };
  render(<ConnectDevice />);
  expect(
    screen.getByRole('heading', { name: 'Connect your 2021 Ford Bronco' }),
  ).toBeInTheDocument();
});

it('opens without a vehicle, from a link straight to it', () => {
  mockComponentData = null;
  render(<ConnectDevice />);
  expect(screen.getByRole('heading', { name: /Connect your/ })).toBeInTheDocument();
});

it('names it in Japanese too', async () => {
  mockComponentData = { vehicleToAdd: { name: '2021 Ford Bronco' } };
  await act(async () => {
    await changeLanguage('ja');
  });
  render(<ConnectDevice />);
  expect(
    screen.getByRole('heading', { name: '2021 Ford Broncoを接続' }),
  ).toBeInTheDocument();
});
