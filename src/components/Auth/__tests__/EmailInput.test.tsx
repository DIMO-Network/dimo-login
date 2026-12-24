/* eslint-disable import/first -- vi.mock calls must precede the imports they mock */
import type { Mock } from 'vitest';
import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';

const mockClientId = '0x2222222222222222222222222222222222222222';
const mockGo = vi.fn();
let mockOAuthUrl: string | null = 'https://accounts.example/oauth';
let mockExchanging = false;
let mockOnExchangeSuccess: ((token: string) => unknown) | undefined;
vi.mock('../../../hooks/useOAuthCodeExchange', () => ({
  useOAuthCodeExchange: (options: { onSuccess: (token: string) => unknown }) => {
    mockOnExchangeSuccess = options.onSuccess;
    return { isExchanging: mockExchanging };
  },
}));
vi.mock('../../../hooks/useConstructOAuthUrl', () => ({
  useConstructOAuthUrl: () => () => mockOAuthUrl,
}));
vi.mock('../../../hooks/useGoToLoginOrSignUp', () => ({
  useGoToLoginOrSignUp: () => mockGo,
}));
// The app's raw parameters; the screen goes by AuthContext's accountRequest.
const mockCreds: { loginHint?: string } = {};
vi.mock('../../../context/DevCredentialsContext', () => ({
  useDevCredentials: () => ({
    clientId: mockClientId,
    devLicenseAlias: 'Acme',
    redirectUri: 'https://acme.example/callback',
    ...mockCreds,
  }),
}));
const mockResume = vi.fn();
// What the app asked for, as AuthContext holds it until someone signs in here.
const mockRequest: { prompt?: string; loginHint?: string } = {};
// "Use my email instead" (the relay notice) asks for the email form once.
const mockEmailForm = { intent: false, clear: vi.fn(), open: vi.fn() };
// AuthContext's end of a passkey sign-in: reads, deploys and signs in the account.
const mockPasskeySignIn = vi.fn();
vi.mock('../../../context/AuthContext', () => ({
  useAuthContext: () => ({
    resumeAccount: mockResume,
    accountRequest: mockRequest,
    emailFormIntent: mockEmailForm.intent,
    clearEmailFormIntent: mockEmailForm.clear,
    openEmailForm: mockEmailForm.open,
    forgetPhone: vi.fn(),
    signInWithPasskeySession: mockPasskeySignIn,
  }),
}));
// Whether accounts lets this visitor sign in with a phone number.
const mockPhoneStatus = vi.fn();
vi.mock('../../../services/v2/phoneStatus', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../services/v2/phoneStatus')>()),
  phoneStatus: () => mockPhoneStatus(),
}));
let mockEmbedded = false;
vi.mock('../../../utils/isEmbed', () => ({ isEmbed: () => mockEmbedded }));
// The passkey's sign-in steps (the wallet chunk); per describe, faked or real.
const mockSteps = {
  startPasskeySession: vi.fn(),
  conditionalMediationAvailable: vi.fn(),
};
const mockLoadSteps = vi.fn();
vi.mock('../../../services/walletLoader', () => ({
  loadSignInSteps: () => mockLoadSteps(),
}));
const mockUi = {
  uiState: 'EMAIL_INPUT',
  componentData: null,
  setComponentData: vi.fn(),
  error: null,
  setError: vi.fn(),
  altTitle: false,
  setLoadingState: vi.fn(),
  setUiState: vi.fn(),
};
vi.mock('../../../context/UIManagerContext', () => ({ useUIManager: () => mockUi }));
vi.mock('../../Shared/ErrorMessage', () => ({
  ErrorMessage: () => null,
}));
vi.mock('../../Shared/Loader', () => ({
  Loader: () => null,
  UIManagerLoaderWrapper: ({ children }: { children: React.ReactNode }) => (
    <>{children}</>
  ),
}));
vi.mock('@sentry/react', () => ({ captureException: vi.fn() }));
const mockSendError = vi.fn();
vi.mock('../../../utils/errorUtils', () => ({
  sendErrorToParent: (...args: unknown[]) => mockSendError(...args),
}));

import { CHOOSER_ARM_MS, EmailInput } from '../EmailInput';
import { captureException } from '@sentry/react';
import {
  AUTOFILL_RESTART_MS,
  AUTOFILL_RETRY_MS,
} from '../../../hooks/usePasskeyAutofill';
import { setForceEmail } from '../../../stores/AuthStateStore';
import { getEmailChoice } from '../../../services/storageService';
import { rememberSignInWith, signInWith } from '../../../services/accountStore';
import { OPEN_ON_PHONE_WAIT_MS } from '../../../hooks/usePhoneLink';
import { UiStates } from '../../../enums';
import { PhoneInput } from '../../../screens';

const onSubmit = vi.fn();

/** An error of the account session module, as it names its own. */
const named = (name: string) => Object.assign(new Error(name), { name });

// An unsigned JWT: only the payload matters to the screen.
const b64url = (value: object) =>
  btoa(JSON.stringify(value)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const jwtWith = (payload: object) => `${b64url({ alg: 'none' })}.${b64url(payload)}.sig`;

const exchangeSucceedsWith = async (token: string) => {
  render(<EmailInput onSubmit={onSubmit} />);
  await act(async () => {
    await mockOnExchangeSuccess!(token);
  });
};

beforeEach(() => {
  // Testing Library's waitFor only drives Jest's fake timers, so these also
  // advance with real time.
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.clearAllMocks();
  localStorage.clear();
  delete mockCreds.loginHint;
  delete mockRequest.prompt;
  delete mockRequest.loginHint;
  mockExchanging = false;
  mockEmailForm.intent = false;
  mockUi.uiState = UiStates.EMAIL_INPUT;
  mockPhoneStatus.mockResolvedValue({ signIn: 'off', offers: false, country: null });
  setForceEmail(false);
  mockGo.mockResolvedValue(undefined);
  mockOAuthUrl = 'https://accounts.example/oauth';
  mockLoadSteps.mockImplementation(async () => mockSteps);
  // Passkey sign-in is set up: DIMO's Turnkey parent organization.
  process.env.REACT_APP_TURNKEY_PARENT_ORG_ID = 'parent-org';
});
afterEach(() => {
  delete process.env.REACT_APP_TURNKEY_PARENT_ORG_ID;
});
afterEach(() => vi.useRealTimers());

it("doesn't leave for Google when the return couldn't be checked", () => {
  // Storage blocked: no flow reference, so the return would look forged.
  mockOAuthUrl = null;
  render(<EmailInput onSubmit={onSubmit} />);
  fireEvent.click(screen.getByRole('button', { name: /Google/ }));

  expect(mockUi.setError).toHaveBeenCalledWith(
    expect.objectContaining({ key: 'signin.error.storage' }),
  );
});

it('signs in with the email as typed on a Japanese keyboard', async () => {
  render(<EmailInput onSubmit={onSubmit} />);
  expect(screen.getByRole('heading', { name: 'Sign in with DIMO' })).toBeInTheDocument();
  expect(screen.getByText('to continue to Acme')).toBeInTheDocument();
  expect(screen.getByText('acme.example')).toBeInTheDocument();

  // Full-width letters and ＠ from an IME.
  fireEvent.change(screen.getByLabelText('Email'), {
    target: { value: ' ｊｕｎ＠ｅｘａｍｐｌｅ．ｃｏｍ ' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }));

  await waitFor(() => expect(mockGo).toHaveBeenCalledWith('jun@example.com'));
});

it('explains an invalid email next to the field', () => {
  render(<EmailInput onSubmit={onSubmit} />);
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'jun@' } });
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }));

  expect(screen.getByLabelText('Email')).toHaveAccessibleDescription(
    'Please enter a valid email',
  );
  expect(mockGo).not.toHaveBeenCalled();
});

