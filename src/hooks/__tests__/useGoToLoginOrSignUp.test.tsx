import React from 'react';
import { render, act } from '@testing-library/react';

import { useGoToLoginOrSignUp } from '../useGoToLoginOrSignUp';
import { UiStates } from '../../enums';

const setUser = vi.fn();
const setUiState = vi.fn();

vi.mock('../../context/AuthContext', () => ({
  useAuthContext: () => ({ setUser }),
}));
vi.mock('../../context/UIManagerContext', () => ({
  useUIManager: () => ({ setUiState }),
}));

// Probe component: this repo's @testing-library/react has no renderHook.
const go = (email: string) => {
  let fn!: ReturnType<typeof useGoToLoginOrSignUp>;
  const Probe = () => {
    fn = useGoToLoginOrSignUp();
    return null;
  };
  render(<Probe />);
  act(() => fn(email));
};

const remember = (account: Record<string, unknown>) =>
  localStorage.setItem('dimo_accounts', JSON.stringify([{ lastUsedAt: 1, ...account }]));

const fetchSpy = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  vi.stubGlobal('fetch', fetchSpy);
  vi.stubGlobal('PublicKeyCredential', function PublicKeyCredential() {});
  process.env.REACT_APP_TURNKEY_PARENT_ORG_ID = 'parent-org';
});
afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.REACT_APP_TURNKEY_PARENT_ORG_ID;
});

it('sends any email to its code, with no lookup: the code signs in or leads to sign-up', () => {
  go('a@b.co');
  expect(fetchSpy).not.toHaveBeenCalled();
  expect(setUser).toHaveBeenCalledWith({
    email: 'a@b.co',
    subOrganizationId: '',
    hasPasskey: false,
    walletAddress: null,
    smartContractAddress: null,
    emailVerified: false,
  });
  expect(setUiState).toHaveBeenCalledWith(UiStates.OTP_INPUT);
});

it('sends an account this device remembers with a passkey to the passkey, whatever the case typed', () => {
  remember({
    email: 'a@b.co',
    subOrganizationId: 'sub-a',
    hasPasskey: true,
    walletAddress: '0xw',
    smartContractAddress: '0xs',
  });
  go(' A@b.co');
  expect(setUser).toHaveBeenCalledWith({
    email: ' A@b.co',
    subOrganizationId: 'sub-a',
    hasPasskey: true,
    walletAddress: '0xw',
    smartContractAddress: '0xs',
    emailVerified: true,
  });
  expect(setUiState).toHaveBeenCalledWith(UiStates.PASSKEY_LOGIN);
  expect(fetchSpy).not.toHaveBeenCalled();
});

it.each([
  ['without a passkey', { subOrganizationId: 'sub-a', hasPasskey: false }],
  ['without its sub-organization', { hasPasskey: true }],
])('sends a remembered account %s to its code', (_, account) => {
  remember({ email: 'a@b.co', ...account });
  go('a@b.co');
  expect(setUiState).toHaveBeenCalledWith(UiStates.OTP_INPUT);
});

it.each([
  [
    'without passkey sign-in set up (no parent organization)',
    () => delete process.env.REACT_APP_TURNKEY_PARENT_ORG_ID,
  ],
  [
    'in a browser without WebAuthn',
    () => vi.stubGlobal('PublicKeyCredential', undefined),
  ],
])('sends a remembered passkey account to its code %s', (_, setUp) => {
  setUp();
  remember({ email: 'a@b.co', subOrganizationId: 'sub-a', hasPasskey: true });
  go('a@b.co');
  expect(setUiState).toHaveBeenCalledWith(UiStates.OTP_INPUT);
});
