/* eslint-disable import/first -- vi.mock calls must precede the imports they mock */
import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';

const mockMarkPasskeyRecovery = vi.fn();
const mockSetUiState = vi.fn();
const mockSetError = vi.fn();
// The prompt stays open, unless a test says how the sign-in ends.
let mockSignIn: (left: AbortSignal) => Promise<void> = () => new Promise(() => {});
vi.mock('../../../context/AuthContext', () => ({
  useAuthContext: () => ({
    user: { email: 'jun@example.com' },
    completePasskeyLogin: (left: AbortSignal) => mockSignIn(left),
    resetUser: vi.fn(),
    markPasskeyRecovery: mockMarkPasskeyRecovery,
  }),
}));
vi.mock('../../../context/UIManagerContext', () => ({
  useUIManager: () => ({
    setError: mockSetError,
    setUiState: mockSetUiState,
    error: null,
  }),
}));
vi.mock('../../../context/DevCredentialsContext', () => ({
  useDevCredentials: () => ({}),
}));

import { PasskeyLogin } from '../PasskeyLogin';
import { PasskeyLoginFail } from '../PasskeyLoginFail';
import { UiStates } from '../../../enums';
import { message } from '../../../i18n';

beforeEach(() => {
  vi.clearAllMocks();
  mockSignIn = () => new Promise(() => {});
});
afterEach(() => vi.useRealTimers());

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

describe('its prompt never outlives it', () => {
  /** The prompt open; it ends as a browser's does. */
  const opened = async () => {
    vi.useFakeTimers();
    let signal!: AbortSignal;
    mockSignIn = (left) => {
      signal = left;
      return new Promise((_, reject) => {
        left.addEventListener('abort', () =>
          reject(new DOMException('ended', 'AbortError')),
        );
      });
    };
    const view = render(<PasskeyLogin />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
    expect(signal.aborted).toBe(false);
    return { ...view, signal };
  };

  it('after a minute it ends, and the retry screen shows with no error', async () => {
    const { signal } = await opened();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(signal.aborted).toBe(true);
    expect(mockSetUiState.mock.calls).toEqual([[UiStates.PASSKEY_LOGIN_FAIL]]);
    expect(mockSetError).toHaveBeenLastCalledWith(null);
  });

  it('it ends when the person leaves, and leads nowhere', async () => {
    const { signal, unmount } = await opened();
    unmount();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(signal.aborted).toBe(true);
    expect(mockSetUiState).not.toHaveBeenCalled();
    expect(mockSetError).not.toHaveBeenCalled();
  });
});

describe('a failed passkey sign-in, on the retry screen', () => {
  const failWith = async (name: string) => {
    vi.useFakeTimers();
    mockSignIn = async () => {
      throw Object.assign(new Error(name), { name });
    };
    render(<PasskeyLogin />);
    // The prompt opens after a short debounce.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
    expect(mockSetUiState).toHaveBeenCalledWith(UiStates.PASSKEY_LOGIN_FAIL);
  };

  it('another account’s passkey says so, naming this one', async () => {
    await failWith('PasskeyOtherAccountError');
    expect(mockSetError).toHaveBeenLastCalledWith(
      message('signin.error.passkey_other_account', { email: 'jun@example.com' }),
    );
  });

  it('an account not deployed yet says it isn’t ready', async () => {
    await failWith('AccountNotDeployedError');
    expect(mockSetError).toHaveBeenLastCalledWith(message('signin.error.not_ready'));
  });

  it('an account only support can sign in says to contact DIMO support', async () => {
    await failWith('AccountNeedsSupportError');
    expect(mockSetError).toHaveBeenLastCalledWith(message('create.error_support'));
  });

  it('a closed prompt says nothing', async () => {
    await failWith('NotAllowedError');
    expect(mockSetError).toHaveBeenLastCalledWith(null);
  });

  it('anything else says the passkey failed', async () => {
    await failWith('UnknownPasskeyError');
    expect(mockSetError).toHaveBeenLastCalledWith(message('passkey.error'));
  });
});
