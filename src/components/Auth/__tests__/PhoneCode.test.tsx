/* eslint-disable import/first -- vi.mock calls must precede the imports they mock */
import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';

const mockUi = {
  componentData: null as unknown,
  setBusy: vi.fn(),
  setComponentData: vi.fn(),
  setUiState: vi.fn(),
};
vi.mock('../../../context/UIManagerContext', () => ({ useUIManager: () => mockUi }));
const mockAuth = {
  completePhoneLogin: vi.fn(),
  openEmailForm: vi.fn(),
  resetUser: vi.fn(),
};
vi.mock('../../../context/AuthContext', () => ({ useAuthContext: () => mockAuth }));
const mockSend = vi.fn();
vi.mock('../../../services/v2/phoneCode', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../services/v2/phoneCode')>()),
  sendPhoneCode: (typed: string) => mockSend(typed),
}));
const mockReportOnce = vi.fn();
vi.mock('../../../utils/reportOnce', () => ({
  reportOnce: (...args: unknown[]) => mockReportOnce(...args),
}));

import { PhoneCode } from '../PhoneCode';
import { UiStates } from '../../../enums';
import { rememberSignInWith, signInWith } from '../../../services/accountStore';
import { AccountNeedsSupportError } from '../../../services/v2/codeSignIn';
import { PhoneCodeError } from '../../../services/v2/phoneCode';

const START = new Date('2026-12-24T12:00:00Z').getTime();
const SENT = {
  phone: '+12125550123',
  codeId: 'code-1',
  encryptionTarget: 'target-1',
  sentAt: START,
};

const boxes = () => screen.getAllByRole('textbox') as HTMLInputElement[];
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const pass = (ms: number) => act(async () => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, now: START });
  localStorage.clear();
  mockUi.componentData = { phoneCode: { ...SENT, typed: '212 555 0123', flow: 7 } };
});
afterEach(() => vi.useRealTimers());

const enter = (code = '481234') =>
  fireEvent.paste(boxes()[0], { clipboardData: { getData: () => code } });
const verify = async () => {
  await act(async () => {
    fireEvent.click(button('Verify'));
  });
};
/** Verify answered with this failure. */
const verifyFails = async (error: unknown) => {
  mockAuth.completePhoneLogin.mockRejectedValueOnce(error);
  enter();
  await verify();
};
const wrong = () => new PhoneCodeError('code', 401);

it('names the number, and has autocomplete one-time-code', () => {
  render(<PhoneCode />);
  expect(
    screen.getByRole('heading', { name: 'Enter the code we texted you' }),
  ).toBeInTheDocument();
  expect(
    screen.getByText(
      'We sent a 6-digit code to (212) 555\u20110123. It expires in 5 minutes.',
    ),
  ).toBeInTheDocument();
  expect(boxes()).toHaveLength(6);
  expect(boxes()[0]).toHaveAttribute('autocomplete', 'one-time-code');
  boxes().forEach((box) => expect(box).toHaveAttribute('inputmode', 'numeric'));
});

it('signs in with the code, hiding Back meanwhile', async () => {
  let done = () => {};
  mockAuth.completePhoneLogin.mockReturnValue(
    new Promise<void>((resolve) => {
      done = resolve;
    }),
  );
  render(<PhoneCode />);
  expect(button('Verify')).toHaveAttribute('aria-disabled', 'true');
  enter();
  await verify();
  expect(mockAuth.completePhoneLogin.mock.calls).toEqual([
    [
      {
        phone: '+12125550123',
        codeId: 'code-1',
        code: '481234',
        encryptionTarget: 'target-1',
        flow: 7,
      },
      expect.any(AbortSignal),
    ],
  ]);
  expect(mockUi.setBusy.mock.calls).toEqual([[true]]);
  // Leaving now would sign in on another screen.
  for (const name of ['Use another number', 'Use email instead']) {
    expect(button(name)).toHaveAttribute('aria-disabled', 'true');
  }
  await act(async () => done());
  expect(mockUi.setBusy.mock.calls).toEqual([[true], [false]]);
});

it('Enter in a box verifies, once', async () => {
  mockAuth.completePhoneLogin.mockReturnValue(new Promise(() => {}));
  render(<PhoneCode />);
  enter('48');
  fireEvent.keyDown(boxes()[1], { key: 'Enter' });
  expect(mockAuth.completePhoneLogin).not.toHaveBeenCalled();
  enter();
  fireEvent.keyDown(boxes()[5], { key: 'Enter' });
  fireEvent.keyDown(boxes()[5], { key: 'Enter' });
  expect(mockAuth.completePhoneLogin).toHaveBeenCalledTimes(1);
});

