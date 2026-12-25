/* eslint-disable import/first -- vi.mock calls must precede the imports they mock */
import { renderHook } from '@testing-library/react';
import type { PhoneCodeProof } from '@dimo-network/transactions/accounts';

import type { UserObject } from '../../models/user';

const mockAttach = vi.fn();
const mockDetach = vi.fn();
const mockRead = vi.fn();
vi.mock('../../services/v2/accountPhone', () => ({
  attachProvenPhone: (...args: unknown[]) => mockAttach(...args),
  detachAccountPhone: (...args: unknown[]) => mockDetach(...args),
  readAccountPhone: () => mockRead(),
}));
const mockResetClient = vi.fn();
vi.mock('../../services/walletLoader', () => ({
  signInStepsWithSigner: async () => ({
    getKernelSigner: () => ({ resetClient: mockResetClient }),
  }),
}));
vi.mock('../../context/DevCredentialsContext', () => ({
  useDevCredentials: () => ({ clientId: '0xc' }),
}));
const USER = { email: 'jun@x.co', subOrganizationId: 'sub-jun' } as UserObject;
const mockSetUser = vi.fn();
vi.mock('../../context/AuthContext', () => ({
  useAuthContext: () => ({ user: USER, setUser: mockSetUser }),
}));

import { useAccountPhone } from '../useAccountPhone';
import { usePhoneProof } from '../usePhoneProof';
import {
  getUserFromLocalStorage,
  storeUserInLocalStorage,
} from '../../services/storageService';

const PROOF = { phone: '+12125550123' } as PhoneCodeProof;
const phoneProof = () => renderHook(() => usePhoneProof()).result.current;
const accountPhone = () => renderHook(() => useAccountPhone()).result.current;
const stored = () => getUserFromLocalStorage('0xc')?.hasPhone;
/** What the last change makes of whoever is signed in by then. */
const changed = (user: UserObject) => mockSetUser.mock.lastCall![0](user);

beforeEach(() => {
  localStorage.clear();
  storeUserInLocalStorage('0xc', USER);
  phoneProof().hold(phoneProof().start(), PROOF);
});
afterEach(() => phoneProof().drop());

it('an attach is for the account signed in, and records that it can sign in by text', async () => {
  mockAttach.mockResolvedValue({ kind: 'added', hasPhone: true });
  await accountPhone().attach(PROOF, { replace: true });
  expect(mockAttach).toHaveBeenCalledWith({
    proof: PROOF,
    subOrganizationId: 'sub-jun',
    replace: true,
    stillHeld: expect.any(Function),
  });
  expect(stored()).toBe(true);
  expect(changed(USER)).toEqual({ ...USER, hasPhone: true });
  // Not whoever signed in meanwhile.
  const other = { ...USER, subOrganizationId: 'sub-kim' };
  expect(changed(other)).toBe(other);
});

it('counts a number as held only while it is this one', async () => {
  mockAttach.mockResolvedValue({ kind: 'added', hasPhone: true });
  await accountPhone().attach(PROOF);
  const { stillHeld } = mockAttach.mock.lastCall![0];
  expect(stillHeld()).toBe(true);
  phoneProof().hold(phoneProof().start(), { ...PROOF });
  expect(stillHeld()).toBe(false);
  phoneProof().drop();
  expect(stillHeld()).toBe(false);
});

it('any other answer records nothing', async () => {
  mockAttach.mockResolvedValue({ kind: 'on_another_account' });
  await accountPhone().attach(PROOF);
  expect(stored()).toBeUndefined();
  expect(mockSetUser).not.toHaveBeenCalled();
});

it('a removal records that it can’t any more, and a failed one nothing', async () => {
  mockDetach.mockResolvedValue({ kind: 'failed' });
  await expect(accountPhone().detach()).resolves.toEqual({ kind: 'failed' });
  expect(stored()).toBeUndefined();

  mockDetach.mockResolvedValue({ kind: 'removed' });
  await accountPhone().detach();
  expect(mockDetach).toHaveBeenCalledWith('sub-jun');
  expect(stored()).toBe(false);
  expect(changed(USER)).toEqual({ ...USER, hasPhone: false });
});

it('reading it records what the account says, and an outage nothing', async () => {
  for (const nothing of [null, 'signed_out']) {
    mockRead.mockResolvedValue(nothing);
    await expect(accountPhone().read()).resolves.toBe(nothing);
  }
  expect(stored()).toBeUndefined();
  const phone = { number: '+12125550123', verifiedAt: 'x', hasPhone: true };
  mockRead.mockResolvedValue(phone);
  await expect(accountPhone().read()).resolves.toBe(phone);
  expect(stored()).toBe(true);
  // Never the number.
  expect(JSON.stringify({ ...localStorage })).not.toContain('5550123');
});

it.each([
  ['otp_session', { privateKey: 'k', publicKey: 'p', session: 's' }, false],
  ['passkey', {}, true],
])(
  'ending a refused %s session leaves only what can open another',
  async (type, more, kept) => {
    const key = 'turnkey_session_sub-jun';
    localStorage.setItem(
      key,
      JSON.stringify({ sessionType: type, expiresAt: Date.now() + 1e6, ...more }),
    );
    await accountPhone().endSession();
    expect(mockResetClient).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem(key) !== null).toBe(kept);
  },
);
