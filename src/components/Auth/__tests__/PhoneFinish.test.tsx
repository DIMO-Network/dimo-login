/* eslint-disable import/first -- vi.mock calls must precede the imports they mock */
import React, { StrictMode } from 'react';
import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import type { PhoneCodeProof } from '@dimo-network/transactions/accounts';

const mockAttach = vi.fn();
vi.mock('../../../hooks/useAccountPhone', () => ({
  useAccountPhone: () => ({
    attach: (...args: unknown[]) => mockAttach(...args),
    detach: vi.fn(),
  }),
}));
const mockUi = { setBusy: vi.fn() };
vi.mock('../../../context/UIManagerContext', () => ({ useUIManager: () => mockUi }));
const mockForget = vi.fn();
vi.mock('../../../context/AuthContext', () => ({
  useAuthContext: () => ({ forgetPhone: mockForget }),
}));
let mockSession: string | null = 'their-jwt';
vi.mock('../../../services/sessionStamper', () => ({ getSessionJwt: () => mockSession }));
const mockConsent = vi.fn();
const mockSetConsent = vi.fn();
vi.mock('../../../services/smsConsentService', () => ({
  smsConsent: () => mockConsent(),
  setSmsConsent: (on: boolean) => mockSetConsent(on),
}));
const mockSend = vi.fn();
const mockProve = vi.fn();
vi.mock('../../../services/v2/phoneCode', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../services/v2/phoneCode')>()),
  sendPhoneCode: (...args: unknown[]) => mockSend(...args),
  provePhone: (args: unknown) => mockProve(args),
}));

import { PhoneFinish } from '../PhoneFinish';
import { usePhoneProof } from '../../../hooks/usePhoneProof';

const PHONE = '+12125550123';
const PROOF = { phone: PHONE, codeId: 'code-1' } as PhoneCodeProof;
const phoneProof = () => renderHook(() => usePhoneProof()).result.current;
const onDone = vi.fn();
const button = (name: string) => screen.findByRole('button', { name });
const click = async (name: string) => {
  const found = await button(name);
  await act(async () => {
    fireEvent.click(found);
  });
};
const heading = (name: string) => screen.findByRole('heading', { name });
const box = () => screen.queryByRole('checkbox');
const open = async () => {
  await act(async () => {
    render(<PhoneFinish onDone={onDone} />);
  });
};
const enterCode = async () => {
  fireEvent.paste(screen.getAllByRole('textbox')[0], {
    clipboardData: { getData: () => '481234' },
  });
  await click('Verify');
};

beforeEach(() => {
  mockSession = 'their-jwt';
  const { start, hold, drop } = phoneProof();
  hold(start(), PROOF);
  // As AuthContext does.
  mockForget.mockImplementation(drop);
  mockAttach.mockResolvedValue({ kind: 'added', hasPhone: true });
  mockConsent.mockResolvedValue({ state: 'off', canAsk: true });
});
afterEach(() => {
  vi.useRealTimers();
  phoneProof().drop();
});

it('adds the number held, says so, and lets the proof go at once', async () => {
  await open();
  await heading('Phone number added');
  expect(
    screen.getByText('You can now sign in with (212) 555\u20110123.'),
  ).toBeInTheDocument();
  expect(mockAttach.mock.calls).toEqual([[PROOF, {}]]);
  expect(phoneProof().held()).toBeNull();
  expect(onDone).not.toHaveBeenCalled();
  await click('Continue');
  expect(onDone).toHaveBeenCalledTimes(1);
});

it('with nothing to add, goes on', async () => {
  phoneProof().drop();
  await open();
  expect(mockAttach).not.toHaveBeenCalled();
  expect(onDone).toHaveBeenCalledTimes(1);
});

it('says it is adding the number while it is, and hides Back', async () => {
  mockAttach.mockReturnValue(new Promise(() => {}));
  await open();
  expect(screen.getByRole('status')).toHaveTextContent('Adding your phone number…');
  expect(mockUi.setBusy).toHaveBeenLastCalledWith(true);
});

it('shows one result when React runs the effect twice', async () => {
  await act(async () => {
    render(
      <StrictMode>
        <PhoneFinish onDone={onDone} />
      </StrictMode>,
    );
  });
  await heading('Phone number added');
  expect(mockConsent).toHaveBeenCalledTimes(1);
  expect(onDone).not.toHaveBeenCalled();
});

