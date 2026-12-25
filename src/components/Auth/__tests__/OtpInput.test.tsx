/* eslint-disable import/first -- vi.mock calls must precede the imports they mock */
import React from 'react';
import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from '@testing-library/react';

// Every request the screen makes; a v1 `/auth/otp` call would show here.
const fetchMock = vi.fn();
const mockComplete = vi.fn();
/** Aborted once the person leaves the code being checked. */
let mockLeft: AbortSignal;
const mockResetUser = vi.fn();
const mockSetUiState = vi.fn();
const mockRequestV2Code = vi.fn();
const mockPasskeySignIn = vi.fn();
const mockSetBusy = vi.fn();
// An account renewing its session has its sub-org; a typed email arrives
// without one (per test).
const mockAuth = {
  user: { email: 'jun@example.com', subOrganizationId: 'sub-jun' } as {
    email: string;
    subOrganizationId: string;
    hasPhone?: boolean;
  },
  completeOTPLogin: (args: unknown, left: AbortSignal) => {
    mockLeft = left;
    return mockComplete(args);
  },
  resetUser: mockResetUser,
  signInWithPasskeySession: mockPasskeySignIn,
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
    setBusy: mockSetBusy,
  }),
}));
// The passkey's sign-in steps (the wallet chunk): its prompt, then the session.
const mockStartPasskey = vi.fn();
vi.mock('../../../services/walletLoader', () => ({
  loadSignInSteps: async () => ({ startPasskeySession: mockStartPasskey }),
}));
vi.mock('@sentry/react', () => ({ captureException: vi.fn() }));
const mockReportOnce = vi.fn();
vi.mock('../../../utils/reportOnce', () => ({
  reportOnce: (...args: unknown[]) => mockReportOnce(...args),
}));
const mockIsEmbed = vi.fn(() => false);
vi.mock('../../../utils/isEmbed', () => ({ isEmbed: () => mockIsEmbed() }));

import { captureException } from '@sentry/react';
import { OtpInput } from '../OtpInput';
import { UiStates } from '../../../enums';
import { usePhoneProof } from '../../../hooks/usePhoneProof';
import { hasNewDigit, toDigits } from '../CodeBoxes';
import { AccountNeedsSupportError, V2CodeError } from '../../../services/v2/codeSignIn';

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

/** The code screen for jun's account (with its sub-org), its first code sent. */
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

it('says a wrong code did not work, with the reason underneath, and marks it', async () => {
  mockComplete.mockRejectedValue(
    new V2CodeError('invalid', 'invalid or expired code', undefined, 401),
  );
  await renderSent();
  fireEvent.change(boxes()[0], { target: { value: '123456' } });
  fireEvent.click(screen.getByRole('button', { name: 'Verify' }));

  const alert = await screen.findByRole('alert');
  expect(alert).toHaveTextContent('That code didn’t work');
  expect(alert).toHaveTextContent('Details: invalid or expired code');
  boxes().forEach((box) => expect(box).toHaveAttribute('aria-invalid', 'true'));
});

describe('a sign-in that failed for another reason than the code', () => {
  // The code may well be right: only a 401 says it isn't.
  it.each([
    [
      'accounts unavailable at /login/email (503)',
      new V2CodeError('unavailable', 'try again shortly', undefined, 503),
    ],
    [
      'GET /me after the code was taken (503)',
      Object.assign(new Error('unavailable: try again shortly'), {
        name: 'AccountsError',
        status: 503,
      }),
    ],
    ['the network', new TypeError('Failed to fetch')],
  ])(
    '%s says to try again, never that the code didn’t work, and leaves the boxes alone',
    async (_, failure) => {
      mockComplete.mockRejectedValueOnce(failure).mockResolvedValueOnce(undefined);
      await renderSent();
      fireEvent.change(boxes()[0], { target: { value: '123456' } });
      fireEvent.click(screen.getByRole('button', { name: 'Verify' }));

      const alert = await screen.findByRole('alert');
      expect(alert).toHaveTextContent('Couldn’t sign you in just now. Try again.');
      expect(alert).not.toHaveTextContent('That code didn’t work');
      boxes().forEach((box) => expect(box).not.toHaveAttribute('aria-invalid'));
      // Verify tries the same code again.
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Verify' }));
      });
      expect(mockComplete).toHaveBeenCalledTimes(2);
      expect(mockComplete).toHaveBeenLastCalledWith({
        otpId: 'code-1',
        otpCode: '123456',
        encryptionTarget: 'target-1',
      });
    },
  );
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

