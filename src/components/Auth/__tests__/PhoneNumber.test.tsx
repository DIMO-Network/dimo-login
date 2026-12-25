/* eslint-disable import/first -- vi.mock calls must precede the imports they mock */
import React from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import type { PhoneCodeStatus } from '@dimo-network/transactions/accounts';

const account = {
  read: vi.fn(),
  detach: vi.fn(),
  attach: vi.fn(),
  endSession: vi.fn(),
};
vi.mock('../../../hooks/useAccountPhone', () => ({ useAccountPhone: () => account }));
const mockValidate = vi.fn();
vi.mock('../../../context/AuthContext', () => ({
  useAuthContext: () => ({
    user: { email: 'jun@x.co', subOrganizationId: 'sub-jun' },
    validateSession: mockValidate,
  }),
}));
const mockReportOnce = vi.fn();
vi.mock('../../../utils/reportOnce', () => ({
  reportOnce: (...args: unknown[]) => mockReportOnce(...args),
}));
const mockUi = { setBusy: vi.fn(), setUiState: vi.fn() };
vi.mock('../../../context/UIManagerContext', () => ({ useUIManager: () => mockUi }));
vi.mock('../../../context/DevCredentialsContext', () => ({
  useDevCredentials: () => ({
    redirectUri: 'https://account.dimo.org',
    devLicenseAlias: 'DIMO Account',
  }),
}));
const mockBack = vi.fn();
vi.mock('../../../utils/messageHandler', () => ({
  backToThirdParty: (...args: unknown[]) => mockBack(...args),
}));
vi.mock('../../../services/walletLoader', () => ({
  signInStepsWithSigner: async () => ({}),
}));
let mockSession: { jwt: string | null; minutes: number };
vi.mock('../../../services/sessionStamper', () => ({
  SEND_MARGIN_MS: 180_000,
  getSessionJwt: () => mockSession.jwt,
  getSessionStamperExpiry: () => Date.now() + mockSession.minutes * 60_000,
}));
let mockStatus: PhoneCodeStatus;
vi.mock('../../../services/v2/phoneStatus', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../services/v2/phoneStatus')>()),
  phoneStatus: async () => mockStatus,
}));
const mockConsent = vi.fn();
const mockSetConsent = vi.fn();
vi.mock('../../../services/smsConsentService', () => ({
  smsConsent: () => mockConsent(),
  setSmsConsent: (on: boolean) => mockSetConsent(on),
}));
// Proving and adding a number have their own tests.
const mockAdd = vi.fn();
vi.mock('../PhoneAdd', () => ({
  PhoneAdd: (props: Record<string, () => void>) => {
    mockAdd(props);
    return (
      <>
        <button onClick={props.onDone}>add: done</button>
        <button onClick={props.onNotNow}>add: not now</button>
        <button onClick={props.onSignedOut}>add: signed out</button>
      </>
    );
  },
}));

import { PhoneNumber } from '../PhoneNumber';
import { UiStates } from '../../../enums';

const NUMBER = {
  number: '+12125550123',
  verifiedAt: '2026-12-24T12:00:00Z',
  hasPhone: true,
};
const NONE = { number: null, verifiedAt: null, hasPhone: false };
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const noButton = (name: string) =>
  expect(screen.queryByRole('button', { name })).toBeNull();
const click = async (name: string, within_: HTMLElement = document.body) => {
  await act(async () => {
    fireEvent.click(within(within_).getByRole('button', { name }));
  });
};
const open = async () => {
  await act(async () => {
    // As the shell shows it.
    render(
      <main>
        <PhoneNumber />
      </main>,
    );
  });
};
const texts = () => screen.queryByRole('switch', { name: 'Vehicle updates by text' });
const alert = () => screen.getByRole('alert');

