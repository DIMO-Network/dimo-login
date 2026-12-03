/* eslint-disable import/first -- vi.mock calls must precede the imports they mock */
import React from 'react';
import {
  act,
  cleanup as cleanupRender,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';

// Every request the screen makes; a v1 `/auth/otp` call would show here.
const fetchMock = vi.fn();
const mockComplete = vi.fn();
const mockResetUser = vi.fn();
const mockSetUiState = vi.fn();
const mockRequestV2Code = vi.fn();
const mockSetUser = vi.fn();
const mockSetPasskeyHint = vi.fn();
// A v1 account has its sub-org; one that moved to v2 arrives without (per test).
const mockAuth = {
  user: { email: 'jun@example.com', subOrganizationId: 'sub-jun' } as {
    email: string;
    subOrganizationId: string;
    hasPhone?: boolean;
  },
  completeOTPLogin: mockComplete,
  resetUser: mockResetUser,
  setUser: mockSetUser,
  setPasskeyHint: mockSetPasskeyHint,
};
vi.mock('../../../context/AuthContext', () => ({
  useAuthContext: () => mockAuth,
}));
vi.mock('../../../services/v2/codeSignIn', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../services/v2/codeSignIn')>()),
  requestV2Code: (...args: unknown[]) => mockRequestV2Code(...args),
}));
vi.mock('../../../context/UIManagerContext', () => ({
  useUIManager: () => ({
    setError: vi.fn(),
    setUiState: mockSetUiState,
    setLoadingState: vi.fn(),
  }),
}));
vi.mock('../../../services/passkeyLookup', () => ({
  fetchPasskeyChallenge: vi.fn(),
  getPasskeyAssertion: vi.fn(),
  findAccountByPasskey: vi.fn(),
  conditionalMediationAvailable: vi.fn(),
}));
vi.mock('@sentry/react', () => ({ captureException: vi.fn() }));

import { captureException } from '@sentry/react';
import { OtpInput } from '../OtpInput';
import { UiStates } from '../../../enums';
import { hasNewDigit, toDigits } from '../CodeBoxes';
import { V2CodeError } from '../../../services/v2/codeSignIn';
import {
  fetchPasskeyChallenge,
  findAccountByPasskey,
  getPasskeyAssertion,
} from '../../../services/passkeyLookup';

const boxes = () => screen.getAllByRole('textbox') as HTMLInputElement[];

