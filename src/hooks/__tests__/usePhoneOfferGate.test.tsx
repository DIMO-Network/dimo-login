/* eslint-disable import/first -- vi.mock calls must precede the imports they mock */
import React from 'react';
import { act, render } from '@testing-library/react';

const mockSnoozed = vi.fn();
const mockPreload = vi.fn();
const mockFinishPreload = vi.fn();
vi.mock('../../services/accountStore', () => ({
  isPhoneOfferSnoozed: (...a: unknown[]) => mockSnoozed(...a),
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
} as UserObject;
const setUiState = vi.fn();
let gate!: ReturnType<typeof usePasskeyOfferGate>;
const Probe = () => {
  gate = usePasskeyOfferGate(setUiState);
  return null;
};
const saved = { ...process.env };

const V2_ENV = {
  REACT_APP_DIMO_ACCOUNTS_URL: 'https://accounts.example/api',
  REACT_APP_DAUTH_URL: 'https://dauth.example',
  REACT_APP_DID_DIRECTORY_URL: 'https://directory.example',
  REACT_APP_TURNKEY_PARENT_ORG_ID: 'parent-org',
  REACT_APP_POLYGON_RPC_URL: 'https://rpc.example',
};

// decidePhone gives the whole decision PHONE_DECISION_MS (3 s), its dynamic
// import of accountsV2 (and the transactions SDK under it) included. Cold, that
// import alone takes most of the window, and more on a loaded machine, so the
// offer timed out. Loaded here first, the window times the decision itself.
beforeAll(async () => {
  await import('../../services/v2/accountsV2');
}, 60_000);

beforeEach(() => {
  vi.clearAllMocks();
  Object.assign(process.env, V2_ENV);
  mockSnoozed.mockReturnValue(false);
  render(<Probe />);
});
afterEach(() => {
  process.env = { ...saved };
});

it('offers an account with no phone, and loads the screen first', async () => {
  await expect(gate.decidePhone(ACCOUNT)).resolves.toBe(true);
  expect(mockPreload).toHaveBeenCalled();
});

it.each(['REACT_APP_DAUTH_URL', 'REACT_APP_DID_DIRECTORY_URL'])(
  'never offers a phone without %s: the add can only fail',
  async (name) => {
    delete process.env[name];
    await expect(gate.decidePhone(ACCOUNT)).resolves.toBe(false);
    expect(mockPreload).not.toHaveBeenCalled();
  },
);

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