it('says the account isn’t ready when only its deploy failed, and Verify tries again', async () => {
  mockComplete.mockRejectedValueOnce(
    Object.assign(new Error('x'), {
      name: 'AccountNotDeployedError',
      reason: 'AccountsError',
    }),
  );
  await renderSent();
  fireEvent.change(boxes()[0], { target: { value: '123456' } });
  fireEvent.click(screen.getByRole('button', { name: 'Verify' }));

  const alert = await screen.findByRole('alert');
  expect(alert).toHaveTextContent('Your account isn’t ready yet. Try again.');
  expect(alert).not.toHaveTextContent('That code didn’t work');
  boxes().forEach((box) => expect(box).not.toHaveAttribute('aria-invalid'));
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Verify' }));
  });
  expect(mockComplete).toHaveBeenCalledTimes(2);
});

describe('a code sign-in failure', () => {
  const verifyFailing = async (failure: unknown) => {
    mockComplete.mockRejectedValue(failure);
    await renderSent();
    fireEvent.change(boxes()[0], { target: { value: '123456' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Verify' }));
    });
    await screen.findByRole('alert');
  };

  it.each([
    [
      'a wrong or expired code',
      new V2CodeError('invalid', 'invalid or expired code', undefined, 401),
    ],
    ['a lock (too many wrong codes)', new V2CodeError('locked', 'slow down', 30, 429)],
  ])('%s is the person’s doing: not reported', async (_, failure) => {
    await verifyFailing(failure);
    expect(mockReportOnce).not.toHaveBeenCalled();
  });

  it.each([
    [
      'accounts unavailable',
      new V2CodeError('unavailable', 'no account for jun@example.com', undefined, 503),
      503,
    ],
    [
      'the deploy',
      Object.assign(new Error('x'), { name: 'AccountNotDeployedError' }),
      undefined,
    ],
    ['the network', new TypeError('Failed to fetch'), undefined],
  ])(
    'anything else (%s) is reported, with the HTTP status only',
    async (_, failure, status) => {
      await verifyFailing(failure);
      expect(mockReportOnce).toHaveBeenCalledTimes(1);
      expect(mockReportOnce).toHaveBeenCalledWith('Code sign-in failed', status);
    },
  );
});

describe('an email only support can sign in', () => {
  // accounts' final 409: a Turnkey sub-org with no accounts record.
  it('says to contact DIMO support and offers nothing to retry, only another account', async () => {
    mockComplete.mockRejectedValue(new AccountNeedsSupportError());
    await renderSent();
    fireEvent.change(boxes()[0], { target: { value: '123456' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Verify' }));
    });

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(
      'We can’t sign you in or create an account with this email. Please contact DIMO support.',
    );
    expect(alert).not.toHaveTextContent('That code didn’t work');
    // Not a wrong code, and nothing to try again.
    expect(screen.queryAllByRole('textbox')).toHaveLength(0);
    expect(screen.queryByRole('button', { name: 'Verify' })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Send a new code/ }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Use another account' }),
    ).toBeInTheDocument();
    expect(mockComplete).toHaveBeenCalledTimes(1);
    // Reported where it was thrown, not as a failed sign-in.
    expect(mockReportOnce).not.toHaveBeenCalled();
  });
});

describe('a code that couldn’t be sent', () => {
  const sendFailing = async (failure: unknown) => {
    mockRequestV2Code.mockRejectedValue(failure);
    await renderSent();
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Couldn’t send a code. Try again.',
    );
  };

  it('a lock (too many codes) is the person’s doing: not reported', async () => {
    await sendFailing(new V2CodeError('locked', 'slow down', 30, 429));
    expect(mockReportOnce).not.toHaveBeenCalled();
  });

  it.each([
    [
      'accounts unavailable',
      new V2CodeError('unavailable', 'no code for jun@example.com', undefined, 503),
      503,
    ],
    ['the network', new TypeError('Failed to fetch'), undefined],
  ])(
    'anything else (%s) is reported, with the HTTP status only',
    async (_, failure, status) => {
      await sendFailing(failure);
      expect(mockReportOnce).toHaveBeenCalledTimes(1);
      expect(mockReportOnce).toHaveBeenCalledWith('Code send failed', status);
    },
  );
});