beforeEach(() => {
  // Testing Library's waitFor only drives Jest's fake timers, so these also
  // advance with real time.
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.clearAllMocks();
  mockAuth.user = { email: 'jun@example.com', subOrganizationId: 'sub-jun' };
  mockRequestV2Code.mockResolvedValue({ codeId: 'code-1', encryptionTarget: 'target-1' });
  fetchMock.mockImplementation(
    async () =>
      new Response(JSON.stringify({ codeId: 'code-1', encryptionTarget: 'target-1' }), {
        status: 202,
      }),
  );
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** The code screen for jun's account (not moved: it has its sub-org), its first code sent. */
const renderSent = async (email = '') => {
  render(<OtpInput email={email} />);
  // The first code is sent after a short debounce.
  await act(async () => {
    vi.advanceTimersByTime(1000);
  });
  expect(mockRequestV2Code).toHaveBeenCalledWith('jun@example.com', 'email');
};

it('turns full-width digits from a Japanese keyboard into the code', () => {
  expect(toDigits('４８１２３４')).toBe('481234');
  expect(toDigits('12-34 56')).toBe('123456');
});

it('tells a typed digit from a deleted one', () => {
  expect(hasNewDigit(['1', '', ''], ['1', '2', ''])).toBe(true);
  expect(hasNewDigit(['1', '2', ''], ['1', '3', ''])).toBe(true);
  expect(hasNewDigit(['1', '2', ''], ['1', '', ''])).toBe(false);
  expect(hasNewDigit(['1', '2', ''], ['1', '2', ''])).toBe(false);
});

it('names the account even when the sign-in step was skipped', async () => {
  await renderSent();
  expect(
    screen.getByText(/We sent a 6-digit code to jun@example.com/),
  ).toBeInTheDocument();
});

it('names the account the code is sent to, not an email typed earlier', async () => {
  // Typed bob@x.co, then chose jun's account, whose resume later fell through.
  await renderSent('bob@x.co');
  expect(
    screen.getByText(/We sent a 6-digit code to jun@example.com/),
  ).toBeInTheDocument();
});

it('asks for the numeric keypad and offers one-time-code autofill', async () => {
  await renderSent();
  expect(boxes()).toHaveLength(6);
  boxes().forEach((box) => expect(box).toHaveAttribute('inputmode', 'numeric'));
  expect(boxes()[0]).toHaveAttribute('autocomplete', 'one-time-code');
});

it('fills every box from a pasted code and verifies it', async () => {
  mockComplete.mockResolvedValue(undefined);
  await renderSent();
  const verify = screen.getByRole('button', { name: 'Verify' });
  expect(verify).toHaveAttribute('aria-disabled', 'true');

  fireEvent.paste(boxes()[0], { clipboardData: { getData: () => '４８１ ２３４' } });
  expect(
    boxes()
      .map((b) => b.value)
      .join(''),
  ).toBe('481234');

  fireEvent.click(verify);
  await waitFor(() =>
    expect(mockComplete).toHaveBeenCalledWith({
      otpId: 'code-1',
      otpCode: '481234',
      encryptionTarget: 'target-1',
    }),
  );
});

it('says the code did not work, with the reason underneath', async () => {
  mockComplete.mockRejectedValue(new Error('OTP expired'));
  await renderSent();
  fireEvent.change(boxes()[0], { target: { value: '123456' } });
  fireEvent.click(screen.getByRole('button', { name: 'Verify' }));

  const alert = await screen.findByRole('alert');
  expect(alert).toHaveTextContent('That code didn’t work');
  expect(alert).toHaveTextContent('Details: OTP expired');
  boxes().forEach((box) => expect(box).toHaveAttribute('aria-invalid', 'true'));
});

it('leaves the boxes valid when the code could not be sent', async () => {
  mockRequestV2Code.mockRejectedValue(
    new V2CodeError('unavailable', 'accounts answered 503'),
  );
  await renderSent();

  const alert = await screen.findByRole('alert');
  expect(alert).toHaveTextContent('Details: accounts answered 503');
  boxes().forEach((box) => expect(box).not.toHaveAttribute('aria-invalid'));
});

it('lets someone who typed the wrong email leave the code screen', async () => {
  await renderSent();
  fireEvent.click(screen.getByRole('button', { name: 'Use another account' }));
  expect(mockResetUser).toHaveBeenCalled();
  expect(mockSetUiState).toHaveBeenCalledWith(UiStates.EMAIL_INPUT);
});

describe('every account’s code is a v2 code (Turnkey retires the v1 one)', () => {
  /** requestV2Code as it is, over the stubbed fetch. */
  const realRequests = async () => {
    const actual = await vi.importActual<
      typeof import('../../../services/v2/codeSignIn')
    >('../../../services/v2/codeSignIn');
    mockRequestV2Code.mockImplementation(actual.requestV2Code);
  };
  const requests = () =>
    (fetchMock.mock.calls as [string, RequestInit][]).map(([url, init]) => ({
      url: String(url),
      method: init?.method,
      body: JSON.parse(String(init?.body ?? 'null')),
    }));
  const verify = async () => {
    fireEvent.change(boxes()[0], { target: { value: '123456' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Verify' }));
    });
  };

  it('an account that hasn’t moved gets its email code from accounts v2, never from /auth/otp', async () => {
    await realRequests();
    await renderSent();
    await verify();

    expect(requests()).toEqual([
      {
        url: expect.stringMatching(/\/v2\/email-codes$/),
        method: 'POST',
        body: { email: 'jun@example.com', channel: 'email' },
      },
    ]);
    expect(requests().some(({ url }) => url.includes('/auth/otp'))).toBe(false);
    // Signed in with the v2 code and its target: sealed on this device.
    expect(mockComplete).toHaveBeenCalledWith({
      otpId: 'code-1',
      otpCode: '123456',
      encryptionTarget: 'target-1',
    });
  });

  it('and its text-message code too, to the phone on the account', async () => {
    await realRequests();
    mockAuth.user = {
      email: 'jun@example.com',
      subOrganizationId: 'sub-jun',
      hasPhone: true,
    };
    await renderSent();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Text me a code instead' }));
    });
    await verify();

    expect(requests().map(({ body }) => body)).toEqual([
      { email: 'jun@example.com', channel: 'email' },
      { email: 'jun@example.com', channel: 'sms' },
    ]);
    expect(requests().some(({ url }) => url.includes('/auth/otp'))).toBe(false);
    expect(mockComplete).toHaveBeenCalledWith(
      expect.objectContaining({ otpId: 'code-1', encryptionTarget: 'target-1' }),
    );
  });

  it('a resend waits the 30 s accounts v2 asks for, on an account that hasn’t moved too', async () => {
    await renderSent();
    const resend = screen.getByRole('button', { name: /Send a new code/ });
    expect(resend).toHaveAttribute('aria-disabled', 'true');
    await act(async () => {
      vi.advanceTimersByTime(30_000);
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Send a new code/ }));
    });
    expect(mockRequestV2Code).toHaveBeenCalledTimes(2);
  });
});

