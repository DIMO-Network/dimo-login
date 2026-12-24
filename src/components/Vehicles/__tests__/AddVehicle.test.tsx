/* eslint-disable import/first -- vi.mock calls must precede the imports they mock */
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';

const mockCreds: Record<string, unknown> = {};
const mockUi = { setComponentData: vi.fn(), setUiState: vi.fn() };
vi.mock('../../../context/DevCredentialsContext', () => ({
  useDevCredentials: () => ({
    redirectUri: 'https://acme.example/callback',
    ...mockCreds,
  }),
}));
vi.mock('../../../context/UIManagerContext', () => ({ useUIManager: () => mockUi }));
vi.mock('../../../services/identityService', () => ({ fetchPowertrainTypes: vi.fn() }));

import { AddVehicle } from '../AddVehicle';

beforeEach(() => {
  Object.keys(mockCreds).forEach((key) => delete mockCreds[key]);
});

it('goes straight to connecting a Tesla, with the lookup for other makes below', () => {
  render(<AddVehicle />);
  fireEvent.click(screen.getByRole('button', { name: /connect a tesla/i }));
  expect(mockUi.setUiState).toHaveBeenCalledWith('CONNECT_TESLA', { setBack: true });
  expect(screen.getByRole('heading', { name: 'Another vehicle' })).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText(/VIN/), {
    target: { value: '1FMEE5DP5MLA00000' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Check compatibility' }));
  expect(mockUi.setComponentData).toHaveBeenCalledWith({
    vinNumber: '1FMEE5DP5MLA00000',
    country: 'USA',
  });
});

it.each([
  [{ vehicleMakes: ['Ford'] }, false],
  [{ vehicleMakes: ['Ford', 'TESLA'] }, true],
  [{ powertrainTypes: ['ICE'] }, false],
  [{ powertrainTypes: ['BEV'], vehicleMakes: [] }, true],
])('offers a Tesla only to an app that takes one: %j', (creds, offered) => {
  Object.assign(mockCreds, creds);
  render(<AddVehicle />);
  const button = screen.queryByRole('button', { name: /connect a tesla/i });
  expect(Boolean(button)).toBe(offered);
});