describe('a check that never ends', () => {
  const links = ['Use another number', 'Use email instead'];
  const signal = (call = 0) =>
    mockAuth.completePhoneLogin.mock.calls[call][1] as AbortSignal;
  beforeEach(() => {
    mockAuth.completePhoneLogin.mockReturnValue(new Promise(() => {}));
  });

  it.each(links)(
    'after 15 s Back and the links return, and “%s” ends it',
    async (name) => {
      const { unmount } = render(<PhoneCode />);
      enter();
      await verify();
      await pass(14_000);
      expect(mockUi.setBusy.mock.calls).toEqual([[true]]);
      expect(button(name)).toHaveAttribute('aria-disabled', 'true');
      await pass(1_000);
      expect(mockUi.setBusy.mock.lastCall).toEqual([false]);
      for (const link of links) expect(button(link)).not.toHaveAttribute('aria-disabled');
      expect(signal().aborted).toBe(false);
      fireEvent.click(button(name));
      // The next screen takes this one's place.
      unmount();
      expect(signal().aborted).toBe(true);
    },
  );

  it('a new code ends it: the old answer changes nothing', async () => {
    let fail = (_: unknown) => {};
    mockAuth.completePhoneLogin.mockReturnValueOnce(
      new Promise((_, reject) => {
        fail = reject;
      }),
    );
    mockSend.mockResolvedValue({ ...SENT, codeId: 'code-2', sentAt: START + 60_000 });
    render(<PhoneCode />);
    enter();
    await verify();
    await pass(60_000);
    await act(async () => {
      fireEvent.click(button('Send a new code'));
    });
    expect(signal().aborted).toBe(true);
    enter('111111');
    await verify();
    await act(async () => fail(wrong()));
    expect(screen.queryByRole('alert')).toBeNull();
    // The new one is still being checked.
    expect(button('Verifying…')).toBeInTheDocument();
    expect(signal(1).aborted).toBe(false);
    expect(mockReportOnce).not.toHaveBeenCalled();
  });
});