describe('an account that moved to v2', () => {
  const renderV2 = async () => {
    mockAuth.user = { email: 'jun@example.com', subOrganizationId: '' };
    render(<OtpInput email="" />);
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
  };
  const typeCode = (code = '123456') =>
    fireEvent.change(boxes()[0], { target: { value: code } });

  it('with no sub-org yet, sends with requestV2Code and signs in with v2', async () => {
    await renderV2();
    expect(mockRequestV2Code).toHaveBeenCalledWith('jun@example.com', 'email');
    typeCode();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Verify' }));
    });
    // With the target the code is sealed to on this device: the code itself goes nowhere.
    expect(mockComplete).toHaveBeenCalledWith({
      otpId: 'code-1',
      otpCode: '123456',
      encryptionTarget: 'target-1',
    });
  });

  it.each([
    ['invalid', true],
    ['locked', false],
    ['unavailable', false],
  ] as const)(
    'a %s answer shows the same message as v1 (rejected boxes: %s)',
    async (kind, rejected) => {
      mockComplete.mockRejectedValue(new V2CodeError(kind, 'nope'));
      await renderV2();
      typeCode();
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Verify' }));
      });
      expect(await screen.findByText(/That code didn.t work/)).toBeInTheDocument();
      expect(boxes()[0].getAttribute('aria-invalid') === 'true').toBe(rejected);
    },
  );

  it('Resend asks for a new v2 code (once the 30 s gap is over)', async () => {
    await renderV2();
    await act(async () => {
      vi.advanceTimersByTime(30_000);
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Send a new code/ }));
    });
    expect(mockRequestV2Code).toHaveBeenCalledTimes(2);
  });

  it('a new v2 code is checked with its own target, not the last one’s', async () => {
    await renderV2();
    await act(async () => {
      vi.advanceTimersByTime(30_000);
    });
    mockRequestV2Code.mockResolvedValue({
      codeId: 'code-2',
      encryptionTarget: 'target-2',
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Send a new code/ }));
    });
    typeCode();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Verify' }));
    });
    expect(mockComplete).toHaveBeenCalledWith({
      otpId: 'code-2',
      otpCode: '123456',
      encryptionTarget: 'target-2',
    });
  });
});

describe('text-message codes', () => {
  const textOption = () =>
    screen.queryByRole('button', { name: 'Text me a code instead' });
  const renderWith = async (user: Record<string, unknown>) => {
    mockAuth.user = { email: 'jun@example.com', subOrganizationId: 'sub-jun', ...user };
    render(<OtpInput email="" />);
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
  };

  it('v1: the text option shows only when the account has a phone, and asks for an sms code', async () => {
    await renderWith({ hasPhone: false });
    expect(textOption()).not.toBeInTheDocument();
    cleanupRender();
    await renderWith({ hasPhone: true });
    await act(async () => {
      fireEvent.click(textOption()!);
    });
    expect(mockRequestV2Code).toHaveBeenLastCalledWith('jun@example.com', 'sms');
    expect(screen.getByText('Enter the code we texted you')).toBeInTheDocument();
    expect(
      screen.getByText(/We texted a 6-digit code to the phone number on your account/),
    ).toBeInTheDocument();
  });

  it('v2: the text option always shows; it asks accounts v2 for an sms code, and says so only if there is a phone', async () => {
    await renderWith({ subOrganizationId: '' });
    await act(async () => {
      fireEvent.click(textOption()!);
    });
    expect(mockRequestV2Code).toHaveBeenLastCalledWith('jun@example.com', 'sms');
    expect(
      screen.getByText(
        /If your account has a phone number, we texted a 6-digit code to it/,
      ),
    ).toBeInTheDocument();
  });

  it('an account whose phone isn’t known (a moved one renewing its session) is offered text, with the “if”', async () => {
    await renderWith({});
    await act(async () => {
      fireEvent.click(textOption()!);
    });
    expect(mockRequestV2Code).toHaveBeenLastCalledWith('jun@example.com', 'sms');
    expect(
      screen.getByText(
        /If your account has a phone number, we texted a 6-digit code to it/,
      ),
    ).toBeInTheDocument();
  });

  it('after choosing text, "Email me a code instead" switches back and sends by email', async () => {
    await renderWith({ hasPhone: true });
    await act(async () => {
      fireEvent.click(textOption()!);
    });
    // The email code went out when the screen opened: the next waits 30 s.
    await act(async () => {
      vi.advanceTimersByTime(30_000);
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Email me a code instead/ }));
    });
    expect(mockRequestV2Code).toHaveBeenLastCalledWith('jun@example.com', 'email');
    expect(screen.getByText('Enter the code we emailed you')).toBeInTheDocument();
  });
});

