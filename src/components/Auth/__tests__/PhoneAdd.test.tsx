/* eslint-disable import/first -- vi.mock calls must precede the imports they mock */
import React from 'react';
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import type { PhoneCodeProof } from '@dimo-network/transactions/accounts';

const mockSend = vi.fn();
const mockProve = vi.fn();
vi.mock('../../../services/v2/phoneCode', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../services/v2/phoneCode')>()),
  sendPhoneCode: (...args: unknown[]) => mockSend(...args),
  provePhone: (args: unknown) => mockProve(args),
}));
const mockSnooze = vi.fn();
vi.mock('../../../services/accountStore', () => ({
  snoozePhoneOffer: (...a: unknown[]) => mockSnooze(...a),
}));
let mockSession: string | null = 'their-jwt';
vi.mock('../../../services/sessionStamper', () => ({ getSessionJwt: () => mockSession }));
const mockUi = { setBusy: vi.fn() };
vi.mock('../../../context/UIManagerContext', () => ({ useUIManager: () => mockUi }));
vi.mock('../../../context/AuthContext', () => ({
  useAuthContext: () => ({ user: { subOrganizationId: 'sub-jun' } }),
}));
const mockReportOnce = vi.fn();
vi.mock('../../../utils/reportOnce', () => ({
  reportOnce: (...args: unknown[]) => mockReportOnce(...args),
}));
const mockFinish = vi.fn();
// What adds the number once it is proven (its own test).
vi.mock('../PhoneFinish', () => ({
  PhoneFinish: (props: Record<string, () => void>) => {
    mockFinish(props);
    return (
      <>
        <button onClick={props.onDone}>finish</button>
        <button onClick={props.onNotNow}>finish: not now</button>
      </>
    );
  },
}));

import { PhoneAdd } from '../PhoneAdd';
import { usePhoneProof } from '../../../hooks/usePhoneProof';
import { PhoneCodeError } from '../../../services/v2/phoneCode';

const PHONE = '+12125550123';
const PROOF = { phone: PHONE } as PhoneCodeProof;
const phoneProof = () => renderHook(() => usePhoneProof()).result.current;
const onDone = vi.fn();
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const click = async (name: string | RegExp) => {
  await act(async () => {
    fireEvent.click(button(name));
  });
};
const numberField = () => screen.getByLabelText('Phone number');
const typeNumber = (value = '(212) 555-0123') =>
  fireEvent.change(numberField(), { target: { value } });
const enterCode = async (code = '654321') => {
  fireEvent.paste(screen.getAllByRole('textbox')[0], {
    clipboardData: { getData: () => code },
  });
  await click('Verify');
};
const sent = (codeId = 'code-1') => ({
  phone: PHONE,
  codeId,
  encryptionTarget: 'target-1',
  sentAt: Date.now(),
});
const toCode = async () => {
  render(<PhoneAdd onDone={onDone} />);
  typeNumber();
  await click('Text me a code');
};

beforeEach(() => {
  mockSession = 'their-jwt';
  mockSend.mockImplementation(async () => sent());
  mockProve.mockResolvedValue(PROOF);
});
afterEach(() => {
  vi.useRealTimers();
  phoneProof().drop();
});

it('says why, and asks for a number as the sign-in screen does', () => {
  render(<PhoneAdd onDone={onDone} />);
  expect(screen.getByRole('heading', { name: 'Add a phone number' })).toBeInTheDocument();
  expect(
    screen.getByText(
      'Sign in with a code by text message when you don’t have your email at hand.',
    ),
  ).toBeInTheDocument();
  expect(screen.getByText('+1')).toBeInTheDocument();
  expect(numberField()).toHaveAttribute('autocomplete', 'tel-national');
  // Nothing to swap to: the person is signed in.
  expect(screen.queryByRole('button', { name: 'Use email' })).toBeNull();
});

it('texts the number as the person signed in, and adds it only once its code is right', async () => {
  await toCode();
  expect(mockSend).toHaveBeenCalledWith('(212) 555-0123', 'their-jwt');
  expect(
    screen.getByText(
      'We sent a 6-digit code to (212) 555-0123. It expires in 5 minutes.',
    ),
  ).toBeInTheDocument();
  expect(screen.queryByText('finish')).toBeNull();

  await enterCode();
  expect(mockProve).toHaveBeenCalledWith({
    phone: PHONE,
    codeId: 'code-1',
    code: '654321',
    encryptionTarget: 'target-1',
  });
  expect(phoneProof().held()).toBe(PROOF);
  await click('finish');
  expect(onDone).toHaveBeenCalledTimes(1);
  expect(mockSnooze).not.toHaveBeenCalled();
});