it('never asks to share the email at sign-in, even when the app requires it', () => {
  // The email is asked for after sign-in, with the rest of the request.
  setForceEmail(true);
  render(<EmailInput onSubmit={onSubmit} />);

  expect(screen.queryByRole('switch')).toBeNull();
  for (const name of ['Continue', 'Continue with Google', 'Continue with Apple']) {
    expect(screen.getByRole('button', { name })).not.toHaveAttribute('aria-disabled');
  }
});

const seed = (...emails: string[]) =>
  localStorage.setItem(
    'dimo_accounts',
    JSON.stringify(
      emails.map((email, i) => ({
        email,
        subOrganizationId: `sub-${i}`,
        lastUsedAt: 9 - i,
      })),
    ),
  );

/** The chooser, once it takes clicks (it ignores them for CHOOSER_ARM_MS). */
const renderChooser = () => {
  render(<EmailInput onSubmit={onSubmit} />);
  act(() => {
    vi.advanceTimersByTime(CHOOSER_ARM_MS);
  });
};

it('offers every account used on this device', () => {
  seed('alice@x.co', 'bob@x.co');
  render(<EmailInput onSubmit={onSubmit} />);
  expect(screen.getByRole('heading', { name: 'Choose an account' })).toBeInTheDocument();
  expect(
    screen.getByRole('button', { name: 'Continue as alice@x.co' }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole('button', { name: 'Continue as bob@x.co' }),
  ).toBeInTheDocument();
  expect(screen.queryByLabelText('Email')).toBeNull();
  expect(screen.queryByRole('button', { name: 'Continue with Google' })).toBeNull();
});

it('offers the account known only from the legacy record, keeping its email answer', async () => {
  localStorage.setItem(`logged_email_${mockClientId}`, 'jun@example.com');
  localStorage.setItem(`email_granted_${mockClientId}_jun@example.com`, 'true');
  mockResume.mockResolvedValue(false);
  renderChooser();

  fireEvent.click(screen.getByRole('button', { name: 'Continue as jun@example.com' }));
  await waitFor(() => expect(mockGo).toHaveBeenCalledWith('jun@example.com'));
  // Signing in doesn't touch the answer given before.
  expect(getEmailChoice(mockClientId, 'jun@example.com')).toBe(true);
});

it('signs a chosen account in silently when its session is live', async () => {
  seed('alice@x.co');
  mockResume.mockResolvedValue(true);
  renderChooser();
  fireEvent.click(screen.getByRole('button', { name: 'Continue as alice@x.co' }));
  await waitFor(() =>
    expect(mockResume).toHaveBeenCalledWith(
      expect.objectContaining({ email: 'alice@x.co' }),
    ),
  );
  expect(mockGo).not.toHaveBeenCalled();
});

it('remembers the chosen account’s email for the screens after, even when it resumes', async () => {
  // A resumed account whose key expires later lands on the code screen, which
  // must not name an email typed before.
  seed('alice@x.co');
  mockResume.mockResolvedValue(true);
  renderChooser();
  fireEvent.click(screen.getByRole('button', { name: 'Continue as alice@x.co' }));
  await waitFor(() => expect(mockResume).toHaveBeenCalled());
  expect(onSubmit).toHaveBeenCalledWith('alice@x.co');
});

it('goes to the passkey or sign-up step when it can’t resume', async () => {
  seed('alice@x.co');
  mockResume.mockResolvedValue(false);
  renderChooser();
  fireEvent.click(screen.getByRole('button', { name: 'Continue as alice@x.co' }));
  await waitFor(() => expect(mockGo).toHaveBeenCalledWith('alice@x.co'));
  expect(onSubmit).toHaveBeenCalledWith('alice@x.co');
});

it('doesn’t sign anyone in until an account is clicked', () => {
  seed('alice@x.co');
  render(<EmailInput onSubmit={onSubmit} />);
  expect(mockResume).not.toHaveBeenCalled();
  expect(mockGo).not.toHaveBeenCalled();
});

it('shows an error when resuming throws', async () => {
  seed('alice@x.co');
  mockResume.mockRejectedValue(new Error('boom'));
  renderChooser();
  fireEvent.click(screen.getByRole('button', { name: 'Continue as alice@x.co' }));
  await waitFor(() =>
    expect(mockUi.setError).toHaveBeenCalledWith(
      expect.objectContaining({ key: 'signin.error.details' }),
    ),
  );
  expect(mockGo).not.toHaveBeenCalled();
});

it('“Use another account” shows the email field and forgets nothing', () => {
  seed('alice@x.co');
  render(<EmailInput onSubmit={onSubmit} />);
  fireEvent.click(screen.getByRole('button', { name: 'Use another account' }));
  expect(screen.getByLabelText('Email')).toBeInTheDocument();
  expect(
    screen.getByRole('button', { name: 'Continue with Google' }),
  ).toBeInTheDocument();
  expect(JSON.parse(localStorage.getItem('dimo_accounts')!)).toHaveLength(1);
  fireEvent.click(screen.getByRole('button', { name: 'Back to accounts' }));
  expect(
    screen.getByRole('button', { name: 'Continue as alice@x.co' }),
  ).toBeInTheDocument();
});

it('opens on the email form, once, when asked to (Use my email instead)', () => {
  seed('alice@x.co');
  mockEmailForm.intent = true;
  render(<EmailInput onSubmit={onSubmit} />);
  expect(screen.getByLabelText('Email')).toHaveValue('');
  expect(screen.queryByRole('button', { name: 'Continue as alice@x.co' })).toBeNull();
  expect(screen.getByRole('button', { name: 'Back to accounts' })).toBeInTheDocument();
  expect(mockEmailForm.clear).toHaveBeenCalled();
});

it('opens on the chooser when nothing asked for the form', () => {
  seed('alice@x.co');
  render(<EmailInput onSubmit={onSubmit} />);
  expect(
    screen.getByRole('button', { name: 'Continue as alice@x.co' }),
  ).toBeInTheDocument();
  expect(mockEmailForm.clear).not.toHaveBeenCalled();
});

it('removes an account from this device', () => {
  seed('alice@x.co');
  renderChooser();
  fireEvent.click(
    screen.getByRole('button', { name: 'Remove alice@x.co from this device' }),
  );
  expect(screen.getByLabelText('Email')).toBeInTheDocument();
  expect(localStorage.getItem('dimo_accounts')).toBe('[]');
});

it('names the remove button with hidden text, keeping the email out of click breadcrumbs', () => {
  // Sentry's click breadcrumbs record aria-label, not the text inside.
  seed('alice@x.co');
  render(<EmailInput onSubmit={onSubmit} />);
  const remove = screen.getByRole('button', {
    name: 'Remove alice@x.co from this device',
  });
  expect(remove).not.toHaveAttribute('aria-label');
});

it('ignores clicks on the accounts for a moment after the chooser appears', async () => {
  // A popup opened under a rapid click must not take that click as a choice.
  seed('alice@x.co', 'bob@x.co');
  mockResume.mockResolvedValue(true);
  render(<EmailInput onSubmit={onSubmit} />);
  fireEvent.click(screen.getByRole('button', { name: 'Continue as alice@x.co' }));
  fireEvent.click(
    screen.getByRole('button', { name: 'Remove bob@x.co from this device' }),
  );
  expect(mockResume).not.toHaveBeenCalled();
  expect(onSubmit).not.toHaveBeenCalled();
  expect(
    screen.getByRole('button', { name: 'Continue as bob@x.co' }),
  ).toBeInTheDocument();

  act(() => {
    vi.advanceTimersByTime(CHOOSER_ARM_MS);
  });
  fireEvent.click(screen.getByRole('button', { name: 'Continue as alice@x.co' }));
  await waitFor(() =>
    expect(mockResume).toHaveBeenCalledWith(
      expect.objectContaining({ email: 'alice@x.co' }),
    ),
  );
});

it('falls back to the email field when the stored accounts are unreadable', () => {
  localStorage.setItem('dimo_accounts', '{not json');
  render(<EmailInput onSubmit={onSubmit} />);
  expect(screen.getByLabelText('Email')).toBeInTheDocument();
});

it.each([
  ['a new account', () => {}],
  [
    'a returning account',
    () => localStorage.setItem(`logged_email_${mockClientId}`, 'jun@example.com'),
  ],
])('Cancel goes back to the app signed out, for %s', (_, setup) => {
  setup();
  render(<EmailInput onSubmit={onSubmit} />);
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

  expect(mockSendError).toHaveBeenCalledWith(
    'User cancelled sign-in',
    'https://acme.example/callback',
    undefined,
    mockUi.setUiState,
  );
  expect(mockGo).not.toHaveBeenCalled();
});

it('goes on with the email Google gave, as a typed one: its code proves it, the token goes nowhere', async () => {
  const token = jwtWith({ email: 'a@b.co', email_verified: true });
  await exchangeSucceedsWith(token);
  expect(mockGo).toHaveBeenCalledWith('a@b.co');
  expect(JSON.stringify(mockGo.mock.calls)).not.toContain(token);
});

it.each([
  ['says it is not', { email: 'a@b.co', email_verified: false }],
  ['doesn’t say it is', { email: 'a@b.co' }],
])('refuses a provider token whose email %s verified', async (_, payload) => {
  await exchangeSucceedsWith(jwtWith(payload));
  expect(mockGo).not.toHaveBeenCalled();
  expect(mockUi.setError).toHaveBeenCalledWith(
    expect.objectContaining({ key: 'signin.error.email_unverified' }),
  );
});

it('asks for another way to sign in when the provider shared no email', async () => {
  await exchangeSucceedsWith(jwtWith({ email_verified: true }));
  expect(mockGo).not.toHaveBeenCalled();
  expect(mockUi.setError).toHaveBeenCalledWith(
    expect.objectContaining({ key: 'signin.error.no_email' }),
  );
});

it('pre-fills an email the app hinted at', () => {
  mockRequest.loginHint = 'new@x.co';
  render(<EmailInput onSubmit={onSubmit} />);
  expect(screen.getByLabelText('Email')).toHaveValue('new@x.co');
  expect(mockGo).not.toHaveBeenCalled();
});

it('offers a way back to the accounts from a hinted email nobody remembers', () => {
  seed('alice@x.co');
  mockRequest.loginHint = 'new@x.co';
  render(<EmailInput onSubmit={onSubmit} />);
  expect(screen.getByLabelText('Email')).toHaveValue('new@x.co');
  fireEvent.click(screen.getByRole('button', { name: 'Back to accounts' }));
  expect(
    screen.getByRole('button', { name: 'Continue as alice@x.co' }),
  ).toBeInTheDocument();
});

it('narrows the chooser to a hinted account it remembers', () => {
  seed('alice@x.co', 'bob@x.co');
  mockRequest.loginHint = 'bob@x.co';
  render(<EmailInput onSubmit={onSubmit} />);
  expect(
    screen.getByRole('button', { name: 'Continue as bob@x.co' }),
  ).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Continue as alice@x.co' })).toBeNull();
  expect(screen.getByRole('button', { name: 'Use another account' })).toBeInTheDocument();
});

it('never signs in by itself on a hint', () => {
  seed('bob@x.co');
  mockRequest.loginHint = 'bob@x.co';
  render(<EmailInput onSubmit={onSubmit} />);
  expect(
    screen.getByRole('button', { name: 'Continue as bob@x.co' }),
  ).toBeInTheDocument();
  expect(mockResume).not.toHaveBeenCalled();
  expect(mockGo).not.toHaveBeenCalled();
});

it('shows an empty email field for "Use another account" when the hint matched', () => {
  seed('alice@x.co', 'bob@x.co');
  mockRequest.loginHint = 'bob@x.co';
  render(<EmailInput onSubmit={onSubmit} />);
  fireEvent.click(screen.getByRole('button', { name: 'Use another account' }));
  expect(screen.getByLabelText('Email')).toHaveValue('');
});

it('with a prompt, finishes a provider return instead of showing the sign-in screen again', async () => {
  seed('alice@x.co');
  mockRequest.prompt = 'login';
  mockExchanging = true;
  const { rerender } = render(<EmailInput onSubmit={onSubmit} />);
  expect(screen.queryByRole('button', { name: 'Continue as alice@x.co' })).toBeNull();
  expect(screen.queryByLabelText('Email')).toBeNull();

  await act(async () => {
    await mockOnExchangeSuccess!(
      jwtWith({ email: 'jun@example.com', email_verified: true }),
    );
  });
  expect(mockGo).toHaveBeenCalledWith('jun@example.com');

  mockExchanging = false;
  rerender(<EmailInput onSubmit={onSubmit} />);
  expect(mockResume).not.toHaveBeenCalled();
});

it('offers every account, and an empty field, once the app’s request is spent', () => {
  // Someone signed in on this page, then chose "Use another account": the
  // app's hint was about the first sign-in.
  seed('alice@x.co', 'bob@x.co');
  mockCreds.loginHint = 'bob@x.co';
  render(<EmailInput onSubmit={onSubmit} />);
  expect(
    screen.getByRole('button', { name: 'Continue as alice@x.co' }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole('button', { name: 'Continue as bob@x.co' }),
  ).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Use another account' }));
  expect(screen.getByLabelText('Email')).toHaveValue('');
});

describe('signing in with a phone number', () => {
  const ON = { signIn: 'on', offers: false, country: 'US' };
  const phoneLink = () => screen.queryByRole('button', { name: 'Use phone number' });
  const show = async () => {
    const view = render(<EmailInput onSubmit={onSubmit} />);
    await act(async () => {});
    return view;
  };

  it('shows the link on the email form where it is offered, and nowhere else', async () => {
    const off = await show();
    expect(phoneLink()).toBeNull();
    off.unmount();

    mockPhoneStatus.mockResolvedValue(ON);
    await show();
    expect(phoneLink()).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toBeInTheDocument();
    expect(mockUi.setUiState).not.toHaveBeenCalled();
  });

  it('isn’t on the chooser', async () => {
    mockPhoneStatus.mockResolvedValue(ON);
    seed('alice@x.co');
    await show();
    expect(phoneLink()).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Use another account' }));
    expect(phoneLink()).toBeInTheDocument();
  });

  it('swaps the email field for the number, and nothing else; the other way back too', async () => {
    mockPhoneStatus.mockResolvedValue(ON);
    const { rerender } = await show();
    const others = () =>
      screen
        .getAllByRole('button')
        .map((button) => button.textContent)
        .slice(-3);
    const before = others();
    expect(before).toEqual(['Continue with Google', 'Continue with Apple', 'Cancel']);

    fireEvent.click(phoneLink()!);
    expect(mockUi.setUiState.mock.calls).toEqual([[UiStates.PHONE_INPUT]]);
    expect(signInWith()).toBe('phone');

    mockUi.uiState = UiStates.PHONE_INPUT;
    rerender(<EmailInput onSubmit={onSubmit} />);
    const number = await screen.findByLabelText('Phone number');
    // The person goes on where they clicked.
    expect(number).toHaveFocus();
    expect(screen.queryByLabelText('Email')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Continue' })).toBeNull();
    expect(others()).toEqual(before);

    fireEvent.click(screen.getByRole('button', { name: 'Use email' }));
    expect(mockEmailForm.open).toHaveBeenCalledTimes(1);
    expect(signInWith()).toBe('email');
    mockUi.uiState = UiStates.EMAIL_INPUT;
    rerender(<EmailInput onSubmit={onSubmit} />);
    expect(screen.getByLabelText('Email')).toHaveFocus();
  });

  it('with accounts to choose from, “Use email” leads to the email form, not the chooser', async () => {
    seed('alice@x.co');
    mockUi.uiState = UiStates.PHONE_INPUT;
    const { rerender } = await show();
    expect(await screen.findByLabelText('Phone number')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Use email' }));
    mockUi.uiState = UiStates.EMAIL_INPUT;
    rerender(<EmailInput onSubmit={onSubmit} />);
    expect(screen.getByLabelText('Email')).toBeInTheDocument();
  });

  it('“Back to accounts” leads from the number to the chooser', async () => {
    seed('alice@x.co');
    mockUi.uiState = UiStates.PHONE_INPUT;
    const { rerender } = await show();
    fireEvent.click(await screen.findByRole('button', { name: 'Back to accounts' }));
    expect(mockUi.setUiState.mock.calls).toEqual([[UiStates.EMAIL_INPUT]]);
    mockUi.uiState = UiStates.EMAIL_INPUT;
    rerender(<EmailInput onSubmit={onSubmit} />);
    expect(
      screen.getByRole('heading', { name: 'Choose an account' }),
    ).toBeInTheDocument();
  });

  describe('opening on it', () => {
    let preload: Mock;
    beforeEach(() => {
      preload = vi.spyOn(PhoneInput, 'preload').mockResolvedValue({} as never) as Mock;
      mockPhoneStatus.mockResolvedValue(ON);
      rememberSignInWith('phone');
    });
    const openedOnPhone = () =>
      mockUi.setUiState.mock.calls.some(([state]) => state === UiStates.PHONE_INPUT);

    it('opens on the phone when that was the last choice', async () => {
      render(<EmailInput onSubmit={onSubmit} />);
      // Nothing to type in and lose while accounts answers.
      expect(screen.queryByRole('textbox')).toBeNull();
      await waitFor(() => expect(openedOnPhone()).toBe(true));
    });

    it('opens on the email with a hint, with remembered accounts to choose from, and while Google or Apple returns', async () => {
      const opensOnEmail = async () => {
        const { unmount } = await show();
        expect(openedOnPhone()).toBe(false);
        unmount();
      };
      mockRequest.loginHint = 'jun@example.com';
      await opensOnEmail();
      delete mockRequest.loginHint;

      seed('alice@x.co');
      await opensOnEmail();
      localStorage.removeItem('dimo_accounts');

      mockExchanging = true;
      await opensOnEmail();
      mockExchanging = false;

      // “Use my email instead”.
      mockEmailForm.intent = true;
      await opensOnEmail();
      mockEmailForm.intent = false;

      // A number on no account: its email comes next.
      mockUi.uiState = UiStates.PHONE_EMAIL;
      await opensOnEmail();
      mockUi.uiState = UiStates.EMAIL_INPUT;

      // The same page with none of these.
      await show();
      expect(openedOnPhone()).toBe(true);
    });

    it('opens on the email when Google’s return failed: its error shows there', async () => {
      mockExchanging = true;
      const { rerender } = await show();
      mockExchanging = false;
      rerender(<EmailInput onSubmit={onSubmit} />);
      await act(async () => {});
      expect(screen.getByLabelText('Email')).toBeInTheDocument();
      expect(openedOnPhone()).toBe(false);
    });

    it.each([
      ['the last choice was the email', () => rememberSignInWith('email')],
      [
        'it isn’t offered any more',
        () => mockPhoneStatus.mockResolvedValue({ ...ON, signIn: 'off' }),
      ],
      ['its form can’t load', () => preload.mockRejectedValue(new Error('chunk'))],
    ])('opens on the email when %s', async (_, given) => {
      given();
      await show();
      expect(screen.getByLabelText('Email')).toBeInTheDocument();
      expect(openedOnPhone()).toBe(false);
    });

    it('waits for accounts only so long, and never swaps the field under someone typing', async () => {
      let answer = (_status: unknown) => {};
      mockPhoneStatus.mockReturnValue(
        new Promise((resolve) => {
          answer = resolve;
        }),
      );
      await show();
      expect(screen.queryByLabelText('Email')).toBeNull();
      act(() => {
        vi.advanceTimersByTime(OPEN_ON_PHONE_WAIT_MS);
      });
      expect(screen.getByLabelText('Email')).toBeInTheDocument();
      await act(async () => answer(ON));
      expect(phoneLink()).toBeInTheDocument();
      expect(openedOnPhone()).toBe(false);
    });
  });
});

describe('Sign in with a passkey', () => {
  const SESSION = Promise.resolve({
    key: { privateKey: 'k', publicKey: 'p' },
    session: 'jwt',
  });
  const passkeyButton = () =>
    screen.queryByRole('button', { name: 'Sign in with a passkey' });
  /** The email form, once the sign-in steps the button needs have loaded. */
  const renderReady = async () => {
    const view = render(<EmailInput onSubmit={onSubmit} />);
    await waitFor(() => expect(mockLoadSteps).toHaveBeenCalled());
    await act(async () => {});
    return view;
  };

  beforeEach(() => {
    Object.defineProperty(window, 'PublicKeyCredential', {
      configurable: true,
      value: function PublicKeyCredential() {},
    });
    mockSteps.startPasskeySession.mockReturnValue({
      picked: Promise.resolve(),
      session: SESSION,
    });
    mockSteps.conditionalMediationAvailable.mockResolvedValue(false);
    mockPasskeySignIn.mockResolvedValue({ email: 'jun@example.com' });
  });
  afterEach(() => {
    Reflect.deleteProperty(window, 'PublicKeyCredential');
    mockEmbedded = false;
  });

  it('is hidden in a browser without WebAuthn', () => {
    Reflect.deleteProperty(window, 'PublicKeyCredential');
    render(<EmailInput onSubmit={onSubmit} />);
    expect(passkeyButton()).toBeNull();
  });

  it('is hidden embedded', () => {
    mockEmbedded = true;
    render(<EmailInput onSubmit={onSubmit} />);
    expect(passkeyButton()).toBeNull();
    expect(mockLoadSteps).not.toHaveBeenCalled();
  });

  it('is hidden without passkey sign-in set up (no parent organization)', () => {
    delete process.env.REACT_APP_TURNKEY_PARENT_ORG_ID;
    render(<EmailInput onSubmit={onSubmit} />);
    expect(passkeyButton()).toBeNull();
    expect(mockLoadSteps).not.toHaveBeenCalled();
  });

  it('shows on the email form, after Apple, and loads its sign-in steps', async () => {
    render(<EmailInput onSubmit={onSubmit} />);
    const buttons = screen.getAllByRole('button').map((b) => b.textContent);
    expect(buttons.indexOf('Sign in with a passkey')).toBe(
      buttons.indexOf('Continue with Apple') + 1,
    );
    await waitFor(() => expect(mockLoadSteps).toHaveBeenCalled());
  });

  it('is not on the chooser', () => {
    seed('alice@x.co');
    render(<EmailInput onSubmit={onSubmit} />);
    expect(passkeyButton()).toBeNull();
    expect(mockLoadSteps).not.toHaveBeenCalled();
  });

  it('signs in as the passkey’s account (one prompt, no lookup, no email)', async () => {
    await renderReady();
    fireEvent.click(passkeyButton()!);

    await waitFor(() =>
      expect(mockPasskeySignIn).toHaveBeenCalledWith(
        SESSION,
        {},
        expect.any(AbortSignal),
      ),
    );
    expect(mockSteps.startPasskeySession).toHaveBeenCalledTimes(1);
    expect(onSubmit).toHaveBeenCalledWith('jun@example.com');
    expect(mockGo).not.toHaveBeenCalled();
    expect(mockUi.setError).not.toHaveBeenCalledWith(expect.anything());
  });

  it('opens the prompt inside the click once its steps are loaded', async () => {
    await renderReady();
    fireEvent.click(passkeyButton()!);
    // Nothing awaited first: Safari opens the prompt only while the click is handled.
    expect(mockSteps.startPasskeySession).toHaveBeenCalledTimes(1);
  });

  it('says so when no account has the passkey, and leaves the form', async () => {
    mockPasskeySignIn.mockRejectedValue(named('UnknownPasskeyError'));
    await renderReady();
    fireEvent.click(passkeyButton()!);
    await waitFor(() =>
      expect(mockUi.setError).toHaveBeenCalledWith(
        expect.objectContaining({ key: 'signin.error.passkey_unknown' }),
      ),
    );
    expect(captureException).not.toHaveBeenCalled();
    expect(mockUi.setUiState).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Email')).toBeInTheDocument();
  });

  it.each(['NotAllowedError', 'AbortError'])(
    'says nothing when the prompt ends with %s, and leaves the form usable',
    async (name) => {
      const closed = Promise.reject(new DOMException('closed', name));
      closed.catch(() => {});
      mockSteps.startPasskeySession.mockReturnValue({ picked: closed, session: closed });
      await renderReady();
      fireEvent.click(passkeyButton()!);
      await act(async () => {});
      expect(mockUi.setError).not.toHaveBeenCalledWith(
        expect.objectContaining({ key: expect.any(String) }),
      );
      expect(mockPasskeySignIn).not.toHaveBeenCalled();
      expect(passkeyButton()).toBeInTheDocument();
      fireEvent.change(screen.getByLabelText('Email'), {
        target: { value: 'jun@example.com' },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
      await waitFor(() => expect(mockGo).toHaveBeenCalledWith('jun@example.com'));
    },
  );

  it('says the passkey couldn’t be used when a prompt that waited for its steps is refused', async () => {
    // The steps didn't load in advance: the prompt opens after a wait, which Safari may refuse.
    mockLoadSteps.mockRejectedValueOnce(new Error('offline'));
    const refused = Promise.reject(new DOMException('refused', 'NotAllowedError'));
    refused.catch(() => {});
    mockSteps.startPasskeySession.mockReturnValue({ picked: refused, session: refused });
    await renderReady();
    fireEvent.click(passkeyButton()!);
    await waitFor(() =>
      expect(mockUi.setError).toHaveBeenCalledWith(
        expect.objectContaining({ key: 'signin.error.passkey' }),
      ),
    );
  });

  it('a prompt that waited for its steps says nothing when the person goes back to the accounts', async () => {
    seed('alice@x.co');
    let ready = (_steps: typeof mockSteps) => {};
    mockLoadSteps.mockReturnValue(
      new Promise((resolve) => {
        ready = resolve;
      }),
    );
    mockSteps.startPasskeySession.mockImplementation(
      ({ signal }: { signal: AbortSignal }) => {
        const picked = new Promise<void>((_, reject) => {
          signal.addEventListener('abort', () =>
            reject(new DOMException('ended', 'AbortError')),
          );
        });
        return { picked, session: picked };
      },
    );
    render(<EmailInput onSubmit={onSubmit} />);
    fireEvent.click(screen.getByRole('button', { name: 'Use another account' }));
    fireEvent.click(passkeyButton()!);
    await act(async () => ready(mockSteps));
    expect(mockSteps.startPasskeySession).toHaveBeenCalledTimes(1);

    mockUi.setError.mockClear();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Back to accounts' }));
    });
    expect(mockUi.setError.mock.calls.filter(([error]) => error)).toEqual([]);
    expect(captureException).not.toHaveBeenCalled();
    expect(mockPasskeySignIn).not.toHaveBeenCalled();
  });

  it('says the passkey couldn’t be used when anything else fails, and reports it', async () => {
    const failure = new Error('Turnkey STAMP_LOGIN failed: HTTP 503');
    mockPasskeySignIn.mockRejectedValue(failure);
    await renderReady();
    fireEvent.click(passkeyButton()!);
    await waitFor(() =>
      expect(mockUi.setError).toHaveBeenCalledWith(
        expect.objectContaining({ key: 'signin.error.passkey' }),
      ),
    );
    expect(captureException).toHaveBeenCalledWith(failure);
    // And the next click starts a new attempt.
    mockPasskeySignIn.mockResolvedValue({ email: 'jun@example.com' });
    await act(async () => {});
    fireEvent.click(passkeyButton()!);
    await waitFor(() => expect(mockPasskeySignIn).toHaveBeenCalledTimes(2));
  });

  it('says the account isn’t ready when it couldn’t be deployed', async () => {
    mockPasskeySignIn.mockRejectedValue(named('AccountNotDeployedError'));
    await renderReady();
    fireEvent.click(passkeyButton()!);
    await waitFor(() =>
      expect(mockUi.setError).toHaveBeenCalledWith(
        expect.objectContaining({ key: 'signin.error.not_ready' }),
      ),
    );
  });

  it('starts one attempt on a double click', async () => {
    mockSteps.startPasskeySession.mockReturnValue({
      picked: new Promise(() => {}),
      session: new Promise(() => {}),
    });
    await renderReady();
    fireEvent.click(passkeyButton()!);
    fireEvent.click(passkeyButton()!);
    expect(mockSteps.startPasskeySession).toHaveBeenCalledTimes(1);
  });
});

describe('passkey autofill on the email field', () => {
  type Request = {
    options: CredentialRequestOptions;
    resolve: (credential: unknown) => void;
    reject: (error: unknown) => void;
  };
  let conditional: Request[];
  let modal: Mock;
  let available: Mock;
  let turnkey: Mock;

  const credential = (id: string) => ({
    type: 'public-key',
    id,
    rawId: new ArrayBuffer(1),
    response: {
      clientDataJSON: new Uint8Array([1]).buffer,
      authenticatorData: new Uint8Array([2]).buffer,
      signature: new Uint8Array([3]).buffer,
      userHandle: null,
    },
    getClientExtensionResults: () => ({}),
  });
  // The request's challenge: the SHA-256 of its STAMP_LOGIN, new key and time included.
  const challengeOf = (request: Request) =>
    new TextDecoder().decode(request.options.publicKey!.challenge as Uint8Array);
  const field = () => screen.getByLabelText('Email');
  /** The email form, once its field's passkey request is waiting. */
  const renderWaiting = async () => {
    const view = render(<EmailInput onSubmit={onSubmit} />);
    await waitFor(() => expect(conditional).toHaveLength(1));
    return view;
  };

  beforeEach(async () => {
    available = vi.fn().mockResolvedValue(true);
    Object.defineProperty(window, 'PublicKeyCredential', {
      configurable: true,
      value: Object.assign(function PublicKeyCredential() {}, {
        isConditionalMediationAvailable: available,
      }),
    });
    conditional = [];
    modal = vi.fn().mockReturnValue(new Promise(() => {}));
    Object.defineProperty(navigator, 'credentials', {
      configurable: true,
      value: {
        get: (options: CredentialRequestOptions) => {
          if (options.mediation !== 'conditional') return modal(options);
          return new Promise((resolve, reject) => {
            conditional.push({ options, resolve, reject });
            options.signal?.addEventListener('abort', () =>
              reject(new DOMException('aborted', 'AbortError')),
            );
          });
        },
      },
    });
    // Turnkey answers STAMP_LOGIN with a session.
    turnkey = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            activity: { result: { stampLoginResult: { session: 'jwt' } } },
          }),
          { status: 200 },
        ),
    );
    vi.stubGlobal('fetch', turnkey);
    // The real passkey sign-in, over the browser and Turnkey faked above.
    const real = await vi.importActual<
      typeof import('../../../services/v2/accountSession')
    >('../../../services/v2/accountSession');
    mockSteps.startPasskeySession.mockImplementation(real.startPasskeySession);
    mockSteps.conditionalMediationAvailable.mockImplementation(
      real.conditionalMediationAvailable,
    );
    mockPasskeySignIn.mockImplementation(async (session: Promise<unknown>) => {
      await session;
      return { email: 'jun@example.com' };
    });
  });
  afterEach(() => {
    Reflect.deleteProperty(window, 'PublicKeyCredential');
    Reflect.deleteProperty(navigator, 'credentials');
    vi.unstubAllGlobals();
    mockEmbedded = false;
  });

  it('waits for a passkey from the field’s list, and marks the field for it', async () => {
    await renderWaiting();
    const [request] = conditional;
    expect(request.options.mediation).toBe('conditional');
    expect(request.options.publicKey).toMatchObject({
      allowCredentials: [],
      userVerification: 'preferred',
    });
    expect(request.options.publicKey).not.toHaveProperty('timeout');
    expect(field()).toHaveAttribute('autocomplete', 'email webauthn');
    // Nothing is sent until a passkey is picked.
    expect(turnkey).not.toHaveBeenCalled();
  });

  it.each([
    ['says it can’t', () => available.mockResolvedValue(false)],
    [
      'has no such check',
      () =>
        Object.defineProperty(window, 'PublicKeyCredential', {
          configurable: true,
          value: function PublicKeyCredential() {},
        }),
    ],
  ])(
    'makes no request when the browser %s, and the field is a plain one',
    async (_, setup) => {
      setup();
      render(<EmailInput onSubmit={onSubmit} />);
      await act(() => vi.advanceTimersByTimeAsync(1_000));
      expect(conditional).toHaveLength(0);
      expect(field()).toHaveAttribute('autocomplete', 'email');
      expect(mockUi.setError).not.toHaveBeenCalledWith(expect.anything());
    },
  );

  it('makes no request without passkey sign-in set up (no parent organization)', async () => {
    delete process.env.REACT_APP_TURNKEY_PARENT_ORG_ID;
    render(<EmailInput onSubmit={onSubmit} />);
    await act(() => vi.advanceTimersByTimeAsync(1_000));
    expect(conditional).toHaveLength(0);
    expect(available).not.toHaveBeenCalled();
    expect(field()).toHaveAttribute('autocomplete', 'email');
  });

  it('makes no request embedded', async () => {
    mockEmbedded = true;
    render(<EmailInput onSubmit={onSubmit} />);
    await act(() => vi.advanceTimersByTimeAsync(1_000));
    expect(conditional).toHaveLength(0);
    expect(available).not.toHaveBeenCalled();
    expect(field()).toHaveAttribute('autocomplete', 'email');
  });

  it('makes none on the chooser', async () => {
    seed('alice@x.co');
    render(<EmailInput onSubmit={onSubmit} />);
    await act(() => vi.advanceTimersByTimeAsync(1_000));
    expect(conditional).toHaveLength(0);
  });

  it('a passkey picked from the list signs in its account: STAMP_LOGIN against the parent org', async () => {
    await renderWaiting();
    await act(async () => conditional[0].resolve(credential('cred-9')));

    await waitFor(() => expect(mockPasskeySignIn).toHaveBeenCalled());
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith('jun@example.com'));
    const [url, init] = turnkey.mock.calls[0];
    expect(url).toBe('https://api.turnkey.com/public/v1/submit/stamp_login');
    expect(JSON.parse(init.body)).toMatchObject({
      type: 'ACTIVITY_TYPE_STAMP_LOGIN',
      organizationId: 'parent-org',
    });
    expect(JSON.parse(new Headers(init.headers).get('X-Stamp-Webauthn')!)).toMatchObject({
      credentialId: 'cred-9',
    });
  });

  it('after a passkey no account has, says so and waits again', async () => {
    mockPasskeySignIn.mockRejectedValue(named('UnknownPasskeyError'));
    await renderWaiting();
    await act(async () => conditional[0].resolve(credential('cred-9')));
    await waitFor(() =>
      expect(mockUi.setError).toHaveBeenCalledWith(
        expect.objectContaining({ key: 'signin.error.passkey_unknown' }),
      ),
    );
    await waitFor(() => expect(conditional).toHaveLength(2));
    expect(challengeOf(conditional[1])).not.toBe(challengeOf(conditional[0]));
    expect(mockUi.setUiState).not.toHaveBeenCalled();
  });

  it('“Sign in with a passkey” ends the waiting request before opening its own', async () => {
    await renderWaiting();
    let fieldAbortedFirst: boolean | undefined;
    modal.mockImplementation(() => {
      fieldAbortedFirst = conditional[0].options.signal!.aborted;
      return new Promise(() => {});
    });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in with a passkey' }));
    expect(modal).toHaveBeenCalledTimes(1);
    expect(fieldAbortedFirst).toBe(true);
    // Its own abort says nothing.
    await act(async () => {});
    expect(mockUi.setError).not.toHaveBeenCalledWith(expect.anything());
  });

  it('waits again once the button’s prompt is closed', async () => {
    await renderWaiting();
    modal.mockRejectedValue(new DOMException('closed', 'NotAllowedError'));
    fireEvent.click(screen.getByRole('button', { name: 'Sign in with a passkey' }));
    await waitFor(() => expect(conditional).toHaveLength(2));
    expect(conditional[1].options.signal!.aborted).toBe(false);
  });

  it.each([
    [
      'the email is submitted',
      () => {
        fireEvent.change(field(), { target: { value: 'jun@example.com' } });
        fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
      },
    ],
    [
      'Google is chosen',
      () => fireEvent.click(screen.getByRole('button', { name: 'Continue with Google' })),
    ],
  ])('ends the waiting request when %s', async (_, trigger) => {
    mockGo.mockReturnValue(new Promise(() => {}));
    await renderWaiting();
    trigger();
    expect(conditional[0].options.signal!.aborted).toBe(true);
  });

  it('asks again with a fresh request before Turnkey would take the waiting one as old', async () => {
    await renderWaiting();
    const first = conditional[0];
    await act(() => vi.advanceTimersByTimeAsync(AUTOFILL_RESTART_MS - 1_000));
    expect(first.options.signal!.aborted).toBe(false);
    expect(conditional).toHaveLength(1);
    await act(() => vi.advanceTimersByTimeAsync(1_000));
    expect(first.options.signal!.aborted).toBe(true);
    await waitFor(() => expect(conditional).toHaveLength(2));
    expect(challengeOf(conditional[1])).not.toBe(challengeOf(first));
    expect(AUTOFILL_RESTART_MS).toBeLessThanOrEqual(90_000);
  });

  it('ends the waiting request when the screen goes', async () => {
    const { unmount } = await renderWaiting();
    unmount();
    expect(conditional[0].options.signal!.aborted).toBe(true);
    await act(() => vi.advanceTimersByTimeAsync(300_000));
    expect(conditional).toHaveLength(1);
  });

  describe('staying fresh, and waiting again', () => {
    const setVisibility = (state: DocumentVisibilityState) =>
      Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        get: () => state,
      });
    afterEach(() => Reflect.deleteProperty(document, 'visibilityState'));

    it('when the browser ends the wait, waits again after a short pause, quietly', async () => {
      await renderWaiting();
      await act(async () =>
        conditional[0].reject(new DOMException('ended', 'NotAllowedError')),
      );
      await act(() => vi.advanceTimersByTimeAsync(AUTOFILL_RETRY_MS - 100));
      expect(conditional).toHaveLength(1);
      await act(() => vi.advanceTimersByTimeAsync(100));
      await waitFor(() => expect(conditional).toHaveLength(2));
      expect(challengeOf(conditional[1])).not.toBe(challengeOf(conditional[0]));
      expect(mockUi.setError).not.toHaveBeenCalledWith(expect.anything());
      expect(captureException).not.toHaveBeenCalled();
      expect(AUTOFILL_RETRY_MS).toBeLessThanOrEqual(5_000);
    });

    it('when its steps don’t load, tries again after a pause, longer each time', async () => {
      // The button's preload and the field's check get them; the field's waits don't.
      mockLoadSteps
        .mockImplementationOnce(async () => mockSteps)
        .mockImplementationOnce(async () => mockSteps)
        .mockRejectedValue(new Error('offline'));
      render(<EmailInput onSubmit={onSubmit} />);
      await waitFor(() => expect(mockLoadSteps).toHaveBeenCalledTimes(3));
      await act(() => vi.advanceTimersByTimeAsync(100));
      await act(() => vi.advanceTimersByTimeAsync(AUTOFILL_RETRY_MS));
      expect(mockLoadSteps).toHaveBeenCalledTimes(4);
      // Failed again: the next try waits twice as long.
      await act(() => vi.advanceTimersByTimeAsync(AUTOFILL_RETRY_MS));
      expect(mockLoadSteps).toHaveBeenCalledTimes(4);
      mockLoadSteps.mockImplementation(async () => mockSteps);
      await act(() => vi.advanceTimersByTimeAsync(AUTOFILL_RETRY_MS));
      await waitFor(() => expect(conditional).toHaveLength(1));
      expect(mockUi.setError).not.toHaveBeenCalledWith(expect.anything());
    });

    it('coming back to the page once the request is old (a sleep), asks again at once', async () => {
      await renderWaiting();
      const first = conditional[0];
      // Timers stood still while the computer slept; the clock didn't.
      vi.setSystemTime(Date.now() + AUTOFILL_RESTART_MS);
      setVisibility('visible');
      await act(async () => {
        document.dispatchEvent(new Event('visibilitychange'));
      });
      expect(first.options.signal!.aborted).toBe(true);
      await waitFor(() => expect(conditional).toHaveLength(2));
      expect(challengeOf(conditional[1])).not.toBe(challengeOf(first));
    });

    it('coming back while the request is fresh changes nothing', async () => {
      await renderWaiting();
      await act(() => vi.advanceTimersByTimeAsync(10_000));
      setVisibility('visible');
      await act(async () => {
        document.dispatchEvent(new Event('visibilitychange'));
        field().focus();
      });
      expect(conditional[0].options.signal!.aborted).toBe(false);
      expect(conditional).toHaveLength(1);
    });

    it('focusing the field with no request waiting asks again at once', async () => {
      await renderWaiting();
      await act(async () =>
        conditional[0].reject(new DOMException('ended', 'NotAllowedError')),
      );
      await act(async () => {
        fireEvent.focus(field());
      });
      await waitFor(() => expect(conditional).toHaveLength(2));
    });

    it('focusing the field once the request is old asks again at once', async () => {
      await renderWaiting();
      vi.setSystemTime(Date.now() + AUTOFILL_RESTART_MS);
      await act(async () => {
        fireEvent.focus(field());
      });
      expect(conditional[0].options.signal!.aborted).toBe(true);
      await waitFor(() => expect(conditional).toHaveLength(2));
    });

    it('back from Google through the back-forward cache, waits again', async () => {
      await renderWaiting();
      fireEvent.click(screen.getByRole('button', { name: 'Continue with Google' }));
      expect(conditional[0].options.signal!.aborted).toBe(true);
      await act(async () => {
        window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }));
      });
      await waitFor(() => expect(conditional).toHaveLength(2));
      expect(conditional[1].options.signal!.aborted).toBe(false);
    });

    it('a picked passkey Turnkey can’t sign in says it couldn’t be used, reports it, and waits again', async () => {
      turnkey.mockResolvedValue(new Response('{"message":"down"}', { status: 503 }));
      mockPasskeySignIn.mockImplementation(async (session: Promise<unknown>) => {
        await session;
        return { email: 'jun@example.com' };
      });
      await renderWaiting();
      await act(async () => conditional[0].resolve(credential('cred-9')));
      await waitFor(() =>
        expect(mockUi.setError).toHaveBeenCalledWith(
          expect.objectContaining({ key: 'signin.error.passkey' }),
        ),
      );
      expect(captureException).toHaveBeenCalled();
      await waitFor(() => expect(conditional).toHaveLength(2));
    });
  });
});