describe('each state is announced', () => {
  const alert = () => screen.getByRole('alert');

  it('wrong: the boxes are marked, and typing takes it away', async () => {
    render(<PhoneCode />);
    await verifyFails(wrong());
    expect(alert()).toHaveTextContent(
      /^That code didn’t work\. Check it and try again\.$/,
    );
    boxes().forEach((box) => expect(box).toHaveAttribute('aria-invalid', 'true'));
    expect(mockReportOnce).not.toHaveBeenCalled();

    fireEvent.change(boxes()[0], { target: { value: '9' } });
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('used: after the third wrong try only a new code helps', async () => {
    render(<PhoneCode />);
    await verifyFails(wrong());
    await verifyFails(wrong());
    await verifyFails(wrong());
    const used = 'That code didn’t work three times.Send a new code to keep going.';
    expect(alert()).toHaveTextContent(used);
    // Typing changes nothing: no fourth try goes out.
    enter('111111');
    expect(alert()).toHaveTextContent(used);
    expect(button('Verify')).toHaveAttribute('aria-disabled', 'true');
    fireEvent.keyDown(boxes()[5], { key: 'Enter' });
    expect(mockAuth.completePhoneLogin).toHaveBeenCalledTimes(3);

    mockSend.mockResolvedValue({ ...SENT, codeId: 'code-2', sentAt: START + 61_000 });
    await pass(61_000);
    await act(async () => {
      fireEvent.click(button('Send a new code'));
    });
    expect(screen.queryByRole('alert')).toBeNull();
    enter();
    expect(button('Verify')).not.toHaveAttribute('aria-disabled');
  });

  it('locked, with how long', async () => {
    render(<PhoneCode />);
    await verifyFails(new PhoneCodeError('locked', 429, 700));
    expect(alert()).toHaveTextContent(
      'Too many tries. Try again in 12 minutes.Or sign in with your email.',
    );
    expect(boxes()[0]).not.toHaveAttribute('aria-invalid');
  });

  it('nosend: a new code the number can’t get', async () => {
    mockSend.mockRejectedValue(new PhoneCodeError('refused', 400));
    render(<PhoneCode />);
    await pass(60_000);
    await act(async () => {
      fireEvent.click(button('Send a new code'));
    });
    expect(alert()).toHaveTextContent(
      'We couldn’t text this number.Landlines and some internet numbers don’t get texts. Use your email instead.',
    );
    expect(screen.queryByText('A new code is on its way.')).toBeNull();
  });

  it.each([
    ['the number’s sign-in', new PhoneCodeError('support', 409)],
    ['reading the account', new AccountNeedsSupportError()],
  ])('support, from %s: only DIMO support can help', async (_, error) => {
    render(<PhoneCode />);
    await verifyFails(error);
    expect(alert()).toHaveTextContent(
      'We can’t sign you in with this number.Contact DIMO support so we can fix it.',
    );
    expect(screen.queryAllByRole('textbox')).toEqual([]);
    expect(screen.queryAllByRole('button')).toEqual([]);
    expect(screen.getByRole('link', { name: 'Contact support' })).toHaveAttribute(
      'href',
      'mailto:support@dimo.org',
    );
  });

  it('support: focus moves from where Verify was to what happened', async () => {
    render(<PhoneCode />);
    button('Verify').focus();
    await verifyFails(new PhoneCodeError('support', 409));
    expect(document.activeElement).toHaveTextContent(
      'We can’t sign you in with this number.Contact DIMO support so we can fix it.',
    );
    expect(document.activeElement).not.toBe(document.body);
  });

  it('a new code that was asked for too often says so, as the number’s form does', async () => {
    mockSend.mockRejectedValue(new PhoneCodeError('locked', 429, 700));
    render(<PhoneCode />);
    await pass(60_000);
    await act(async () => {
      fireEvent.click(button('Send a new code'));
    });
    expect(alert()).toHaveTextContent(
      'Too many codes for this number.Try again in 12 minutes, or use your email.',
    );
  });

  it('an outage blames nothing on the code, and Verify tries it again', async () => {
    render(<PhoneCode />);
    await verifyFails(new PhoneCodeError('unavailable', 503));
    expect(alert()).toHaveTextContent('Couldn’t sign you in just now. Try again.');
    expect(boxes()[0]).not.toHaveAttribute('aria-invalid');
    expect(button('Verify')).not.toHaveAttribute('aria-disabled');
  });

  it('an account that couldn’t be deployed isn’t ready, and is reported with no detail', async () => {
    render(<PhoneCode />);
    await verifyFails(
      Object.assign(new Error('jun@x.co'), { name: 'AccountNotDeployedError' }),
    );
    expect(alert()).toHaveTextContent('Your account isn’t ready yet. Try again.');
    expect(mockReportOnce.mock.calls).toEqual([['Phone sign-in failed', undefined]]);
  });
});

describe('a new code', () => {
  it('waits 60 seconds, then goes to the same number and starts over', async () => {
    mockSend.mockResolvedValue({
      ...SENT,
      codeId: 'code-2',
      encryptionTarget: 'target-2',
      sentAt: START + 60_000,
    });
    render(<PhoneCode />);
    expect(button('Send a new code · in 60 s')).toHaveAttribute('aria-disabled', 'true');
    await pass(59_000);
    expect(button('Send a new code · in 1 s')).toBeInTheDocument();
    await pass(1_000);
    enter('111111');
    await act(async () => {
      fireEvent.click(button('Send a new code'));
    });
    expect(mockSend.mock.calls).toEqual([['+12125550123']]);
    expect(screen.getByRole('status')).toHaveTextContent('A new code is on its way.');
    expect(boxes().map((box) => box.value)).toEqual(Array(6).fill(''));
    expect(button('Send a new code · in 60 s')).toBeInTheDocument();

    enter();
    await verify();
    expect(mockAuth.completePhoneLogin).toHaveBeenCalledWith(
      expect.objectContaining({
        codeId: 'code-2',
        encryptionTarget: 'target-2',
        flow: 7,
      }),
      expect.any(AbortSignal),
    );
  });

  it('while it is on its way the old one can’t be tried, so it takes none of the new one’s tries', async () => {
    let answer = (_sent: typeof SENT) => {};
    mockSend.mockReturnValue(
      new Promise<typeof SENT>((resolve) => {
        answer = resolve;
      }),
    );
    render(<PhoneCode />);
    enter('111111');
    await pass(60_000);
    await act(async () => {
      fireEvent.click(button('Send a new code'));
    });
    expect(button('Verify')).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(button('Verify'));
    fireEvent.keyDown(boxes()[5], { key: 'Enter' });
    expect(mockAuth.completePhoneLogin).not.toHaveBeenCalled();

    await act(async () => answer({ ...SENT, codeId: 'code-2', sentAt: START + 60_000 }));
    // All three tries are the new code's.
    await verifyFails(wrong());
    await verifyFails(wrong());
    expect(screen.getByRole('alert')).toHaveTextContent('That code didn’t work.');
    expect(button('Verify')).not.toHaveAttribute('aria-disabled');
  });
});

it('Use another number goes back to the number, to correct it, forgetting who was signing in', () => {
  render(<PhoneCode />);
  fireEvent.click(button('Use another number'));
  expect(mockAuth.resetUser).toHaveBeenCalled();
  // resetUser forgets the number; this keeps it.
  expect(mockUi.setComponentData).toHaveBeenCalledWith(mockUi.componentData);
  expect(mockUi.setComponentData.mock.invocationCallOrder[0]).toBeGreaterThan(
    mockAuth.resetUser.mock.invocationCallOrder[0],
  );
  expect(mockUi.setUiState).toHaveBeenCalledWith(UiStates.PHONE_INPUT);
});

it('Use email instead opens the email form, and this browser opens on it next time', () => {
  rememberSignInWith('phone');
  render(<PhoneCode />);
  fireEvent.click(button('Use email instead'));
  expect(mockAuth.openEmailForm).toHaveBeenCalled();
  expect(signInWith()).toBe('email');
});

it('without a code on its way, goes to the number instead of showing nothing', async () => {
  mockUi.componentData = null;
  render(<PhoneCode />);
  await waitFor(() =>
    expect(mockUi.setUiState).toHaveBeenCalledWith(UiStates.PHONE_INPUT),
  );
});