beforeEach(() => {
  mockSession = { jwt: 'jwt', minutes: 10 };
  mockStatus = { signIn: 'on', offers: true, country: 'US' };
  account.read.mockResolvedValue(NUMBER);
  account.endSession.mockResolvedValue(undefined);
  mockValidate.mockResolvedValue(true);
  mockConsent.mockResolvedValue({ state: 'off', canAsk: true });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('what it shows', () => {
  it('a number, when it was confirmed, and texts', async () => {
    await open();
    expect(screen.getByRole('heading', { name: 'Phone number' })).toBeInTheDocument();
    expect(screen.getByText('(212) 555\u20110123')).toBeInTheDocument();
    expect(screen.getByText('Confirmed Dec 24, 2026')).toBeInTheDocument();
    expect(texts()).not.toBeChecked();
    expect(button('Change number')).toBeInTheDocument();
    expect(button('Remove number')).toBeInTheDocument();
    noButton('Add a phone number');
    // Read with the session there is: nothing asked.
    expect(mockValidate).not.toHaveBeenCalled();
  });

  it('none', async () => {
    account.read.mockResolvedValue(NONE);
    await open();
    expect(
      screen.getByText(
        'Sign in with a code by text message, and get updates about your vehicles if you want them.',
      ),
    ).toBeInTheDocument();
    expect(button('Add a phone number')).toBeInTheDocument();
    noButton('Change number');
    noButton('Remove number');
    expect(texts()).toBeNull();
    expect(mockConsent).not.toHaveBeenCalled();
  });

  it('stopped: how to undo it, and no switch that couldn’t work', async () => {
    mockConsent.mockResolvedValue({ state: 'stopped', canAsk: true });
    await open();
    expect(
      screen.getByText(
        'You replied STOP. To turn texts back on, text START to (248) 218-9490.',
      ),
    ).toBeInTheDocument();
    expect(texts()).toBeNull();
  });

  it('a number from before they were confirmed: to confirm, or to remove', async () => {
    account.read.mockResolvedValue({ ...NONE, hasPhone: true });
    await open();
    expect(screen.getByText('Not confirmed')).toBeInTheDocument();
    expect(button('Change number')).toBeInTheDocument();
    await click('Remove number');
    expect(screen.getByRole('alertdialog')).toHaveAccessibleName(
      'Remove your phone number?',
    );
  });

  it.each([
    ['the login may not ask', { state: 'off', canAsk: false }],
    ['nobody can tell', null],
  ])('no switch for texts when %s', async (_, consent) => {
    mockConsent.mockResolvedValue(consent);
    await open();
    expect(texts()).toBeNull();
    expect(button('Remove number')).toBeInTheDocument();
  });

  it('texts that are on can be turned off, even where the login may not ask', async () => {
    mockConsent.mockResolvedValue({ state: 'on', canAsk: false });
    await open();
    expect(texts()).toBeChecked();
  });

  it.each([
    ['outside the US and Canada', { signIn: 'on', offers: true, country: 'DE' }],
    ['with signIn off', { signIn: 'off', offers: false, country: 'US' }],
  ] as const)('%s, it offers only to remove the number', async (_, status) => {
    mockStatus = status;
    await open();
    expect(screen.getByText('(212) 555\u20110123')).toBeInTheDocument();
    noButton('Change number');
    expect(texts()).toBeNull();
    account.detach.mockResolvedValue({ kind: 'removed' });
    await click('Remove number');
    await click('Remove number', screen.getByRole('alertdialog'));
    expect(account.detach).toHaveBeenCalledTimes(1);
    // And with none, nothing.
    expect(
      screen.getByText('There’s no phone number on your account.'),
    ).toBeInTheDocument();
    noButton('Add a phone number');
  });

  it('says when the account can’t be read, and reads it again', async () => {
    account.read.mockResolvedValueOnce(null);
    await open();
    expect(alert()).toHaveTextContent('Couldn’t load your phone number. Try again.');
    await click('Try again');
    expect(screen.getByText('(212) 555\u20110123')).toBeInTheDocument();
  });

  it('goes back with nothing but the redirect', async () => {
    await open();
    await click('Back to DIMO Account');
    expect(mockBack.mock.calls).toEqual([[{}, 'https://account.dimo.org', '']]);
  });

  it.each([
    ['embedded', null],
    ['in a frame that has an opener', {}],
  ])('never opens %s', async (_, opener) => {
    vi.stubGlobal('top', {});
    vi.stubGlobal('opener', opener);
    await open();
    expect(alert()).toHaveTextContent('Open this page in its own window.');
    expect(account.read).not.toHaveBeenCalled();
  });
});

describe('without a live session', () => {
  beforeEach(() => {
    mockSession.jwt = null;
    mockValidate.mockImplementation(async () => {
      mockSession.jwt = 'new-jwt';
      return true;
    });
  });

  it('shows one button, and asks for the passkey or a code on that click', async () => {
    await open();
    expect(screen.getAllByRole('button')).toEqual([
      button('Continue to see your number'),
    ]);
    expect(mockValidate).not.toHaveBeenCalled();
    expect(account.read).not.toHaveBeenCalled();
    fireEvent.click(button('Continue to see your number'));
    // Inside the click: Safari opens a passkey's prompt only there.
    expect(mockValidate).toHaveBeenCalledTimes(1);
    expect(await screen.findByText('(212) 555\u20110123')).toBeInTheDocument();
  });

  it('sent to sign in, it reads nothing', async () => {
    mockValidate.mockResolvedValue(null);
    await open();
    await click('Continue to see your number');
    expect(account.read).not.toHaveBeenCalled();
    expect(mockUi.setBusy).toHaveBeenLastCalledWith(false);
  });

  it('a closed prompt says nothing; another failure does, and it can be tried again', async () => {
    mockValidate.mockRejectedValueOnce(new DOMException('no', 'NotAllowedError'));
    await open();
    await click('Continue to see your number');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(mockReportOnce).not.toHaveBeenCalled();
    mockValidate.mockRejectedValueOnce(
      Object.assign(new Error('jun@x.co'), { status: 503 }),
    );
    await click('Continue to see your number');
    expect(alert()).toHaveTextContent('Couldn’t use your passkey.');
    // The status only.
    expect(mockReportOnce.mock.calls).toEqual([['Phone page session not opened', 503]]);
    await click('Continue to see your number');
    expect(screen.getByText('(212) 555\u20110123')).toBeInTheDocument();
  });

  it('a session accounts refuses is ended, and asked for again', async () => {
    mockSession.jwt = 'jwt';
    account.read.mockResolvedValueOnce('signed_out');
    await open();
    expect(account.endSession).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('status')).toHaveTextContent('Confirm it’s you to go on.');
    expect(button('Continue to see your number')).toBeInTheDocument();
  });
});

describe('adding and changing', () => {
  it('adding asks before it replaces anything', async () => {
    account.read.mockResolvedValue(NONE);
    await open();
    await click('Add a phone number');
    expect(mockAdd.mock.lastCall![0].replace).toBe(false);
  });

  it('changing replaces the number, and comes back to the new one', async () => {
    await open();
    await click('Change number');
    expect(mockAdd.mock.lastCall![0].replace).toBe(true);
    account.read.mockResolvedValue({ ...NUMBER, number: '+12125550199' });
    await click('add: done');
    expect(screen.getByText('(212) 555\u20110199')).toBeInTheDocument();
    expect(screen.queryByText('(212) 555\u20110123')).toBeNull();
  });

  it('“Not now” comes back too', async () => {
    await open();
    await click('Change number');
    await click('add: not now');
    expect(screen.getByText('(212) 555\u20110123')).toBeInTheDocument();
  });

  it('a session that ends on the way is asked for again', async () => {
    await open();
    await click('Change number');
    await click('add: signed out');
    expect(account.endSession).toHaveBeenCalled();
    expect(button('Continue to see your number')).toBeInTheDocument();
  });

  it('asks who it is before a number is texted: a session about to end needs a new code', async () => {
    mockSession.minutes = 2;
    await open();
    await click('Change number');
    expect(mockValidate).toHaveBeenCalledTimes(1);
    expect(mockUi.setUiState).toHaveBeenCalledWith(UiStates.OTP_INPUT);
    expect(mockAdd).not.toHaveBeenCalled();
  });
});

describe('removing', () => {
  const dialog = () => screen.getByRole('alertdialog');
  const remove = async () => {
    await open();
    await click('Remove number');
    await click('Remove number', dialog());
  };

  it('asks first, and “Keep it” keeps it', async () => {
    await open();
    await click('Remove number');
    expect(dialog()).toHaveAccessibleName('Remove (212)\u00a0555\u20110123?');
    expect(dialog()).toHaveAccessibleDescription(
      'You won’t be able to sign in with it, and texts from DIMO will stop. You can still sign in with jun@x.co.',
    );
    expect(within(dialog()).getByRole('button', { name: 'Keep it' })).toHaveFocus();
    await click('Keep it');
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(account.detach).not.toHaveBeenCalled();
  });

  it('takes it off, after making sure of the session', async () => {
    account.detach.mockResolvedValue({ kind: 'removed' });
    await remove();
    expect(mockValidate).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(screen.queryByText('(212) 555\u20110123')).toBeNull();
    expect(button('Add a phone number')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Phone number' })).toHaveFocus();
  });

  it('can’t be left, or sent twice, while it runs', async () => {
    account.detach.mockReturnValue(new Promise(() => {}));
    await remove();
    expect(mockUi.setBusy).toHaveBeenLastCalledWith(true);
    fireEvent.keyDown(document, { key: 'Escape' });
    await click('Keep it');
    const sending = within(dialog())
      .getAllByRole('button')
      .find((each) => each.getAttribute('aria-busy') === 'true')!;
    fireEvent.click(sending);
    expect(account.detach).toHaveBeenCalledTimes(1);
    expect(dialog()).toBeInTheDocument();
  });

  it('says when it didn’t work, with the number still there, and can be tried again', async () => {
    account.detach.mockResolvedValueOnce({ kind: 'failed' });
    account.detach.mockResolvedValueOnce({ kind: 'removed' });
    await remove();
    expect(alert()).toHaveTextContent('Couldn’t remove your number. Try again.');
    expect(screen.getByText('(212) 555\u20110123')).toBeInTheDocument();
    await click('Remove number', dialog());
    expect(screen.queryByText('(212) 555\u20110123')).toBeNull();
  });

  it('when nobody can tell, doesn’t say either; the account is read to find out', async () => {
    account.detach.mockResolvedValue({ kind: 'unknown' });
    await remove();
    expect(alert()).toHaveTextContent(
      'We couldn’t check whether your number was removed.',
    );
    expect(screen.queryByText('(212) 555\u20110123')).toBeNull();
    noButton('Add a phone number');
    account.read.mockResolvedValue(NONE);
    await click('Try again');
    expect(button('Add a phone number')).toBeInTheDocument();
  });

  it('only support can: says so', async () => {
    account.detach.mockResolvedValue({ kind: 'cannot_hold_phone' });
    await remove();
    expect(alert()).toHaveTextContent('Contact DIMO support so we can fix it.');
    expect(screen.getByRole('link', { name: 'Contact support' })).toHaveAttribute(
      'href',
      'mailto:support@dimo.org',
    );
  });

  it('a refused session is asked for again', async () => {
    account.detach.mockResolvedValue({ kind: 'signed_out' });
    await remove();
    expect(account.endSession).toHaveBeenCalled();
    expect(button('Continue to see your number')).toBeInTheDocument();
  });

  it('a closed passkey prompt removes nothing', async () => {
    mockValidate.mockRejectedValue(new DOMException('no', 'NotAllowedError'));
    await remove();
    expect(account.detach).not.toHaveBeenCalled();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(dialog()).toBeInTheDocument();
  });
});

describe('texts about the person’s vehicles', () => {
  const flip = async () => {
    await act(async () => {
      fireEvent.click(texts()!);
    });
  };
  const agree = async () => {
    await open();
    await flip();
    fireEvent.click(screen.getByRole('checkbox'));
    await click('Continue');
  };

  it('turning them on shows the full wording first, with the box unticked', async () => {
    mockSetConsent.mockResolvedValue({ state: 'on', canAsk: true });
    await open();
    await flip();
    const box = screen.getByRole('checkbox', { name: 'Text me about my vehicles' });
    expect(box).not.toBeChecked();
    expect(box).toHaveAccessibleDescription(
      'I agree to receive text messages from DIMO about my vehicles and my AI assistant conversations at this number. Message frequency varies. Msg & data rates may apply. Reply STOP to opt out, HELP for help. Consent is not a condition of purchase. See our Terms of Service and Privacy Policy.',
    );
    await click('Continue');
    expect(mockSetConsent).not.toHaveBeenCalled();
    fireEvent.click(box);
    await click('Continue');
    expect(mockSetConsent.mock.calls).toEqual([[true]]);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(texts()).toBeChecked();
  });

  it('“Not now” leaves them off, and the box unticked for the next time', async () => {
    await open();
    await flip();
    fireEvent.click(screen.getByRole('checkbox'));
    await click('Not now');
    expect(texts()).not.toBeChecked();
    await flip();
    expect(screen.getByRole('checkbox')).not.toBeChecked();
    expect(mockSetConsent).not.toHaveBeenCalled();
  });

  it('turning them off needs no more than the switch', async () => {
    mockConsent.mockResolvedValue({ state: 'on', canAsk: true });
    mockSetConsent.mockResolvedValue({ state: 'off', canAsk: true });
    await open();
    await flip();
    expect(mockSetConsent.mock.calls).toEqual([[false]]);
    expect(texts()).not.toBeChecked();
  });

  it('a choice that isn’t saved says so', async () => {
    mockSetConsent.mockRejectedValue(new Error('503'));
    await agree();
    expect(alert()).toHaveTextContent('We couldn’t save your choice about texts.');
    expect(texts()).not.toBeChecked();
  });

  it('a lost answer that was saved shows as saved', async () => {
    mockSetConsent.mockImplementation(async () => {
      mockConsent.mockResolvedValue({ state: 'on', canAsk: true });
      throw new Error('timeout');
    });
    await agree();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(texts()).toBeChecked();
  });

  describe('keyboard focus stays on the switch', () => {
    /** As a keyboard does: focused, then pressed. */
    const press = async () => {
      texts()!.focus();
      await flip();
    };
    const pressAndAgree = async () => {
      await open();
      await press();
      fireEvent.click(screen.getByRole('checkbox'));
      await click('Continue');
    };
    const stillOnIt = () => {
      expect(texts()).toHaveFocus();
      expect(texts()).not.toBeDisabled();
    };

    it('while off is saved, taking no second press, and after', async () => {
      mockConsent.mockResolvedValue({ state: 'on', canAsk: true });
      let saved = (_: unknown) => {};
      mockSetConsent.mockReturnValue(
        new Promise((resolve) => {
          saved = resolve;
        }),
      );
      await open();
      await press();
      stillOnIt();
      expect(texts()).toHaveAttribute('aria-disabled', 'true');
      await flip();
      expect(mockSetConsent.mock.calls).toEqual([[false]]);
      expect(screen.queryByRole('dialog')).toBeNull();
      await act(async () => saved({ state: 'off', canAsk: true }));
      stillOnIt();
      expect(texts()).not.toHaveAttribute('aria-disabled');
    });

    it('once on is saved and the dialog has gone', async () => {
      mockSetConsent.mockResolvedValue({ state: 'on', canAsk: true });
      await pressAndAgree();
      expect(screen.queryByRole('dialog')).toBeNull();
      stillOnIt();
    });

    it('after a save that failed', async () => {
      mockSetConsent.mockRejectedValue(new Error('503'));
      await pressAndAgree();
      expect(alert()).toHaveTextContent('We couldn’t save your choice about texts.');
      stillOnIt();
    });
  });

  it('a STOP meanwhile shows as one', async () => {
    mockSetConsent.mockResolvedValue({ state: 'stopped', canAsk: true });
    await agree();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByText(/^You replied STOP/)).toBeInTheDocument();
  });
});
