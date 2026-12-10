import React from 'react';
import { render, act } from '@testing-library/react';

import { useSignUpFlow, type SignUp, type SignUpDraft } from '../useSignUpFlow';
import type { SignedUp } from '../../services/v2/accountSession';
import { UiStates } from '../../enums';

const ATTESTATION = { credentialId: 'cred-1' };
const CREATED: SignedUp = {
  account: {
    did: null,
    email: 'a@b.co',
    emailVerified: true,
    subOrganizationId: 'sub-a',
    walletAddress: '0x0000000000000000000000000000000000000001',
    smartAccount: null,
  },
  key: { privateKey: 'priv', publicKey: 'pub' },
  session: 'session-jwt',
};

const setUiState = vi.fn();
const setUser = vi.fn();
const completeSignUp = vi.fn();
const mockCreatePasskey = vi.fn();
const mockSignUp = vi.fn();
const mockForget = vi.fn();

vi.mock('../../services/walletLoader', () => ({
  loadSignInSteps: async () => ({
    createPasskey: mockCreatePasskey,
    signUpWithProvenCode: mockSignUp,
  }),
}));
vi.mock('../../services/v2/codeSignIn', () => ({
  forgetProvenCode: (codeId: string) => mockForget(codeId),
}));
// The screen showing; a test changes it and re-renders to move the flow on.
let mockUiState: UiStates = UiStates.OTP_INPUT;
vi.mock('../../context/UIManagerContext', () => ({
  useUIManager: () => ({ setUiState, uiState: mockUiState }),
}));

let signUp!: SignUp;
let clearDraft!: () => void;
let currentDraft: SignUpDraft | null = null;
const draft = () => currentDraft;

// Probe component: this repo's @testing-library/react has no renderHook.
const Probe = () => {
  ({
    draft: currentDraft,
    clearDraft,
    signUp,
  } = useSignUpFlow({ setUser, completeSignUp }));
  return null;
};

let rerender!: (ui: React.ReactElement) => void;
/** The flow, re-rendered on the given screen (as the shell's Back would show it). */
const showScreen = (state: UiStates) => {
  mockUiState = state;
  act(() => rerender(<Probe />));
};

const run = async <T,>(fn: () => Promise<T>) => {
  let result!: T;
  await act(async () => {
    result = await fn();
  });
  return result;
};

const deferred = <T,>() => {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((settle) => {
    resolve = settle;
  });
  return { promise, resolve };
};

const named = (name: string) => Object.assign(new Error(name), { name });

beforeEach(() => {
  vi.clearAllMocks();
  mockUiState = UiStates.OTP_INPUT;
  mockCreatePasskey.mockResolvedValue([ATTESTATION, 'ch']);
  mockSignUp.mockResolvedValue(CREATED);
  completeSignUp.mockResolvedValue(undefined);
  ({ rerender } = render(<Probe />));
});

it('begin, after a code proven for an email with no account, goes on to the passkey', () => {
  act(() => signUp.begin('a@b.co', 'code-1'));
  expect(draft()).toEqual({ email: 'a@b.co', codeId: 'code-1' });
  expect(setUiState).toHaveBeenCalledWith(UiStates.PASSKEY_GENERATOR, { setBack: true });
});

it('finish makes the passkey, creates the account with the code’s proof, then signs in with its session', async () => {
  act(() => signUp.begin('a@b.co', 'code-1'));
  await run(() => signUp.finish());

  expect(mockCreatePasskey).toHaveBeenCalledWith('a@b.co');
  expect(mockSignUp).toHaveBeenCalledWith({
    email: 'a@b.co',
    codeId: 'code-1',
    passkey: [ATTESTATION, 'ch'],
  });
  expect(completeSignUp).toHaveBeenCalledWith(CREATED);
  expect(draft()).toBeNull();
});

it('keeps the passkey in the draft when the account couldn’t be made, and reuses it', async () => {
  act(() => signUp.begin('a@b.co', 'code-1'));
  mockSignUp.mockRejectedValueOnce(named('NetworkError'));
  await expect(run(() => signUp.finish())).rejects.toMatchObject({
    name: 'NetworkError',
  });
  await act(async () => {});
  expect(draft()?.passkey).toEqual([ATTESTATION, 'ch']);

  await run(() => signUp.finish());
  expect(mockCreatePasskey).toHaveBeenCalledTimes(1);
  expect(mockSignUp).toHaveBeenCalledTimes(2);
  expect(completeSignUp).toHaveBeenCalledTimes(1);
});

it('once the account exists, a retry signs in again with its session, not a second sign-up', async () => {
  act(() => signUp.begin('a@b.co', 'code-1'));
  completeSignUp.mockRejectedValueOnce(named('AccountNotDeployedError'));
  await expect(run(() => signUp.finish())).rejects.toMatchObject({
    name: 'AccountNotDeployedError',
  });

  await run(() => signUp.finish());
  expect(mockSignUp).toHaveBeenCalledTimes(1);
  expect(mockCreatePasskey).toHaveBeenCalledTimes(1);
  expect(completeSignUp).toHaveBeenNthCalledWith(2, CREATED);
});