describe('v2 codes wait 30 s per channel (fix pass I-1)', () => {
  const renderV2 = async () => {
    mockAuth.user = { email: 'jun@example.com', subOrganizationId: '' };
    render(<OtpInput email="" />);
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
  };
  const resend = () => screen.getByRole('button', { name: /Send a new code/ });

  it('Resend waits 30 s after a code, showing the seconds, then sends', async () => {
    await renderV2();
    expect(resend()).toHaveAttribute('aria-disabled', 'true');
    expect(resend()).toHaveTextContent(/30 s/);
    await act(async () => {
      fireEvent.click(resend());
    });
    expect(mockRequestV2Code).toHaveBeenCalledTimes(1);
    await act(async () => {
      vi.advanceTimersByTime(30_000);
    });
    expect(resend()).not.toHaveAttribute('aria-disabled', 'true');
    await act(async () => {
      fireEvent.click(resend());
    });
    expect(mockRequestV2Code).toHaveBeenCalledTimes(2);
  });

  it('text right away works; back to email within 30 s of the email code waits', async () => {
    await renderV2();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Text me a code instead' }));
    });
    expect(mockRequestV2Code).toHaveBeenLastCalledWith('jun@example.com', 'sms');
    const back = screen.getByRole('button', { name: /Email me a code instead/ });
    expect(back).toHaveAttribute('aria-disabled', 'true');
    await act(async () => {
      fireEvent.click(back);
    });
    expect(mockRequestV2Code).toHaveBeenCalledTimes(2);
  });
});