it.each([
  ['number', 'Enter a 10-digit US or Canada number.'],
  ['country', 'We can’t text numbers in this country yet. Use your email instead.'],
] as const)('says on the field that the number is wrong: %s', async (kind, text) => {
  mockSend.mockRejectedValue(new PhoneCodeError(kind));
  await toCode();
  expect(screen.getByRole('alert')).toHaveTextContent(text);
  expect(numberField()).toHaveAttribute('aria-invalid', 'true');
});

it.each([
  ['off', undefined, 'We can’t text codes right now.You can add a number later.'],
  ['locked', 700, 'Too many tries. Try again in 12 minutes.You can add a number later.'],
] as const)('texting is %s: it can wait', async (kind, retry, text) => {
  mockSend.mockRejectedValue(new PhoneCodeError(kind, undefined, retry));
  await toCode();
  expect(screen.getByRole('alert')).toHaveTextContent(text);
  expect(numberField()).toHaveValue('(212) 555-0123');
});

it('a wrong code can be tried three times, then a new one is needed', async () => {
  mockProve.mockRejectedValue(new PhoneCodeError('code', 401));
  await toCode();
  await enterCode('111111');
  expect(screen.getByRole('alert')).toHaveTextContent(
    'That code didn’t work. Check it and try again.',
  );
  await enterCode('222222');
  await enterCode('333333');
  expect(screen.getByRole('alert')).toHaveTextContent(
    'That code didn’t work three times.Send a new code to keep going.',
  );
  expect(button('Verify')).toHaveAttribute('aria-disabled', 'true');
  expect(phoneProof().held()).toBeNull();
});

it('an outage at the code says it couldn’t add the number, and the same code can be tried again', async () => {
  mockProve.mockRejectedValueOnce(new PhoneCodeError('unavailable', 503));
  await toCode();
  await enterCode();
  expect(screen.getByRole('alert')).toHaveTextContent(
    'Couldn’t add your phone number. Try again.',
  );
  await click('Verify');
  expect(button('finish')).toBeInTheDocument();
});

it('too many tries say how long to wait, and that it can wait', async () => {
  mockProve.mockRejectedValue(new PhoneCodeError('locked', 429, 700));
  await toCode();
  await enterCode();
  expect(screen.getByRole('alert')).toHaveTextContent(
    'Too many tries. Try again in 12 minutes.You can add a number later.',
  );
});

it('a new code waits 60 seconds, and is proven as itself', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  await toCode();
  expect(button(/^Send a new code · in \d+ s$/)).toHaveAttribute('aria-disabled', 'true');
  await act(async () => vi.advanceTimersByTimeAsync(61_000));
  mockSend.mockImplementation(async () => sent('code-2'));
  await click('Send a new code');
  expect(mockSend).toHaveBeenLastCalledWith(PHONE, 'their-jwt');
  expect(screen.getByRole('status')).toHaveTextContent('A new code is on its way.');
  await enterCode();
  expect(mockProve).toHaveBeenCalledWith(expect.objectContaining({ codeId: 'code-2' }));
});

it('“Use another number” keeps what was typed, to correct', async () => {
  await toCode();
  await click('Use another number');
  expect(numberField()).toHaveValue('(212) 555-0123');
});

it.each([
  ['at the number', async () => void render(<PhoneAdd onDone={onDone} />), 'Not now'],
  ['at the code', toCode, 'Not now'],
  [
    'once it is proven',
    async () => {
      await toCode();
      await enterCode();
    },
    'finish: not now',
  ],
])('“Not now” %s goes on, and snoozes the offer', async (_, reach, name) => {
  await reach();
  await click(name);
  expect(mockSnooze).toHaveBeenCalledWith('sub-jun');
  expect(onDone).toHaveBeenCalledTimes(1);
});

it('a code that turns out right after “Not now” proves nothing', async () => {
  let answer = (_: unknown) => {};
  mockProve.mockReturnValue(new Promise((resolve) => (answer = resolve)));
  await toCode();
  await enterCode();
  await click('Not now');
  await act(async () => answer(PROOF));
  expect(phoneProof().held()).toBeNull();
  expect(onDone).toHaveBeenCalledTimes(1);
});