it('a code accounts no longer takes goes back to the code screen for a new one, the passkey kept', async () => {
  act(() => signUp.begin('a@b.co', 'code-1'));
  mockSignUp.mockRejectedValueOnce(named('SignUpCodeRejectedError'));
  await run(() => signUp.finish());

  expect(setUser).toHaveBeenCalledWith(expect.objectContaining({ email: 'a@b.co' }));
  expect(setUiState).toHaveBeenLastCalledWith(UiStates.OTP_INPUT, {
    setBack: true,
    removeCurrent: true,
  });
  expect(completeSignUp).not.toHaveBeenCalled();

  // The new code's sign-up uses the passkey already made.
  act(() => signUp.begin('a@b.co', 'code-2'));
  expect(draft()).toEqual({
    email: 'a@b.co',
    codeId: 'code-2',
    passkey: [ATTESTATION, 'ch'],
  });
  await run(() => signUp.finish());
  expect(mockCreatePasskey).toHaveBeenCalledTimes(1);
  expect(mockSignUp).toHaveBeenLastCalledWith(
    expect.objectContaining({ codeId: 'code-2' }),
  );
});

it('another email’s sign-up makes its own passkey', async () => {
  act(() => signUp.begin('a@b.co', 'code-1'));
  mockSignUp.mockRejectedValueOnce(named('NetworkError'));
  await run(() => signUp.finish().catch(() => {}));
  act(() => signUp.begin('c@d.co', 'code-2'));
  expect(draft()).toEqual({ email: 'c@d.co', codeId: 'code-2' });
});

it('a double finish makes one passkey and one account', async () => {
  act(() => signUp.begin('a@b.co', 'code-1'));
  await run(() => Promise.all([signUp.finish(), signUp.finish()]));
  expect(mockCreatePasskey).toHaveBeenCalledTimes(1);
  expect(mockSignUp).toHaveBeenCalledTimes(1);
  expect(completeSignUp).toHaveBeenCalledTimes(1);
});

it('a sign-up answered after a newer one began changes nothing', async () => {
  const late = deferred<SignedUp>();
  mockSignUp.mockReturnValueOnce(late.promise);
  act(() => signUp.begin('a@b.co', 'code-1'));
  const first = signUp.finish();
  await act(async () => {});
  act(() => signUp.begin('c@d.co', 'code-2'));
  await run(async () => {
    late.resolve(CREATED);
    await first;
  });
  expect(completeSignUp).not.toHaveBeenCalled();
  expect(draft()).toEqual({ email: 'c@d.co', codeId: 'code-2' });
});

it('clearDraft drops the sign-up and forgets its proof', async () => {
  act(() => signUp.begin('a@b.co', 'code-1'));
  act(() => clearDraft());
  expect(draft()).toBeNull();
  await act(async () => {});
  expect(mockForget).toHaveBeenCalledWith('code-1');
});

describe('an Apple private relay address', () => {
  const RELAY = 'abc123@privaterelay.appleid.com';

  it('explains the address before the passkey', () => {
    act(() => signUp.begin(RELAY, 'code-1'));
    expect(setUiState).toHaveBeenCalledWith(UiStates.SIGNUP_RELAY_NOTICE, {
      setBack: true,
    });
    expect(setUiState).not.toHaveBeenCalledWith(
      UiStates.PASSKEY_GENERATOR,
      expect.anything(),
    );
  });

  it('is recognised whatever its case', () => {
    act(() => signUp.begin('ABC@PrivateRelay.AppleID.com', 'code-1'));
    expect(setUiState).toHaveBeenCalledWith(UiStates.SIGNUP_RELAY_NOTICE, {
      setBack: true,
    });
  });

  it('confirmRelay goes on to the passkey, leaving the notice out of Back', () => {
    act(() => signUp.begin(RELAY, 'code-1'));
    showScreen(UiStates.SIGNUP_RELAY_NOTICE);
    act(() => signUp.confirmRelay());
    expect(setUiState).toHaveBeenLastCalledWith(UiStates.PASSKEY_GENERATOR, {
      setBack: true,
      removeCurrent: true,
    });
    showScreen(UiStates.PASSKEY_GENERATOR);
    expect(draft()).toEqual({ email: RELAY, codeId: 'code-1' });
  });

  it('Back from the notice drops the sign-up and its proof', async () => {
    act(() => signUp.begin(RELAY, 'code-1'));
    showScreen(UiStates.SIGNUP_RELAY_NOTICE);
    showScreen(UiStates.OTP_INPUT);
    expect(draft()).toBeNull();
    await act(async () => {});
    expect(mockForget).toHaveBeenCalledWith('code-1');
  });
});