describe('"Use a passkey instead" for a moved account', () => {
  const ASSERTION = {
    id: 'cred-1',
    response: { clientDataJSON: 'cd', authenticatorData: 'ad', signature: 'sig' },
  };
  const accountFor = (email: string) => ({
    email,
    subOrganizationId: 'sub-found',
    hasPasskey: true,
    emailVerified: true,
    smartContractAddress: null,
    walletAddress: null,
  });
  const passkeyLink = () =>
    screen.queryByRole('button', { name: 'Use a passkey instead' });
  const renderMoved = async () => {
    mockAuth.user = { email: 'jun@example.com', subOrganizationId: '' };
    render(<OtpInput email="" />);
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
  };

  beforeEach(() => {
    Object.defineProperty(window, 'PublicKeyCredential', {
      configurable: true,
      value: function PublicKeyCredential() {},
    });
    vi.mocked(fetchPasskeyChallenge).mockResolvedValue({
      challenge: 'AQID',
      expiresAt: new Date(Date.now() + 120_000).toISOString(),
    });
    vi.mocked(getPasskeyAssertion).mockResolvedValue(ASSERTION);
    vi.mocked(findAccountByPasskey).mockResolvedValue(accountFor('jun@example.com'));
  });
  afterEach(() => {
    Reflect.deleteProperty(window, 'PublicKeyCredential');
  });

  it('shows for a moved account', async () => {
    await renderMoved();
    expect(passkeyLink()).toBeInTheDocument();
  });

  it('is not offered to a v1 account, which has its passkey step', async () => {
    await renderSent();
    expect(passkeyLink()).not.toBeInTheDocument();
  });

  it('goes, quietly, when accounts offers no passkey sign-in (a 404)', async () => {
    vi.mocked(fetchPasskeyChallenge).mockRejectedValue(
      Object.assign(new Error('Passkey sign-in is not offered'), {
        name: 'PasskeySignInUnavailableError',
      }),
    );
    await renderMoved();
    await waitFor(() => expect(passkeyLink()).not.toBeInTheDocument());
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(captureException).not.toHaveBeenCalled();
    // The code still works.
    fireEvent.change(boxes()[0], { target: { value: '123456' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Verify' }));
    });
    expect(mockComplete).toHaveBeenCalled();
  });

  it('a passkey for the same email goes on to the passkey sign-in, pinned to it', async () => {
    // The account's email as accounts keeps it may differ in case from the typed one.
    vi.mocked(findAccountByPasskey).mockResolvedValue(accountFor('Jun@Example.com'));
    await renderMoved();
    await act(async () => {
      fireEvent.click(passkeyLink()!);
    });
    await waitFor(() =>
      expect(mockSetUiState).toHaveBeenCalledWith(UiStates.PASSKEY_LOGIN),
    );
    expect(findAccountByPasskey).toHaveBeenCalledWith('AQID', ASSERTION);
    expect(mockSetUser).toHaveBeenCalledWith(
      expect.objectContaining({ subOrganizationId: 'sub-found' }),
    );
    expect(mockSetPasskeyHint).toHaveBeenCalledWith({
      credentialId: 'cred-1',
      subOrganizationId: 'sub-found',
    });
  });

  it('a passkey for another account says so and stays on the code screen', async () => {
    vi.mocked(findAccountByPasskey).mockResolvedValue(accountFor('bob@x.co'));
    await renderMoved();
    await act(async () => {
      fireEvent.click(passkeyLink()!);
    });
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(
      'That passkey is for another account. Use the code, or a passkey for jun@example.com.',
    );
    expect(mockSetUser).not.toHaveBeenCalled();
    expect(mockSetPasskeyHint).not.toHaveBeenCalled();
    expect(mockSetUiState).not.toHaveBeenCalled();
    // The code still works.
    fireEvent.change(boxes()[0], { target: { value: '123456' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Verify' }));
    });
    expect(mockComplete).toHaveBeenCalledWith(
      expect.objectContaining({ otpId: 'code-1', encryptionTarget: 'target-1' }),
    );
  });

  it.each(['NotAllowedError', 'AbortError'])(
    'says nothing when the prompt ends with %s',
    async (name) => {
      vi.mocked(getPasskeyAssertion).mockRejectedValue(new DOMException('closed', name));
      await renderMoved();
      await act(async () => {
        fireEvent.click(passkeyLink()!);
      });
      await waitFor(() => expect(getPasskeyAssertion).toHaveBeenCalled());
      await act(async () => {});
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(findAccountByPasskey).not.toHaveBeenCalled();
      expect(mockSetUiState).not.toHaveBeenCalled();
    },
  );

  it('while the passkey attempt runs, shows it busy and doesn’t verify a code', async () => {
    let answer!: (account: ReturnType<typeof accountFor> | null) => void;
    vi.mocked(findAccountByPasskey).mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    await renderMoved();
    fireEvent.change(boxes()[0], { target: { value: '123456' } });
    await act(async () => {
      fireEvent.click(passkeyLink()!);
    });
    await waitFor(() => expect(findAccountByPasskey).toHaveBeenCalled());

    const verify = screen.getByRole('button', { name: 'Verify' });
    expect(verify).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByRole('button', { name: /Signing you in/ })).toHaveAttribute(
      'aria-busy',
      'true',
    );
    fireEvent.click(verify);
    fireEvent.keyDown(boxes()[5], { key: 'Enter' });
    await act(async () => {});
    expect(mockComplete).not.toHaveBeenCalled();

    // Not found: the code is usable again.
    await act(async () => answer(null));
    await screen.findByRole('alert');
    expect(screen.getByRole('button', { name: 'Verify' })).not.toHaveAttribute(
      'aria-disabled',
    );
    expect(passkeyLink()).not.toHaveAttribute('aria-busy');
  });

  it('while a code is being verified, the passkey link is inactive', async () => {
    mockComplete.mockReturnValue(new Promise(() => {}));
    await renderMoved();
    fireEvent.change(boxes()[0], { target: { value: '123456' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Verify' }));
    });
    expect(passkeyLink()).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(passkeyLink()!);
    await act(async () => {});
    expect(getPasskeyAssertion).not.toHaveBeenCalled();
  });

  // The person is on the code screen already: the copy points at the code,
  // never at entering an email.
  it('says the passkey isn’t one it knows, and points at the code', async () => {
    vi.mocked(findAccountByPasskey).mockResolvedValue(null);
    await renderMoved();
    await act(async () => {
      fireEvent.click(passkeyLink()!);
    });
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(
      'That passkey isn’t one we know. Use the code we sent instead.',
    );
    expect(alert).not.toHaveTextContent(/email/i);
    expect(mockSetUiState).not.toHaveBeenCalled();
  });

  it('says the passkey couldn’t be used, and points at the code', async () => {
    vi.mocked(findAccountByPasskey).mockRejectedValue(new Error('Internal error'));
    await renderMoved();
    await act(async () => {
      fireEvent.click(passkeyLink()!);
    });
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(
      'Couldn’t use your passkey. Try again, or use the code we sent.',
    );
    expect(alert).not.toHaveTextContent(/email/i);
  });
});