it('lets someone who typed the wrong email leave the code screen', async () => {
  await renderSent();
  fireEvent.click(screen.getByRole('button', { name: 'Use another account' }));
  expect(mockResetUser).toHaveBeenCalled();
  expect(mockSetUiState).toHaveBeenCalledWith(UiStates.EMAIL_INPUT);
});

describe('every code is a v2 code (Turnkey retires the v1 one)', () => {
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

  it('an account gets its email code from accounts v2, never from /auth/otp', async () => {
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
      expect.objectContaining({
        otpId: 'code-1',
        encryptionTarget: 'target-1',
        texted: true,
      }),
    );
  });

  it('a text that didn’t go out leaves the emailed code an emailed one', async () => {
    mockAuth.user = { ...mockAuth.user, hasPhone: true };
    await renderSent();
    mockRequestV2Code.mockRejectedValueOnce(new V2CodeError('unavailable', 'x'));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Text me a code instead' }));
    });
    fireEvent.change(boxes()[0], { target: { value: '123456' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Verify' }));
    });
    expect(mockComplete.mock.lastCall![0]).not.toHaveProperty('texted');
  });

  it('a resend waits the 30 s accounts v2 asks for', async () => {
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

describe('a typed email (no account known yet)', () => {
  const renderV2 = async () => {
    mockAuth.user = { email: 'jun@example.com', subOrganizationId: '' };
    render(<OtpInput email="" />);
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
  };
  const typeCode = (code = '123456') =>
    fireEvent.change(boxes()[0], { target: { value: code } });

  it('with no sub-org, sends with requestV2Code and signs in with v2', async () => {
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
    ['invalid', /That code didn.t work/, true],
    ['locked', /That code didn.t work/, false],
    ['unavailable', /Couldn.t sign you in just now/, false],
  ] as const)(
    'a %s answer says %s (rejected boxes: %s)',
    async (kind, text, rejected) => {
      mockComplete.mockRejectedValue(new V2CodeError(kind, 'nope'));
      await renderV2();
      typeCode();
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Verify' }));
      });
      expect(await screen.findByText(text)).toBeInTheDocument();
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

  // A text the account has no phone for never arrives, and accounts v2
  // answers the same whether or not one went out.
  it.each([
    ['unknown, for a typed email', { subOrganizationId: '' }],
    ['unknown, for an account', {}],
    ['known to be none', { hasPhone: false }],
  ])('isn’t offered when the phone is %s', async (_, user) => {
    await renderWith(user);
    expect(textOption()).not.toBeInTheDocument();
    expect(screen.getByText('Enter the code we emailed you')).toBeInTheDocument();
  });

  it('an account known to have a phone is offered text, for an sms code', async () => {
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

  // A code sign-in sets the account it read, which doesn't say whether it has
  // a phone; if the sign-in then fails, the screen stays on the text.
  it('the text went to the account’s phone: no “if” once the phone is no longer known', async () => {
    await renderWith({ hasPhone: true });
    await act(async () => {
      fireEvent.click(textOption()!);
    });
    mockAuth.user = { email: 'jun@example.com', subOrganizationId: 'sub-jun' };
    mockComplete.mockRejectedValue(
      Object.assign(new Error('x'), { name: 'AccountNotDeployedError' }),
    );
    fireEvent.change(boxes()[0], { target: { value: '123456' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Verify' }));
    });
    await screen.findByRole('alert');
    expect(
      screen.getByText(/We texted a 6-digit code to the phone number on your account/),
    ).toBeInTheDocument();
    expect(
      screen.queryByText(/If your account has a phone number/),
    ).not.toBeInTheDocument();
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
    mockAuth.user = {
      email: 'jun@example.com',
      subOrganizationId: 'sub-jun',
      hasPhone: true,
    };
    render(<OtpInput email="" />);
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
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

  it('a text waits 60 s, on its own screen and from the email’s; an email still 30 s', async () => {
    mockAuth.user = {
      email: 'jun@example.com',
      subOrganizationId: 'sub-jun',
      hasPhone: true,
    };
    render(<OtpInput email="" />);
    const pass = (ms: number) => act(async () => void vi.advanceTimersByTime(ms));
    const press = (name: RegExp) =>
      act(async () => void fireEvent.click(screen.getByRole('button', { name })));
    const channels = () => mockRequestV2Code.mock.calls.map(([, via]) => via);
    await pass(1000);
    await press(/^Text me a code instead/);
    expect(resend()).toHaveTextContent(/60 s/);

    await pass(30_000);
    // Past the email's gap, not the text's: accounts would send no second text.
    await press(/^Send a new code/);
    expect(channels()).toEqual(['email', 'sms']);
    await press(/^Email me a code instead/);
    expect(channels()).toEqual(['email', 'sms', 'email']);
    expect(resend()).toHaveTextContent(/ 30 s/);

    await press(/^Text me a code instead · in 30 s/);
    expect(channels()).toHaveLength(3);
    await pass(30_000);
    await press(/^Text me a code instead$/);
    expect(channels()).toEqual(['email', 'sms', 'email', 'sms']);
    await pass(59_000);
    await press(/^Send a new code · in \d s/);
    expect(channels()).toHaveLength(4);
    // The clock on screen ticks once a second.
    await pass(2000);
    await press(/^Send a new code$/);
    expect(channels().at(-1)).toBe('sms');
    expect(channels()).toHaveLength(5);
  });
});

describe('"Use a passkey instead"', () => {
  const named = (name: string) => Object.assign(new Error(name), { name });
  const passkeyLink = () =>
    screen.queryByRole('button', { name: 'Use a passkey instead' });
  const renderTyped = async () => {
    mockAuth.user = { email: 'jun@example.com', subOrganizationId: '' };
    render(<OtpInput email="" />);
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
  };
  const SESSION = Promise.resolve({
    key: { privateKey: 'k', publicKey: 'p' },
    session: 'jwt',
  });

  beforeEach(() => {
    process.env.REACT_APP_TURNKEY_PARENT_ORG_ID = 'parent-org';
    Object.defineProperty(window, 'PublicKeyCredential', {
      configurable: true,
      value: function PublicKeyCredential() {},
    });
    mockStartPasskey.mockReturnValue({ picked: Promise.resolve(), session: SESSION });
    mockPasskeySignIn.mockResolvedValue({ email: 'jun@example.com' });
  });
  afterEach(() => {
    Reflect.deleteProperty(window, 'PublicKeyCredential');
    delete process.env.REACT_APP_TURNKEY_PARENT_ORG_ID;
  });

  it.each([
    ['a typed email', renderTyped],
    ['an account renewing its session', renderSent],
  ])('shows for %s', async (_, renderIt) => {
    await renderIt();
    expect(passkeyLink()).toBeInTheDocument();
  });

  it('shows in an app’s iframe too: the account may not be remembered there, and the iframe’s allow attribute decides if it works', async () => {
    mockIsEmbed.mockReturnValue(true);
    await renderTyped();
    expect(passkeyLink()).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(passkeyLink()!);
    });
    expect(mockStartPasskey).toHaveBeenCalledTimes(1);
    mockIsEmbed.mockReturnValue(false);
  });

  it('isn’t offered without passkey sign-in set up (no parent organization)', async () => {
    delete process.env.REACT_APP_TURNKEY_PARENT_ORG_ID;
    await renderTyped();
    expect(passkeyLink()).not.toBeInTheDocument();
  });

  it('signs in with a passkey for this email: one prompt, then the session, checked for the email', async () => {
    await renderTyped();
    await act(async () => {
      fireEvent.click(passkeyLink()!);
    });
    expect(mockStartPasskey).toHaveBeenCalledTimes(1);
    await waitFor(() =>
      expect(mockPasskeySignIn).toHaveBeenCalledWith(
        SESSION,
        { email: 'jun@example.com' },
        expect.any(AbortSignal),
      ),
    );
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('a missing-config error from the prompt isn’t reported again, and isn’t an unknown passkey', async () => {
    mockStartPasskey.mockImplementation(() => {
      throw named('PasskeyNotConfiguredError');
    });
    await renderTyped();
    await act(async () => {
      fireEvent.click(passkeyLink()!);
    });
    expect(captureException).not.toHaveBeenCalled();
    expect(
      screen.queryByText(/No DIMO account has this passkey/),
    ).not.toBeInTheDocument();
    expect(mockPasskeySignIn).not.toHaveBeenCalled();
  });

  it('a passkey for another account says so and stays on the code screen', async () => {
    mockPasskeySignIn.mockRejectedValue(named('PasskeyOtherAccountError'));
    await renderTyped();
    await act(async () => {
      fireEvent.click(passkeyLink()!);
    });
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(
      'That passkey is for another account. Use the code, or a passkey for jun@example.com.',
    );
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
      const closed = Promise.reject(new DOMException('closed', name));
      closed.catch(() => {});
      mockStartPasskey.mockReturnValue({ picked: closed, session: closed });
      await renderTyped();
      // Ready before the click, so the prompt opened inside it.
      await act(async () => {});
      await act(async () => {
        fireEvent.click(passkeyLink()!);
      });
      await waitFor(() => expect(mockStartPasskey).toHaveBeenCalled());
      await act(async () => {});
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(mockPasskeySignIn).not.toHaveBeenCalled();
      expect(captureException).not.toHaveBeenCalled();
    },
  );

  it('while the passkey attempt runs, shows it busy and doesn’t verify a code', async () => {
    let fail!: (error: unknown) => void;
    mockPasskeySignIn.mockReturnValue(
      new Promise((_, reject) => {
        fail = reject;
      }),
    );
    await renderTyped();
    fireEvent.change(boxes()[0], { target: { value: '123456' } });
    await act(async () => {
      fireEvent.click(passkeyLink()!);
    });
    await waitFor(() => expect(mockPasskeySignIn).toHaveBeenCalled());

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

    // Not one it knows: the code is usable again.
    await act(async () => fail(named('UnknownPasskeyError')));
    await screen.findByRole('alert');
    expect(screen.getByRole('button', { name: 'Verify' })).not.toHaveAttribute(
      'aria-disabled',
    );
    expect(passkeyLink()).not.toHaveAttribute('aria-busy');
  });

  it('while a code is being verified, the passkey link is inactive', async () => {
    mockComplete.mockReturnValue(new Promise(() => {}));
    await renderTyped();
    fireEvent.change(boxes()[0], { target: { value: '123456' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Verify' }));
    });
    expect(passkeyLink()).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(passkeyLink()!);
    await act(async () => {});
    expect(mockStartPasskey).not.toHaveBeenCalled();
  });

  it('isn’t offered while a phone number is held: only the code carries it to the account', async () => {
    const phoneProof = renderHook(() => usePhoneProof()).result.current;
    phoneProof.hold(phoneProof.start(), { phone: '+12125550199' } as never);
    await renderSent();
    expect(screen.queryByRole('button', { name: 'Use a passkey instead' })).toBeNull();
    phoneProof.drop();
  });

  it('with a phone number held, the way out is another email, which keeps the number', async () => {
    const phoneProof = renderHook(() => usePhoneProof()).result.current;
    phoneProof.hold(phoneProof.start(), { phone: '+12125550199' } as never);
    await renderSent();
    expect(screen.queryByRole('button', { name: 'Use another account' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Use another email' }));
    expect(mockSetUiState).toHaveBeenCalledWith(UiStates.PHONE_EMAIL, {
      setBack: true,
      removeCurrent: true,
    });
    expect(mockResetUser).not.toHaveBeenCalled();
    expect(phoneProof.held()).not.toBeNull();
    phoneProof.drop();
  });

  describe('a check that never answers', () => {
    const other = () => screen.getByRole('button', { name: 'Use another account' });
    const verifyForever = async () => {
      let fail!: (error: unknown) => void;
      mockComplete.mockReturnValue(new Promise((_, reject) => (fail = reject)));
      const view = render(<OtpInput email="" />);
      await act(async () => void vi.advanceTimersByTime(1000));
      fireEvent.paste(boxes()[0], { clipboardData: { getData: () => '481234' } });
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Verify' }));
      });
      return { ...view, fail };
    };

    it('gives Back and “Use another account” back after 15 s, and leaving ends the check', async () => {
      const { fail } = await verifyForever();
      await act(async () => void (await vi.advanceTimersByTimeAsync(14_000)));
      expect(other()).toHaveAttribute('aria-disabled', 'true');
      expect(mockSetBusy).toHaveBeenLastCalledWith(true);
      await act(async () => void (await vi.advanceTimersByTimeAsync(1_000)));
      expect(mockSetBusy).toHaveBeenLastCalledWith(false);
      expect(other()).not.toHaveAttribute('aria-disabled');
      // Still running, in case it answers: nothing else starts beside it.
      expect(
        screen.getByRole('button', { name: 'Use a passkey instead' }),
      ).toHaveAttribute('aria-disabled', 'true');
      expect(mockLeft.aborted).toBe(false);

      fireEvent.click(other());
      expect(mockLeft.aborted).toBe(true);
      expect(mockSetUiState).toHaveBeenCalledWith(UiStates.EMAIL_INPUT);
      await act(async () => fail(new DOMException('left', 'AbortError')));
      expect(screen.queryByRole('alert')).toBeNull();
      expect(mockReportOnce).not.toHaveBeenCalled();
    });

    it('Back, which takes the screen away, ends it too', async () => {
      const { unmount } = await verifyForever();
      unmount();
      expect(mockLeft.aborted).toBe(true);
    });
  });

  it('while a code is being verified, Back is hidden', async () => {
    let answer = () => {};
    mockComplete.mockReturnValue(
      new Promise<void>((resolve) => {
        answer = resolve;
      }),
    );
    await renderSent();
    fireEvent.paste(boxes()[0], { clipboardData: { getData: () => '481234' } });
    fireEvent.click(screen.getByRole('button', { name: 'Verify' }));
    expect(mockSetBusy).toHaveBeenLastCalledWith(true);
    await act(async () => answer());
    expect(mockSetBusy).toHaveBeenLastCalledWith(false);
  });

  it('while a code is being verified, no other account can start signing in', async () => {
    let fail!: (error: unknown) => void;
    mockComplete.mockReturnValue(
      new Promise((_, reject) => {
        fail = reject;
      }),
    );
    await renderTyped();
    fireEvent.change(boxes()[0], { target: { value: '123456' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Verify' }));
    });
    const other = () => screen.getByRole('button', { name: 'Use another account' });
    expect(other()).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(other());
    expect(mockResetUser).not.toHaveBeenCalled();
    await act(async () => fail(new V2CodeError('invalid', 'x')));
    expect(other()).not.toHaveAttribute('aria-disabled');
  });

  // The person is on the code screen already: the copy points at the code,
  // never at entering an email.
  it('says the passkey isn’t one it knows, and points at the code', async () => {
    mockPasskeySignIn.mockRejectedValue(named('UnknownPasskeyError'));
    await renderTyped();
    await act(async () => {
      fireEvent.click(passkeyLink()!);
    });
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(
      'That passkey isn’t one we know. Use the code we sent instead.',
    );
    expect(alert).not.toHaveTextContent(/email/i);
    expect(captureException).not.toHaveBeenCalled();
  });

  it.each([
    [
      'from the session',
      (refused: Error) => mockPasskeySignIn.mockRejectedValue(refused),
    ],
    [
      'from the prompt',
      (refused: Error) => {
        const rejected = Promise.reject(refused);
        rejected.catch(() => {});
        mockStartPasskey.mockReturnValue({ picked: rejected, session: rejected });
      },
    ],
  ])(
    'a passkey sign-in Turnkey refused (%s) says it couldn’t be used, and isn’t reported again',
    async (_, fail) => {
      fail(Object.assign(named('PasskeySignInRefusedError'), { status: 400 }));
      await renderTyped();
      await act(async () => {
        fireEvent.click(passkeyLink()!);
      });
      const alert = await screen.findByRole('alert');
      expect(alert).toHaveTextContent(
        'Couldn’t use your passkey. Try again, or use the code we sent.',
      );
      expect(alert).not.toHaveTextContent('That passkey isn’t one we know');
      expect(captureException).not.toHaveBeenCalled();
    },
  );

  // accounts' final 409 on /me: two accounts record the passkey's sub-org.
  it('an account only support can sign in says to contact DIMO support, reported where it was thrown', async () => {
    mockPasskeySignIn.mockRejectedValue(
      Object.assign(new Error('x'), { name: 'AccountNeedsSupportError' }),
    );
    await renderTyped();
    await act(async () => {
      fireEvent.click(passkeyLink()!);
    });
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(
      'We can’t sign you in or create an account with this email. Please contact DIMO support.',
    );
    expect(captureException).not.toHaveBeenCalled();
  });

  it('says the passkey couldn’t be used, points at the code, and reports it', async () => {
    const failure = new Error('Internal error');
    mockPasskeySignIn.mockRejectedValue(failure);
    await renderTyped();
    await act(async () => {
      fireEvent.click(passkeyLink()!);
    });
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(
      'Couldn’t use your passkey. Try again, or use the code we sent.',
    );
    expect(alert).not.toHaveTextContent(/email/i);
    expect(captureException).toHaveBeenCalledWith(failure);
  });
});
