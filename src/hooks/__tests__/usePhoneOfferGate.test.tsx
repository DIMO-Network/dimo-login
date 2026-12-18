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
  mockAccountPhone.mockResolvedValue(null);
  mockSnoozed.mockReturnValue(false);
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

it.each(['REACT_APP_DAUTH_URL', 'REACT_APP_DID_DIRECTORY_URL'])(
  'never offers a phone without %s: the add can only fail',
  async (name) => {
    delete process.env[name];
    await expect(gate.decidePhone(ACCOUNT)).resolves.toBe(false);
    expect(mockAccountPhone).not.toHaveBeenCalled();
    expect(mockPreload).not.toHaveBeenCalled();
  },
);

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