describe('texts about the person’s vehicles', () => {
  it('asks with the approved words, DIMO’s own documents and the box unticked', async () => {
    await open();
    await heading('Phone number added');
    expect(
      screen.getByRole('checkbox', { name: 'Text me about my vehicles' }),
    ).not.toBeChecked();
    expect(box()).toHaveAccessibleDescription(
      'I agree to receive text messages from DIMO about my vehicles and my AI assistant conversations at this number. Message frequency varies. Msg & data rates may apply. Reply STOP to opt out, HELP for help. Consent is not a condition of purchase. See our Terms of Service and Privacy Policy.',
    );
    const link = (name: string) => screen.getByRole('link', { name });
    expect(link('Terms of Service')).toHaveAttribute('href', 'https://dimo.org/terms');
    expect(link('Privacy Policy')).toHaveAttribute('href', 'https://dimo.org/privacy');
  });

  it('Continue with the box unticked saves nothing', async () => {
    await open();
    await click('Continue');
    expect(mockSetConsent).not.toHaveBeenCalled();
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('a ticked box is saved, once, before going on', async () => {
    let saved = (_: unknown) => {};
    mockSetConsent.mockReturnValue(new Promise((resolve) => (saved = resolve)));
    await open();
    fireEvent.click(await screen.findByRole('checkbox'));
    const go = await button('Continue');
    fireEvent.click(go);
    fireEvent.click(go);
    expect(mockSetConsent.mock.calls).toEqual([[true]]);
    expect(onDone).not.toHaveBeenCalled();
    await act(async () => saved({ state: 'on', canAsk: true }));
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['fails', () => mockSetConsent.mockRejectedValue(new Error('503'))],
    [
      'finds no number',
      () => mockSetConsent.mockResolvedValue({ state: 'no_number', canAsk: true }),
    ],
  ])(
    'says the choice isn’t saved when that %s, and goes on at the next Continue',
    async (_, fail) => {
      fail();
      await open();
      fireEvent.click(await screen.findByRole('checkbox'));
      await click('Continue');
      expect(onDone).not.toHaveBeenCalled();
      expect(screen.getByRole('alert')).toHaveTextContent(
        'We couldn’t save your choice about texts. You can turn them on later in the DIMO app.',
      );
      // The number is still on the account.
      expect(
        screen.getByRole('heading', { name: 'Phone number added' }),
      ).toBeInTheDocument();
      await click('Continue');
      expect(mockSetConsent).toHaveBeenCalledTimes(1);
      expect(onDone).toHaveBeenCalledTimes(1);
    },
  );

  it('a ticked box can be sent again after a failure', async () => {
    mockSetConsent.mockRejectedValueOnce(new Error('503'));
    mockSetConsent.mockResolvedValueOnce({ state: 'on', canAsk: true });
    await open();
    fireEvent.click(await screen.findByRole('checkbox'));
    await click('Continue');
    expect(box()).not.toBeChecked();
    fireEvent.click(box()!);
    await click('Continue');
    expect(mockSetConsent).toHaveBeenCalledTimes(2);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('someone who agreed before for this number sees that texts are on, and no box', async () => {
    mockConsent.mockResolvedValue({ state: 'on', canAsk: true });
    await open();
    expect(
      await screen.findByText(
        'Vehicle updates by text are on for (212) 555\u20110123. You can turn them off in settings.',
      ),
    ).toBeInTheDocument();
    expect(box()).toBeNull();
  });

  const STOPPED =
    'Vehicle updates are off for this number because it replied STOP. To turn them back on, text START to (248) 218-9490.';

  it('a number that replied STOP is told how to undo it, and not asked', async () => {
    mockConsent.mockResolvedValue({ state: 'stopped', canAsk: true });
    await open();
    expect(await screen.findByText(STOPPED)).toBeInTheDocument();
    expect(box()).toBeNull();
  });

  it('nor when it replied STOP while the question was on screen', async () => {
    mockSetConsent.mockResolvedValue({ state: 'stopped', canAsk: true });
    await open();
    fireEvent.click(await screen.findByRole('checkbox'));
    await click('Continue');
    expect(await screen.findByText(STOPPED)).toBeInTheDocument();
    expect(box()).toBeNull();
    await click('Continue');
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['Login may not ask', { state: 'off', canAsk: false }],
    ['nobody can tell (the backend is down)', null],
    ['the backend knows of no number', { state: 'no_number', canAsk: true }],
  ])('asks nothing when %s', async (_, consent) => {
    mockConsent.mockResolvedValue(consent);
    await open();
    await heading('Phone number added');
    expect(box()).toBeNull();
    await click('Continue');
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('doesn’t wait long to know', async () => {
    vi.useFakeTimers();
    mockConsent.mockReturnValue(new Promise(() => {}));
    await open();
    expect(screen.queryByRole('heading')).toBeNull();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(4_000);
    });
    expect(
      screen.getByRole('heading', { name: 'Phone number added' }),
    ).toBeInTheDocument();
    expect(box()).toBeNull();
  });
});

describe('the account has another number', () => {
  beforeEach(() => {
    mockAttach.mockResolvedValueOnce({ kind: 'has_other_phone', last2: '42' });
  });

  it('asks, naming its last two digits; “Keep” goes on and replaces nothing', async () => {
    await open();
    await heading('Replace your phone number?');
    expect(
      screen.getByText(
        'Your account already has a number ending in 42. An account can have one number.',
      ),
    ).toBeInTheDocument();
    await click('Keep the number ending in 42');
    expect(mockAttach).toHaveBeenCalledTimes(1);
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(phoneProof().held()).toBeNull();
  });

  it('“Use” replaces it, once however often it is clicked', async () => {
    let answer = (_: unknown) => {};
    mockAttach.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    await open();
    const use = await button('Use (212)\u00a0555\u20110123');
    fireEvent.click(use);
    fireEvent.click(use);
    // Nor can the other answer be given meanwhile.
    fireEvent.click(await button('Keep the number ending in 42'));
    expect(mockAttach.mock.calls.slice(1)).toEqual([[PROOF, { replace: true }]]);
    expect(onDone).not.toHaveBeenCalled();
    await act(async () => answer({ kind: 'added', hasPhone: true }));
    await heading('Phone number added');
  });

  it('and the number is on another account too: the first answer goes along with the second', async () => {
    mockAttach.mockResolvedValueOnce({ kind: 'on_another_account' });
    await open();
    await click('Use (212)\u00a0555\u20110123');
    await heading('This number is on another account');
    await click('Move it here');
    expect(mockAttach).toHaveBeenLastCalledWith(PROOF, { replace: true, move: true });
    await heading('Phone number added');
    expect(
      screen.getByText(
        'We took this number off the other account and emailed its owner.',
      ),
    ).toBeInTheDocument();
  });
});

describe('the number is on another account', () => {
  it('asks before moving it', async () => {
    mockAttach.mockResolvedValueOnce({ kind: 'on_another_account' });
    await open();
    expect(
      await screen.findByText(
        'Move (212) 555\u20110123 to this account? The other account won’t be able to sign in with it or get texts on it. We’ll email its owner.',
      ),
    ).toBeInTheDocument();
    await click('Move it here');
    expect(mockAttach).toHaveBeenLastCalledWith(PROOF, { move: true });
    await heading('Phone number added');
  });

  it('says it can’t move twice in a day', async () => {
    mockAttach.mockResolvedValueOnce({ kind: 'moved_recently' });
    await open();
    await heading('This number was already moved today');
    expect(
      screen.getByText(
        '(212) 555\u20110123 can move once a day. Try again tomorrow, or use another number. You’re still signed in.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Move it here' })).toBeNull();
    await click('Not now');
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it.each(['on_another_account', 'moved_recently'])(
    'after %s, “Use another number” asks for one, from an empty field',
    async (kind) => {
      mockAttach.mockResolvedValueOnce({ kind });
      await open();
      await click('Use another number');
      expect(await screen.findByLabelText('Phone number')).toHaveValue('');
      // The first number is over.
      expect(phoneProof().held()).toBeNull();
      await click('Not now');
      expect(onDone).toHaveBeenCalledTimes(1);
    },
  );

  it('an answer about one number is never given for the next', async () => {
    mockAttach.mockResolvedValueOnce({ kind: 'has_other_phone', last2: '42' });
    mockAttach.mockResolvedValueOnce({ kind: 'on_another_account' });
    mockAttach.mockResolvedValueOnce({ kind: 'has_other_phone', last2: '42' });
    const second = { phone: '+12125550188', codeId: 'code-2' } as PhoneCodeProof;
    mockSend.mockResolvedValue({
      phone: second.phone,
      codeId: 'code-2',
      encryptionTarget: 'target',
      sentAt: Date.now(),
    });
    mockProve.mockResolvedValue(second);
    await open();
    await click('Use (212)\u00a0555\u20110123');
    await click('Use another number');
    fireEvent.change(await screen.findByLabelText('Phone number'), {
      target: { value: '212 555 0188' },
    });
    await click('Text me a code');
    await enterCode();
    expect(mockAttach).toHaveBeenLastCalledWith(second, {});
    await button('Use (212)\u00a0555\u20110188');
  });
});

it('cannot_hold_phone: goes on at once, shows nothing and tries nothing more', async () => {
  mockAttach.mockResolvedValue({ kind: 'cannot_hold_phone' });
  await open();
  await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
  expect(screen.queryByRole('heading')).toBeNull();
  expect(mockAttach).toHaveBeenCalledTimes(1);
  expect(phoneProof().held()).toBeNull();
});

it('a number let go meanwhile: goes on, and shows nothing', async () => {
  mockAttach.mockResolvedValue({ kind: 'dropped' });
  await open();
  await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
  expect(screen.queryByRole('heading')).toBeNull();
});

it('an answer that comes once the screen is gone does nothing', async () => {
  let answer = (_: unknown) => {};
  mockAttach.mockReturnValue(new Promise((resolve) => (answer = resolve)));
  const { unmount } = render(<PhoneFinish onDone={onDone} />);
  unmount();
  await act(async () => answer({ kind: 'cannot_hold_phone' }));
  expect(onDone).not.toHaveBeenCalled();
});

it('Back stays hidden while a number just proven again is being added', async () => {
  mockAttach.mockResolvedValueOnce({ kind: 'expired' });
  mockAttach.mockReturnValueOnce(new Promise(() => {}));
  mockSend.mockResolvedValue({
    phone: PHONE,
    codeId: 'code-2',
    encryptionTarget: 'target-2',
    sentAt: Date.now(),
  });
  mockProve.mockResolvedValue({ phone: PHONE, codeId: 'code-2' });
  await open();
  await click('Text me a code');
  await heading('Enter the code we texted you');
  expect(mockUi.setBusy).toHaveBeenLastCalledWith(false);
  await enterCode();
  expect(screen.getByRole('status')).toHaveTextContent('Adding your phone number…');
  // The code's screen, on its way out, doesn't show it again.
  expect(mockUi.setBusy).toHaveBeenLastCalledWith(true);
});

describe.each([
  [
    'expired',
    'Confirm your number again',
    'You’re signed in, but the code for (212) 555\u20110123 has expired. We’ll text you a new one.',
  ],
  [
    'unavailable',
    'We couldn’t add your number',
    'You’re signed in, but we couldn’t add (212) 555\u20110123 just now. Try again with a new code, or add it later.',
  ],
])('%s', (kind, title, body) => {
  beforeEach(() => {
    mockAttach.mockResolvedValueOnce({ kind });
  });

  it('offers a new text, whose code proves the number again', async () => {
    const again = { phone: PHONE, codeId: 'code-2' } as PhoneCodeProof;
    mockSend.mockResolvedValue({
      phone: PHONE,
      codeId: 'code-2',
      encryptionTarget: 'target-2',
      sentAt: Date.now(),
    });
    mockProve.mockResolvedValue(again);
    await open();
    await heading(title);
    expect(screen.getByText(body)).toBeInTheDocument();
    // Nothing goes out before the person asks.
    expect(mockSend).not.toHaveBeenCalled();

    await click('Text me a code');
    await heading('Enter the code we texted you');
    expect(mockSend).toHaveBeenCalledTimes(1);
    expect(mockSend.mock.calls[0][0]).toBe(PHONE);
    await enterCode();
    expect(mockProve).toHaveBeenCalledWith({
      phone: PHONE,
      codeId: 'code-2',
      code: '481234',
      encryptionTarget: 'target-2',
    });
    expect(mockAttach).toHaveBeenLastCalledWith(again, {});
    await heading('Phone number added');
  });

  it('“Not now” goes on, and forgets the number', async () => {
    await open();
    await click('Not now');
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(phoneProof().held()).toBeNull();
  });
});

it('moves focus to each step’s heading', async () => {
  mockAttach.mockResolvedValueOnce({ kind: 'on_another_account' });
  await act(async () => {
    render(
      <main>
        <PhoneFinish onDone={onDone} />
      </main>,
    );
  });
  expect(await heading('This number is on another account')).toHaveFocus();
  await click('Move it here');
  expect(await heading('Phone number added')).toHaveFocus();
  expect(within(screen.getByRole('main')).getAllByRole('heading')).toHaveLength(1);
});

describe('a number the person asked to add', () => {
  const onNotNow = vi.fn();
  const onSignedOut = vi.fn();
  const openAsked = async (replace = false) => {
    await act(async () => {
      render(
        <PhoneFinish
          asked
          replace={replace}
          onDone={onDone}
          onNotNow={onNotNow}
          onSignedOut={onSignedOut}
        />,
      );
    });
  };

  it('on an unverified account says to contact support', async () => {
    mockAttach.mockResolvedValue({ kind: 'cannot_hold_phone' });
    await openAsked();
    await heading('We couldn’t add your number');
    expect(
      screen.getByText('Contact DIMO support so we can fix it.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Contact support' })).toHaveAttribute(
      'href',
      'mailto:support@dimo.org',
    );
    expect(phoneProof().held()).toBeNull();
    await click('Not now');
    expect(onNotNow).toHaveBeenCalledTimes(1);
  });

  it('changing a number sends replace: true and doesn’t ask again', async () => {
    await openAsked(true);
    await heading('Phone number added');
    expect(mockAttach.mock.calls).toEqual([[PROOF, { replace: true }]]);
  });

  it('changing to one on another account still asks to move it, and sends both', async () => {
    mockAttach.mockResolvedValueOnce({ kind: 'on_another_account' });
    await openAsked(true);
    await click('Move it here');
    expect(mockAttach.mock.lastCall![1]).toEqual({ replace: true, move: true });
  });

  it('another number proven on the way still replaces the old one', async () => {
    mockAttach.mockResolvedValueOnce({ kind: 'moved_recently' });
    mockSend.mockResolvedValue({
      phone: PHONE,
      codeId: 'code-2',
      encryptionTarget: 't',
      sentAt: Date.now(),
    });
    mockProve.mockResolvedValue({ ...PROOF, codeId: 'code-2' });
    await openAsked(true);
    await click('Use another number');
    fireEvent.change(screen.getByLabelText('Phone number'), {
      target: { value: '2125550123' },
    });
    await click('Text me a code');
    await enterCode();
    await heading('Phone number added');
    expect(mockAttach.mock.lastCall![1]).toEqual({ replace: true });
  });

  it('a session that ended leads to where it can be opened again', async () => {
    mockAttach.mockResolvedValue({ kind: 'signed_out' });
    await openAsked();
    expect(onSignedOut).toHaveBeenCalledTimes(1);
    expect(onDone).not.toHaveBeenCalled();
    expect(phoneProof().held()).toBeNull();
  });
});

describe('after a sign-in, a session that ended', () => {
  const laterOnly = async () => {
    await heading('We couldn’t add your number');
    expect(screen.getByText('You can add a number later.')).toBeInTheDocument();
    // No new code could add it.
    expect(screen.getAllByRole('button')).toEqual([await button('Continue')]);
    expect(phoneProof().held()).toBeNull();
    await click('Continue');
    expect(onDone).toHaveBeenCalledTimes(1);
  };

  it('says the number can be added later, with Continue only', async () => {
    mockAttach.mockResolvedValue({ kind: 'signed_out' });
    await open();
    await laterOnly();
  });

  it.each(['expired', 'unavailable'])(
    'after %s, a new text isn’t sent once it has ended',
    async (kind) => {
      mockAttach.mockResolvedValue({ kind });
      await open();
      mockSession = null;
      await click('Text me a code');
      await laterOnly();
      expect(mockSend).not.toHaveBeenCalled();
    },
  );
});
