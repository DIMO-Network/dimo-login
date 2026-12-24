/* eslint-disable import/first -- vi.mock calls must precede the imports they mock */
import React, { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';

const mockUi: Record<string, unknown> = {};
vi.mock('../../../context/UIManagerContext', () => ({ useUIManager: () => mockUi }));
vi.mock('../../../context/AuthContext', () => ({
  useAuthContext: () => ({ jwt: 'jwt' }),
}));
vi.mock('../../../context/DevCredentialsContext', () => ({
  useDevCredentials: () => ({
    devLicenseAlias: 'Acme',
    redirectUri: 'https://acme.example',
  }),
}));
const mockDecode = vi.fn();
vi.mock('../../../services/deviceDefinitionsService', async (original) => ({
  ...(await original<object>()),
  getDeviceDefinitionIdFromVin: (...args: unknown[]) => mockDecode(...args),
}));

import { CompatibilityCheck } from '../CompatibilityCheck';

const TYPED = { vinNumber: '1FMEE5DP5MLA00000', country: 'USA' };

const Host = ({ data }: { data: unknown }) => {
  const [componentData, setComponentData] = useState(data);
  Object.assign(mockUi, { componentData, setComponentData });
  return <CompatibilityCheck />;
};

beforeEach(() => Object.assign(mockUi, { setUiState: vi.fn(), goBack: vi.fn() }));

it.each([
  ['ford_bronco_2021', '2021 Ford Bronco', 'CONNECT_DEVICE'],
  ['tesla_model-y_2025', '2025 Tesla Model-y', 'CONNECT_TESLA'],
])('sends %s on to how it connects', async (deviceDefinitionId, name, next) => {
  mockDecode.mockResolvedValue({ success: true, data: { deviceDefinitionId } });
  render(<Host data={TYPED} />);
  expect(
    await screen.findByRole('heading', { name: `Your ${name} is supported` }),
  ).toBeInTheDocument();
  expect(mockDecode).toHaveBeenCalledWith(
    { vin: TYPED.vinNumber, countryCode: 'USA' },
    'jwt',
  );
  fireEvent.click(screen.getByRole('button', { name: 'Add this vehicle' }));
  expect(mockUi.setUiState).toHaveBeenCalledWith(next, { setBack: true });
});

it('says so when the VIN can’t be read', async () => {
  mockDecode.mockResolvedValue({ success: false, error: 'no match' });
  render(<Host data={TYPED} />);
  expect(
    await screen.findByRole('heading', { name: 'This vehicle isn’t supported' }),
  ).toBeInTheDocument();
});

it('still has the answer after Back from the next screen', () => {
  render(
    <Host
      data={{
        ...TYPED,
        vehicleToAdd: {
          name: '2021 Ford Bronco',
          vin: 'x',
          deviceDefinitionId: 'ford_bronco_2021',
        },
      }}
    />,
  );
  expect(
    screen.getByRole('heading', { name: 'Your 2021 Ford Bronco is supported' }),
  ).toBeInTheDocument();
  expect(mockDecode).not.toHaveBeenCalled();
});
