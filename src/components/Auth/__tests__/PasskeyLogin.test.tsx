/* eslint-disable import/first -- vi.mock calls must precede the imports they mock */
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';

const mockMarkPasskeyRecovery = vi.fn();
const mockSetUiState = vi.fn();
vi.mock('../../../context/AuthContext', () => ({
  useAuthContext: () => ({
    user: { email: 'jun@example.com' },
    // The prompt stays open for these tests.
    completePasskeyLogin: () => new Promise(() => {}),
    resetUser: vi.fn(),
    markPasskeyRecovery: mockMarkPasskeyRecovery,
  }),
}));
vi.mock('../../../context/UIManagerContext', () => ({
  useUIManager: () => ({ setError: vi.fn(), setUiState: mockSetUiState, error: null }),
}));
vi.mock('../../../context/DevCredentialsContext', () => ({
  useDevCredentials: () => ({}),
}));

import { PasskeyLogin } from '../PasskeyLogin';
import { PasskeyLoginFail } from '../PasskeyLoginFail';
import { UiStates } from '../../../enums';

// Typed bob@x.co, then chose jun's account: the passkey asked for is jun's.
it.each([
  ['the passkey prompt', () => <PasskeyLogin email="bob@x.co" />],
  ['the passkey retry screen', () => <PasskeyLoginFail email="bob@x.co" />],
])('%s names the signed-in account, not an email typed earlier', (_, screenFor) => {
  render(screenFor());
  expect(screen.getByText(/Use the passkey for jun@example.com/)).toBeInTheDocument();
});

it('the retry screen’s “Email me a code instead” marks the code sign-in as a way back to a passkey', () => {
  render(<PasskeyLoginFail email="jun@example.com" />);
  fireEvent.click(screen.getByRole('button', { name: 'Email me a code instead' }));
  expect(mockMarkPasskeyRecovery).toHaveBeenCalledTimes(1);
  expect(mockSetUiState).toHaveBeenCalledWith(UiStates.OTP_INPUT);
  expect(mockMarkPasskeyRecovery.mock.invocationCallOrder[0]).toBeLessThan(
    mockSetUiState.mock.invocationCallOrder[0],
  );
});

it('its other ways on don’t mark anything', () => {
  render(<PasskeyLoginFail email="jun@example.com" />);
  fireEvent.click(screen.getByRole('button', { name: 'Use passkey' }));
  fireEvent.click(screen.getByRole('button', { name: 'Use another account' }));
  expect(mockMarkPasskeyRecovery).not.toHaveBeenCalled();
});