it('a check left for another number proves nothing, even once that one is texted', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  let answer = (_: unknown) => {};
  mockProve.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
  await toCode();
  await enterCode();
  await act(async () => vi.advanceTimersByTimeAsync(15_000));
  await click('Use another number');
  typeNumber('(212) 555-0188');
  await click('Text me a code');
  await act(async () => answer(PROOF));
  expect(phoneProof().held()).toBeNull();
  expect(screen.queryByText('finish')).toBeNull();
  expect(mockReportOnce).not.toHaveBeenCalled();
});

describe('a session that ended while the offer was open', () => {
  const later = async () => {
    expect(
      screen.getByRole('heading', { name: 'We couldn’t add your number' }),
    ).toBeInTheDocument();
    expect(screen.getByText('You can add a number later.')).toBeInTheDocument();
    expect(screen.getAllByRole('button')).toEqual([button('Continue')]);
    await click('Continue');
    expect(onDone).toHaveBeenCalledTimes(1);
    // They didn't say no.
    expect(mockSnooze).not.toHaveBeenCalled();
  };

  it('texts nothing, and says the number can be added later', async () => {
    mockSession = null;
    await toCode();
    expect(mockSend).not.toHaveBeenCalled();
    await later();
  });

  it('nor a second text, once the first is out', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await toCode();
    await act(async () => vi.advanceTimersByTimeAsync(61_000));
    mockSession = null;
    await click('Send a new code');
    expect(mockSend).toHaveBeenCalledTimes(1);
    await later();
  });

  it('on its own page leads to where it can be opened again', async () => {
    const onSignedOut = vi.fn();
    render(<PhoneAdd onDone={onDone} onSignedOut={onSignedOut} />);
    mockSession = null;
    typeNumber();
    await click('Text me a code');
    expect(mockSend).not.toHaveBeenCalled();
    expect(onSignedOut).toHaveBeenCalledTimes(1);
  });
});

describe('with a number', () => {
  it('starts at the code step and texts it, once', async () => {
    await act(async () => {
      render(
        <React.StrictMode>
          <PhoneAdd phone={PHONE} onDone={onDone} />
        </React.StrictMode>,
      );
    });
    expect(
      screen.getByRole('heading', { name: 'Enter the code we texted you' }),
    ).toBeInTheDocument();
    expect(mockSend.mock.calls).toEqual([[PHONE, 'their-jwt']]);
    // The first text is no “new” one.
    expect(screen.queryByText('A new code is on its way.')).toBeNull();
    await enterCode();
    expect(phoneProof().held()).toBe(PROOF);
  });

  it('says so when no text went out, and can be asked again', async () => {
    mockSend.mockRejectedValueOnce(new PhoneCodeError('locked', 429, 40));
    await act(async () => {
      render(<PhoneAdd phone={PHONE} onDone={onDone} />);
    });
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Too many tries. Try again in 1 minute.You can add a number later.',
    );
    expect(screen.queryByText(/We sent a 6-digit code/)).toBeNull();
    expect(button('Verify')).toHaveAttribute('aria-disabled', 'true');
    await click('Send a new code');
    expect(screen.getByText(/We sent a 6-digit code/)).toBeInTheDocument();
  });

  it('“Use another number” starts from this one', async () => {
    await act(async () => {
      render(<PhoneAdd phone={PHONE} onDone={onDone} />);
    });
    await click('Use another number');
    expect(numberField()).toHaveValue('(212) 555-0123');
  });
});

it('Not now sits full width under the main button, as on the passkey offer', () => {
  render(<PhoneAdd onDone={onDone} />);
  const notNow = button('Not now');
  expect(notNow.className).toContain('w-full');
  // The buttons share a row inside the bar; the bar stacks that row
  // ([&>div]:flex-col), as the passkey offer's does.
  const row = notNow.parentElement!;
  expect(row).toContainElement(button('Text me a code'));
  expect(row.parentElement!.className).toContain('[&>div]:flex-col');
});

it('the person asked to add it, and may be changing one', async () => {
  const onSignedOut = vi.fn();
  render(<PhoneAdd replace onDone={onDone} onSignedOut={onSignedOut} />);
  typeNumber();
  await click('Text me a code');
  await enterCode();
  expect(mockFinish.mock.lastCall![0]).toMatchObject({
    asked: true,
    replace: true,
    onSignedOut,
  });
});

it('asked for on its own page, “Not now” snoozes no offer', async () => {
  const onNotNow = vi.fn();
  render(<PhoneAdd onDone={onDone} onNotNow={onNotNow} />);
  await click('Not now');
  expect(onNotNow).toHaveBeenCalledTimes(1);
  expect(onDone).not.toHaveBeenCalled();
  expect(mockSnooze).not.toHaveBeenCalled();
});
