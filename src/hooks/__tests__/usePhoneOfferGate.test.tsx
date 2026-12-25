/* eslint-disable import/first -- vi.mock calls must precede the imports they mock */
import React from 'react';
import { act, render } from '@testing-library/react';

const mockSnoozed = vi.fn();
const mockPreload = vi.fn();
const mockFinishPreload = vi.fn();
vi.mock('../../services/accountStore', () => ({
  isPhoneOfferSnoozed: (...a: unknown[]) => mockSnoozed(...a),
}));
const mockStatus = vi.fn();
vi.mock('../../services/v2/phoneStatus', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/v2/phoneStatus')>()),
  phoneStatus: () => mockStatus(),
}));
vi.mock('../../screens', () => ({
  PasskeyOffer: { preload: vi.fn() },
  PhoneAdd: { preload: () => mockPreload() },
  PhoneFinish: { preload: () => mockFinishPreload() },
}));

import { usePasskeyOfferGate } from '../usePasskeyOfferGate';
import { UiStates } from '../../enums';
import type { UserObject } from '../../models/user';

const ACCOUNT = {
  email: 'a@b.co',
  subOrganizationId: 'sub-1',
  hasPhone: false,
  emailVerified: true,
} as UserObject;
const setUiState = vi.fn();
let gate!: ReturnType<typeof usePasskeyOfferGate>;
const Probe = () => {
  gate = usePasskeyOfferGate(setUiState);
  return null;
};
beforeEach(() => {
  vi.clearAllMocks();
  mockStatus.mockResolvedValue({ signIn: 'on', offers: true, country: 'US' });
  mockSnoozed.mockReturnValue(false);
  render(<Probe />);
});
afterEach(() => localStorage.clear());

it('offers an account with no phone, and loads the screen first', async () => {
  await expect(gate.decidePhone(ACCOUNT)).resolves.toBe(true);
  expect(mockPreload).toHaveBeenCalled();
});

it.each([
  ['accounts doesn’t offer them', { signIn: 'on', offers: false, country: 'US' }],
  ['an accounts from before offers', { signIn: 'on', country: 'US' }],
  ['signing in with one is off', { signIn: 'off', offers: true, country: 'US' }],
  [
    'it’s for staff, in a browser that isn’t previewing',
    { signIn: 'staff', offers: true, country: 'US' },
  ],
  [
    'the person is outside the US and Canada',
    { signIn: 'on', offers: true, country: 'MX' },
  ],
  ['the country isn’t known', { signIn: 'on', offers: true, country: null }],
])('never when %s', async (_, status) => {
  mockStatus.mockResolvedValue(status);
  await expect(gate.decidePhone(ACCOUNT)).resolves.toBe(false);
  expect(mockPreload).not.toHaveBeenCalled();
});

it('not an account whose email isn’t verified: it can’t have a number', async () => {
  await expect(gate.decidePhone({ ...ACCOUNT, emailVerified: false })).resolves.toBe(
    false,
  );
  expect(mockStatus).not.toHaveBeenCalled();
});

it('an accounts that doesn’t say in time holds nobody up', async () => {
  vi.useFakeTimers();
  mockStatus.mockReturnValue(new Promise(() => {}));
  const pending = gate.decidePhone(ACCOUNT);
  await vi.advanceTimersByTimeAsync(1_500);
  await expect(pending).resolves.toBe(false);
  vi.useRealTimers();
});

it.each([
  ['has a phone', true],
  ['may have one', undefined],
])('not an account that %s', async (_, hasPhone) => {
  await expect(gate.decidePhone({ ...ACCOUNT, hasPhone })).resolves.toBe(false);
  expect(mockPreload).not.toHaveBeenCalled();
});

it('not within 30 days of "Not now"', async () => {
  mockSnoozed.mockReturnValue(true);
  await expect(gate.decidePhone(ACCOUNT)).resolves.toBe(false);
  expect(mockSnoozed).toHaveBeenCalledWith('sub-1');
  expect(mockPreload).not.toHaveBeenCalled();
});

it('a screen that fails to load, or hangs, goes on without the offer', async () => {
  mockPreload.mockRejectedValue(new Error('chunk'));
  await expect(gate.decidePhone(ACCOUNT)).resolves.toBe(false);
  vi.useFakeTimers();
  mockPreload.mockReturnValue(new Promise(() => {}));
  const pending = gate.decidePhone(ACCOUNT);
  await vi.advanceTimersByTimeAsync(5_000);
  await expect(pending).resolves.toBe(false);
  vi.useRealTimers();
});

it('adding a proven number waits for its screen, but not for ever', async () => {
  mockFinishPreload.mockResolvedValue({});
  await expect(gate.finishLoads()).resolves.toBe(true);
  mockFinishPreload.mockRejectedValue(new Error('chunk'));
  await expect(gate.finishLoads()).resolves.toBe(false);
  vi.useFakeTimers();
  mockFinishPreload.mockReturnValue(new Promise(() => {}));
  const pending = gate.finishLoads();
  await vi.advanceTimersByTimeAsync(8_000);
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
