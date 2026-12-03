import React from 'react';
import { render, act } from '@testing-library/react';
import { useGoToLoginOrSignUp } from '../useGoToLoginOrSignUp';
import { fetchUserDetails, providerAccountMoved } from '../../services/accountsService';
import type { UserObject } from '../../models/user';
import { UiStates } from '../../enums';

const VERIFIED: UserObject = {
  email: 'a@b.co',
  subOrganizationId: 's',
  hasPasskey: true,
  smartContractAddress: null,
  walletAddress: null,
  emailVerified: true,
};
const UNVERIFIED: UserObject = { ...VERIFIED, hasPasskey: false, emailVerified: false };

const setUser = vi.fn();
const setUiState = vi.fn();
const start = vi.fn();

vi.mock('../../services/accountsService', () => ({
  fetchUserDetails: vi.fn(),
  providerAccountMoved: vi.fn(),
  ACCOUNT_HAS_DID: 'account has a DID: use /api/v2',
}));
vi.mock('../../context/AuthContext', () => ({
  useAuthContext: () => ({ setUser }),
}));
vi.mock('../../context/UIManagerContext', () => ({
  useUIManager: () => ({ setUiState }),
}));
vi.mock('../useSignUp', () => ({ useSignUp: () => ({ start }) }));

const mockFetch = vi.mocked(fetchUserDetails);

// Probe component: this repo's @testing-library/react has no renderHook.
const go = async (email: string, proofToken?: string) => {
  let fn!: ReturnType<typeof useGoToLoginOrSignUp>;
  const Probe = () => {
    fn = useGoToLoginOrSignUp();
    return null;
  };
  render(<Probe />);
  await act(async () => {
    await fn(email, proofToken);
  });
};

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
});

it('sends a verified account to the passkey prompt', async () => {
  mockFetch.mockResolvedValue(VERIFIED);
  await go('a@b.co');
  expect(setUser).toHaveBeenCalled();
  expect(setUiState).toHaveBeenCalledWith(UiStates.PASSKEY_LOGIN);
  expect(start).not.toHaveBeenCalled();
});

it('starts sign-up for an unknown email', async () => {
  mockFetch.mockResolvedValue(null);
  await go('a@b.co');
  expect(start).toHaveBeenCalledWith('a@b.co', undefined);
});

it('resumes sign-up for an account whose email was never verified', async () => {
  mockFetch.mockResolvedValue(UNVERIFIED);
  await go('a@b.co');
  expect(start).toHaveBeenCalledWith('a@b.co', undefined);
  expect(setUiState).not.toHaveBeenCalledWith(UiStates.PASSKEY_LOGIN);
});

it('passes a provider token on to sign-up', async () => {
  mockFetch.mockResolvedValue(null);
  await go('a@b.co', 'tok');
  expect(start).toHaveBeenCalledWith('a@b.co', 'tok');
});

it('finishes an unverified account with an emailed code, even with a provider token', async () => {
  // The server only creates brand-new accounts from a provider token.
  mockFetch.mockResolvedValue(UNVERIFIED);
  await go('a@b.co', 'tok');
  expect(start).toHaveBeenCalledWith('a@b.co', undefined);
});

// v1 hides an account that moved to v2 (it has a DID): its lookup is a 404 and
// its registration answers ACCOUNT_HAS_DID. That account signs in with a v2 code.
it('an email whose account moved to v2 goes to v2 code sign-in', async () => {
  mockFetch.mockResolvedValue(null);
  start.mockRejectedValue(new Error('account has a DID: use /api/v2'));
  await go('a@b.co');
  // No sub-org yet: the code screen takes that as a moved account.
  const update = setUser.mock.calls.at(-1)![0];
  expect(update({ email: 'old@x.co', subOrganizationId: 'old' })).toMatchObject({
    email: 'a@b.co',
    subOrganizationId: '',
  });
  expect(setUiState).toHaveBeenCalledWith(UiStates.OTP_INPUT);
});

// "Continue as …" on the chooser lands here too (EmailInput's handleChooseAccount),
// which is where a moved account showed "Couldn't get your account details".
it('Continue as a remembered moved account reaches v2 code sign-in, not an error', async () => {
  mockFetch.mockResolvedValue(null);
  start.mockRejectedValue(new Error('account has a DID: use /api/v2'));
  await expect(go('a@b.co')).resolves.toBeUndefined();
  expect(setUiState).toHaveBeenCalledWith(UiStates.OTP_INPUT);
});

it('any other sign-up error still throws', async () => {
  mockFetch.mockResolvedValue(null);
  start.mockRejectedValue(new Error('Failed to register account'));
  await expect(go('a@b.co')).rejects.toThrow('Failed to register account');
  expect(setUiState).not.toHaveBeenCalledWith(UiStates.OTP_INPUT);
});

