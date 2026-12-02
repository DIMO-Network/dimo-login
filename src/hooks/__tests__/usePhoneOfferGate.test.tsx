/* eslint-disable import/first -- vi.mock calls must precede the imports they mock */
import React from 'react';
import { act, render } from '@testing-library/react';

const mockAccountPhone = vi.fn();
const mockSnoozed = vi.fn();
const mockPreload = vi.fn();
vi.mock('../../services/v2/phone', () => ({
  accountPhone: (...a: unknown[]) => mockAccountPhone(...a),
}));
vi.mock('../../services/accountStore', () => ({
  isPhoneOfferSnoozed: (...a: unknown[]) => mockSnoozed(...a),
}));
vi.mock('../../screens', () => ({
  PasskeyOffer: { preload: vi.fn() },
  PhoneAdd: { preload: () => mockPreload() },
}));

import { usePasskeyOfferGate } from '../usePasskeyOfferGate';
import { UiStates } from '../../enums';
import type { UserObject } from '../../models/user';

const ACCOUNT = { email: 'a@b.co', subOrganizationId: 'sub-1' } as UserObject;
const setUiState = vi.fn();
let gate!: ReturnType<typeof usePasskeyOfferGate>;
const Probe = () => {
  gate = usePasskeyOfferGate(setUiState);
  return null;
};
const saved = { ...process.env };

beforeEach(() => {
  vi.clearAllMocks();
  mockAccountPhone.mockResolvedValue(null);
  mockSnoozed.mockReturnValue(false);
  process.env.REACT_APP_SMS_SIGN_IN = 'true';
  process.env.REACT_APP_ACCOUNTS_V2_SENDS = 'true';
  render(<Probe />);
});
afterEach(() => {
  process.env = { ...saved };
});

it('offers an account with no phone, and loads the screen first', async () => {
  await expect(gate.decidePhone(ACCOUNT)).resolves.toBe(true);
  expect(mockAccountPhone).toHaveBeenCalledWith(ACCOUNT);
  expect(mockPreload).toHaveBeenCalled();
});

it('not an account that has a phone', async () => {
  mockAccountPhone.mockResolvedValue('+15551234567');
  await expect(gate.decidePhone(ACCOUNT)).resolves.toBe(false);
  expect(mockPreload).not.toHaveBeenCalled();
});

it('not within 30 days of "Not now", and without reading Turnkey', async () => {
  mockSnoozed.mockReturnValue(true);
  await expect(gate.decidePhone(ACCOUNT)).resolves.toBe(false);
  expect(mockSnoozed).toHaveBeenCalledWith('sub-1');
  expect(mockAccountPhone).not.toHaveBeenCalled();
});

it.each(['REACT_APP_SMS_SIGN_IN', 'REACT_APP_ACCOUNTS_V2_SENDS'])(
  'never with %s off, and nothing is read',
  async (flag) => {
    delete process.env[flag];
    await expect(gate.decidePhone(ACCOUNT)).resolves.toBe(false);
    expect(mockAccountPhone).not.toHaveBeenCalled();
  },
);

it('a read that fails or hangs goes on without the offer', async () => {
  mockAccountPhone.mockRejectedValue(new Error('no session'));
  await expect(gate.decidePhone(ACCOUNT)).resolves.toBe(false);
  vi.useFakeTimers();
  mockAccountPhone.mockReturnValue(new Promise(() => {}));
  const pending = gate.decidePhone(ACCOUNT);
  await vi.advanceTimersByTimeAsync(5_000);
  await expect(pending).resolves.toBe(false);
  vi.useRealTimers();
});

it('holds the sign-in on the phone screen, then goes on once', () => {
  const proceed = vi.fn();
  act(() => gate.hold(proceed, UiStates.PHONE_ADD));
  expect(setUiState).toHaveBeenCalledWith(UiStates.PHONE_ADD);
  gate.continueAfterSignIn();
  gate.continueAfterSignIn();
  expect(proceed).toHaveBeenCalledTimes(1);
});