describe('an account v1 can’t find (moved to v2, or deleted)', () => {
  const remember = (entry: Record<string, unknown>) =>
    localStorage.setItem(
      'dimo_accounts',
      JSON.stringify([{ email: 'a@b.co', lastUsedAt: 1, ...entry }]),
    );
  const rememberWithPasskey = () =>
    remember({ subOrganizationId: 'sub-a', hasPasskey: true, walletAddress: '0xw' });
  const MOVED = 'account has a DID: use /api/v2';
  const signedInWithPasskeyAs = (email: string) => {
    expect(setUser).toHaveBeenCalledWith({
      email,
      subOrganizationId: 'sub-a',
      hasPasskey: true,
      walletAddress: '0xw',
      smartContractAddress: null,
      emailVerified: true,
    });
    expect(setUiState).toHaveBeenCalledWith(UiStates.PASSKEY_LOGIN);
    expect(setUiState).not.toHaveBeenCalledWith(UiStates.OTP_INPUT);
  };
  const toV2Code = () => {
    expect(setUiState).toHaveBeenCalledWith(UiStates.OTP_INPUT);
    expect(setUiState).not.toHaveBeenCalledWith(UiStates.PASSKEY_LOGIN);
    const update = setUser.mock.calls.at(-1)![0];
    expect(update({ email: 'old@x.co', subOrganizationId: 'old' })).toMatchObject({
      email: 'a@b.co',
      subOrganizationId: '',
    });
  };

  beforeEach(() => {
    mockFetch.mockResolvedValue(null);
    vi.mocked(providerAccountMoved).mockResolvedValue(false);
  });

  describe('a typed email or “Continue as” (no token)', () => {
    it('a remembered account that was deleted elsewhere reaches sign-up', async () => {
      rememberWithPasskey();
      start.mockResolvedValue(undefined);
      await go('a@b.co');
      expect(start).toHaveBeenCalledWith('a@b.co', undefined);
      expect(setUiState).not.toHaveBeenCalledWith(UiStates.PASSKEY_LOGIN);
      expect(providerAccountMoved).not.toHaveBeenCalled();
    });

    it.each([
      ['a typed email, with capitals', 'A@B.co'],
      ['Continue as', 'a@b.co'],
    ])(
      'a moved account remembered with a passkey goes to its passkey, for %s',
      async (_, email) => {
        rememberWithPasskey();
        start.mockRejectedValue(new Error(MOVED));
        await go(email);
        signedInWithPasskeyAs(email);
      },
    );

    it.each([
      ['not remembered', () => {}],
      [
        'remembered without a passkey',
        () => remember({ subOrganizationId: 'sub-a', hasPasskey: false }),
      ],
      ['remembered without its sub-org', () => remember({ hasPasskey: true })],
    ])('a moved account %s goes to its v2 code', async (_, setup) => {
      setup();
      start.mockRejectedValue(new Error(MOVED));
      await go('a@b.co');
      toV2Code();
    });
  });

  describe('Google/Apple (a token)', () => {
    it('a moved account remembered with a passkey goes to its passkey, with no sign-up', async () => {
      rememberWithPasskey();
      vi.mocked(providerAccountMoved).mockResolvedValue(true);
      await go('a@b.co', 'tok');
      expect(providerAccountMoved).toHaveBeenCalledWith('tok');
      signedInWithPasskeyAs('a@b.co');
      expect(start).not.toHaveBeenCalled();
    });

    it('a moved account not remembered goes to its v2 code: no sign-up, no new passkey', async () => {
      vi.mocked(providerAccountMoved).mockResolvedValue(true);
      await go('a@b.co', 'tok');
      expect(start).not.toHaveBeenCalled();
      expect(setUiState).not.toHaveBeenCalledWith(UiStates.PASSKEY_GENERATOR);
      toV2Code();
    });

    it.each([
      ['a new email', () => {}],
      ['a remembered account deleted elsewhere', rememberWithPasskey],
    ])(
      'an account that didn’t move starts sign-up, token and all: %s',
      async (_, setup) => {
        setup();
        await go('a@b.co', 'tok');
        expect(start).toHaveBeenCalledWith('a@b.co', 'tok');
        expect(setUiState).not.toHaveBeenCalledWith(UiStates.PASSKEY_LOGIN);
      },
    );

    it('when accounts can’t say, a remembered passkey account goes to its passkey', async () => {
      rememberWithPasskey();
      vi.mocked(providerAccountMoved).mockResolvedValue(null);
      await go('a@b.co', 'tok');
      signedInWithPasskeyAs('a@b.co');
      expect(start).not.toHaveBeenCalled();
    });

    it('when accounts can’t say, anything else starts sign-up as before', async () => {
      vi.mocked(providerAccountMoved).mockResolvedValue(null);
      await go('a@b.co', 'tok');
      expect(start).toHaveBeenCalledWith('a@b.co', 'tok');
    });

    it('an account v1 found (unverified) isn’t asked about', async () => {
      mockFetch.mockResolvedValue(UNVERIFIED);
      await go('a@b.co', 'tok');
      expect(providerAccountMoved).not.toHaveBeenCalled();
      expect(start).toHaveBeenCalledWith('a@b.co', undefined);
    });
  });
});
