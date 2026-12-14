/* eslint-disable import/first -- vi.mock calls must precede the imports they mock */
/**
 * The move flow over the real car move service (carMove.ts), with the SDK's
 * move, the other account's sign-in and the cars contexts as stand-ins (the
 * real error classes), so what reaches the SDK is what the screen asked for.
 */
import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

vi.mock('@dimo-network/transactions/accounts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@dimo-network/transactions/accounts')>()),
  moveCar: vi.fn(),
  openRepository: vi.fn(),
}));
const FROM = vi.hoisted(() => ({ person: 'did:dimo:personpersonpersonperson' }));
const TO = vi.hoisted(() => ({ person: 'did:dimo:otherotherotherotherot' }));
vi.mock('../../../../services/v2/cars', () => ({
  openContext: vi.fn(),
  carsContextFor: vi.fn(),
  carAccess: vi.fn(),
  emailSessionForCars: vi.fn(),
}));
vi.mock('../../../../services/v2/otherAccount', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../../services/v2/otherAccount')>()),
  requestOtherAccountCode: vi.fn(),
  signInOtherAccount: vi.fn(),
}));
const STEPS = vi.hoisted(() => ({ steps: true }));
vi.mock('../../../../services/walletLoader', () => ({
  signInStepsWithSigner: vi.fn(),
}));
vi.mock('../../../../services/v2/accountsV2', () => ({ forgetV2Session: vi.fn() }));
vi.mock('@sentry/react', () => ({ captureException: vi.fn() }));
// useCarSession is the real one, over these.
const mockValidateSession = vi.fn();
vi.mock('../../../../context/AuthContext', () => ({
  useAuthContext: () => ({ user: USER, validateSession: mockValidateSession }),
}));
const mockUi = { setUiState: vi.fn(), setBusy: vi.fn() };
vi.mock('../../../../context/UIManagerContext', () => ({ useUIManager: () => mockUi }));

import {
  CarMoveIncompleteError,
  ClockSkewError,
  DirectoryRejectedError,
  HeadMovedError,
  moveCar as sdkMoveCar,
  openRepository,
  UsageError,
} from '@dimo-network/transactions/accounts';
import { captureException } from '@sentry/react';

import {
  carAccess,
  carsContextFor,
  emailSessionForCars,
  openContext,
} from '../../../../services/v2/cars';
import { V2CodeError } from '../../../../services/v2/codeSignIn';
import {
  type OtherAccountSession,
  requestOtherAccountCode,
  signInOtherAccount,
} from '../../../../services/v2/otherAccount';
import { signInStepsWithSigner } from '../../../../services/walletLoader';
import { MoveCar } from '../MoveCar';

const USER = { subOrganizationId: 'sub-jun' };
const CAR = 'did:dimo:weekendcarweekendcarweek';
const APP = 'did:dimo:appappappappappappappapp';
const PARTNER = 'did:dimo:partnerpartnerpartnerpa';
const WEEKEND = { name: 'Weekend car', make: 'Ford', model: 'Bronco', year: 2021 };
const EMAIL = 'other@example.com';
const MOVED = { car: CAR, era: 1, reissued: 1, revoked: 1, dropped: [] };
const LOST = 'did:dimo:lostlostlostlostlostlostl';
const dropped = (to: string) => ({
  uri: `at://${FROM.person}/network.dimo.delegation/${to.slice(-4)}`,
  to,
  abilities: ['telemetry:read' as const],
  code: 'client_is_grantee' as const,
  message: 'its clients include its grantee',
});
const incomplete = (drops: ReturnType<typeof dropped>[] = []) =>
  new CarMoveIncompleteError(
    {
      car: CAR,
      from: FROM.person,
      to: TO.person,
      era: 1,
      reissued: 0,
      revoked: drops.length,
      remaining: 1,
      dropped: drops,
    },
    new Error('org host down'),
  );

const session = (person = TO.person) =>
  ({ person, expiresAt: Date.now() + 900_000 }) as OtherAccountSession;
const grant = {
  to: APP,
  from: FROM.person,
  abilities: ['telemetry:read', 'location:precise'],
  uri: `at://${FROM.person}/network.dimo.delegation/3kabc`,
  revocable: true,
};
const redelegated = {
  to: PARTNER,
  from: APP,
  abilities: ['telemetry:read'],
  uri: `at://${APP}/network.dimo.delegation/3kdef`,
  revocable: false,
};

beforeEach(() => {
  mockValidateSession.mockResolvedValue(true);
  vi.mocked(emailSessionForCars).mockResolvedValue(true);
  vi.mocked(openContext).mockResolvedValue(FROM as never);
  vi.mocked(carsContextFor).mockResolvedValue(TO as never);
  vi.mocked(openRepository).mockResolvedValue({ dimoOrgKey: 'did:key:zorg' });
  vi.mocked(signInStepsWithSigner).mockResolvedValue(STEPS as never);
  vi.mocked(requestOtherAccountCode).mockResolvedValue({
    codeId: 'code-1',
    encryptionTarget: 'target',
  });
  vi.mocked(signInOtherAccount).mockResolvedValue(session());
  vi.mocked(carAccess).mockResolvedValue([grant, redelegated]);
  vi.mocked(sdkMoveCar).mockResolvedValue(MOVED);
});

const renderFlow = () => {
  const handlers = { onCancel: vi.fn(), onDone: vi.fn() };
  render(<MoveCar user={USER} car={CAR} details={WEEKEND} {...handlers} />);
  return handlers;
};

/** The other account's email, its code, then Sign in. */
const signIn = async () => {
  fireEvent.change(screen.getByLabelText('Email of your other account'), {
    target: { value: EMAIL },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Send code' }));
  const first = await screen.findByRole('textbox', { name: 'Digit 1 of 6' });
  fireEvent.change(first, { target: { value: '123456' } });
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
};

const confirm = () => {
  fireEvent.click(screen.getByRole('button', { name: 'Move vehicle' }));
  fireEvent.click(
    within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Move vehicle' }),
  );
};

it('signs in to the other account, reviews the shares that carry over, confirms, then moves', async () => {
  const { onDone } = renderFlow();

  // 1. The other account.
  expect(screen.getByRole('heading', { name: 'Move Weekend car' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Move vehicle' })).toBeNull();
  await signIn();

  // 2. The review: where it goes, the person's own shares, and no data moves.
  expect(await screen.findByText('No data moves.', { exact: false })).toBeInTheDocument();
  expect(requestOtherAccountCode).toHaveBeenCalledWith(EMAIL);
  expect(signInOtherAccount).toHaveBeenCalledWith(
    EMAIL,
    { otpId: 'code-1', otpCode: '123456', encryptionTarget: 'target' },
    STEPS,
  );
  expect(screen.getByText(EMAIL)).toBeInTheDocument();
  const shares = await screen.findByRole('list');
  expect(within(shares).getByText(APP)).toBeInTheDocument();
  expect(
    within(shares).getByText('Vehicle data and Precise location'),
  ).toBeInTheDocument();
  // A grant made below the person's (an app sharing on) isn't theirs to carry.
  expect(within(shares).queryByText(PARTNER)).toBeNull();
  expect(sdkMoveCar).not.toHaveBeenCalled();

  // 3. The confirmation, naming the car and the account.
  fireEvent.click(screen.getByRole('button', { name: 'Move vehicle' }));
  const dialog = screen.getByRole('alertdialog', {
    name: `Move Weekend car to ${EMAIL}?`,
  });
  expect(within(dialog).getByRole('button', { name: 'Keep it here' })).toHaveFocus();
  expect(sdkMoveCar).not.toHaveBeenCalled();
  fireEvent.click(within(dialog).getByRole('button', { name: 'Move vehicle' }));

  // 4. Done.
  expect(
    await screen.findByRole('heading', { name: 'Vehicle moved' }),
  ).toBeInTheDocument();
  expect(sdkMoveCar).toHaveBeenCalledWith(FROM, TO, CAR);
  expect(sdkMoveCar).toHaveBeenCalledTimes(1);
  // Every share carried over: no list of apps that lost access.
  expect(screen.queryByText('These apps lost access')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Done' }));
  expect(onDone).toHaveBeenCalled();
});

it('lists the apps whose access couldn’t be carried over', async () => {
  vi.mocked(sdkMoveCar).mockResolvedValue({ ...MOVED, dropped: [dropped(LOST)] });
  renderFlow();
  await signIn();
  await screen.findByText('No data moves.', { exact: false });

  confirm();

  expect(
    await screen.findByRole('heading', { name: 'Vehicle moved' }),
  ).toBeInTheDocument();
  const lost = screen.getByRole('list', { name: 'These apps lost access' });
  expect(within(lost).getByText(LOST)).toBeInTheDocument();
  expect(within(lost).getByText('Vehicle data')).toBeInTheDocument();
});

describe('a move that landed with app access left to carry over', () => {
  it('says so, reports it, and Finish carries the rest over without asking again', async () => {
    const first = dropped(LOST);
    const second = dropped(PARTNER);
    vi.mocked(sdkMoveCar)
      .mockRejectedValueOnce(incomplete([first]))
      .mockResolvedValueOnce({ ...MOVED, dropped: [second] });
    const { onCancel } = renderFlow();
    await signIn();
    await screen.findByText('No data moves.', { exact: false });

    confirm();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The vehicle moved, but some app access wasn’t carried over yet',
    );
    expect(captureException).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: 'Move vehicle' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Finish' }));

    expect(
      await screen.findByRole('heading', { name: 'Vehicle moved' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(sdkMoveCar).toHaveBeenCalledTimes(2);
    expect(sdkMoveCar).toHaveBeenLastCalledWith(FROM, TO, CAR);
    // Both calls' dropped shares: the first call already revoked its own.
    const lost = screen.getByRole('list', { name: 'These apps lost access' });
    expect(within(lost).getByText(LOST)).toBeInTheDocument();
    expect(within(lost).getByText(PARTNER)).toBeInTheDocument();
    expect(onCancel).not.toHaveBeenCalled();
  });

  it('lists each lost app once across every Finish, by grant', async () => {
    const lost = dropped(LOST);
    const partner = dropped(PARTNER);
    vi.mocked(sdkMoveCar)
      .mockRejectedValueOnce(incomplete([lost]))
      .mockRejectedValueOnce(incomplete([lost, partner]))
      .mockResolvedValueOnce({ ...MOVED, dropped: [partner] });
    renderFlow();
    await signIn();
    await screen.findByText('No data moves.', { exact: false });
    confirm();
    fireEvent.click(await screen.findByRole('button', { name: 'Finish' }));
    await waitFor(() => expect(sdkMoveCar).toHaveBeenCalledTimes(2));
    fireEvent.click(await screen.findByRole('button', { name: 'Finish' }));

    expect(
      await screen.findByRole('heading', { name: 'Vehicle moved' }),
    ).toBeInTheDocument();
    const list = screen.getByRole('list', { name: 'These apps lost access' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(2);
    expect(within(list).getAllByText(LOST)).toHaveLength(1);
    expect(within(list).getAllByText(PARTNER)).toHaveLength(1);
  });

  it('goes back to the list, read again, with Not now', async () => {
    vi.mocked(sdkMoveCar).mockRejectedValueOnce(incomplete());
    const { onCancel, onDone } = renderFlow();
    await signIn();
    await screen.findByText('No data moves.', { exact: false });
    confirm();
    await screen.findByText(
      'The vehicle moved, but some app access wasn’t carried over yet',
    );

    fireEvent.click(screen.getByRole('button', { name: 'Not now' }));

    expect(onDone).toHaveBeenCalled();
    expect(onCancel).not.toHaveBeenCalled();
  });

  it('signs in to the account it moved to again once its session ended, then finishes', async () => {
    vi.mocked(sdkMoveCar)
      .mockRejectedValueOnce(incomplete())
      .mockResolvedValueOnce(MOVED);
    renderFlow();
    await signIn();
    await screen.findByText('No data moves.', { exact: false });
    confirm();
    await screen.findByText(
      'The vehicle moved, but some app access wasn’t carried over yet',
    );
    // The other account's session runs out meanwhile.
    const now = Date.now() + 1_000_000;
    const clock = vi.spyOn(Date, 'now').mockReturnValue(now);
    // A sign-in from then on gives a fresh session.
    vi.mocked(signInOtherAccount).mockResolvedValue(session());
    try {
      fireEvent.click(screen.getByRole('button', { name: 'Finish' }));
      expect(
        await screen.findByText(
          'Your sign-in to the other account ended. Sign in to it again.',
        ),
      ).toBeInTheDocument();
      expect(sdkMoveCar).toHaveBeenCalledTimes(1);

      // Another account than the one it moved to is refused.
      vi.mocked(signInOtherAccount).mockResolvedValueOnce(session(LOST));
      await signIn();
      expect(await screen.findByRole('alert')).toHaveTextContent(
        'That’s not the account the vehicle moved to',
      );

      await signIn();
      expect(
        await screen.findByText(
          'The vehicle moved, but some app access wasn’t carried over yet',
        ),
      ).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Finish' }));
      expect(
        await screen.findByRole('heading', { name: 'Vehicle moved' }),
      ).toBeInTheDocument();
      expect(sdkMoveCar).toHaveBeenCalledTimes(2);
    } finally {
      clock.mockRestore();
    }
  });
});

it('refuses the account the person is signed in to, and stays on the sign-in', async () => {
  vi.mocked(signInOtherAccount).mockResolvedValue(session(FROM.person));
  renderFlow();

  await signIn();

  expect(await screen.findByRole('alert')).toHaveTextContent(
    'That’s the account you’re signed in to',
  );
  expect(screen.queryByText('No data moves.', { exact: false })).toBeNull();
  expect(screen.getByLabelText('Email of your other account')).toBeInTheDocument();
  expect(sdkMoveCar).not.toHaveBeenCalled();
});

it('says a wrong code was wrong', async () => {
  vi.mocked(signInOtherAccount).mockRejectedValue(new V2CodeError('invalid', 'wrong'));
  renderFlow();

  await signIn();

  expect(await screen.findByRole('alert')).toHaveTextContent('That code didn’t work');
  expect(screen.queryByText('No data moves.', { exact: false })).toBeNull();
});

it('shows a refused move and doesn’t say it moved', async () => {
  vi.mocked(sdkMoveCar).mockRejectedValue(new DirectoryRejectedError('stale', 400));
  renderFlow();
  await signIn();
  await screen.findByText('No data moves.', { exact: false });

  confirm();

  expect(await screen.findByRole('alert')).toHaveTextContent('The move didn’t apply');
  expect(screen.queryByRole('heading', { name: 'Vehicle moved' })).toBeNull();
  // The directory's answer, not an error to report.
  expect(captureException).not.toHaveBeenCalled();
  // Try again moves again (moveCar finishes what it started).
  vi.mocked(sdkMoveCar).mockResolvedValue({ ...MOVED, reissued: 0, revoked: 0 });
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(
    await screen.findByRole('heading', { name: 'Vehicle moved' }),
  ).toBeInTheDocument();
  expect(sdkMoveCar).toHaveBeenCalledTimes(2);
});

describe('a move that may have landed', () => {
  it('reads a 409 as unknown, and a later refusal too', async () => {
    vi.mocked(sdkMoveCar)
      .mockRejectedValueOnce(new HeadMovedError())
      .mockRejectedValueOnce(new DirectoryRejectedError('stale', 400));
    renderFlow();
    await signIn();
    await screen.findByText('No data moves.', { exact: false });

    confirm();

    expect(await screen.findByRole('alert')).toHaveTextContent('The move isn’t finished');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(sdkMoveCar).toHaveBeenCalledTimes(2));
    expect(await screen.findByRole('alert')).toHaveTextContent('The move isn’t finished');
    expect(screen.queryByText('The move didn’t apply')).toBeNull();
  });

  it('never says nothing moved once it may have: a time mismatch, a closed prompt', async () => {
    vi.mocked(sdkMoveCar)
      .mockRejectedValueOnce(new Error('offline'))
      .mockRejectedValueOnce(new ClockSkewError(90_000_000));
    renderFlow();
    await signIn();
    await screen.findByText('No data moves.', { exact: false });
    confirm();
    await screen.findByText('The move isn’t finished');

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(
      await screen.findByText(
        'The move may or may not have gone through. Try again. If this keeps happening, check that your device’s date and time are set automatically.',
      ),
    ).toBeInTheDocument();

    mockValidateSession.mockRejectedValueOnce(
      Object.assign(new Error('closed'), { name: 'NotAllowedError' }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Cancelled. The move may not be finished: try again to finish it.',
    );
    expect(screen.queryByText(/Nothing was moved/)).toBeNull();
  });

  it('goes back to the list, read again, with Not now', async () => {
    vi.mocked(sdkMoveCar).mockRejectedValueOnce(new Error('offline'));
    const { onCancel, onDone } = renderFlow();
    await signIn();
    await screen.findByText('No data moves.', { exact: false });
    confirm();
    await screen.findByText('The move isn’t finished');

    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }));

    expect(onDone).toHaveBeenCalled();
    expect(onCancel).not.toHaveBeenCalled();
  });

  it('goes back to the list from the sign-in it returns to', async () => {
    vi.mocked(sdkMoveCar)
      .mockRejectedValueOnce(new Error('offline'))
      .mockRejectedValueOnce(new UsageError('self_move', 'same person'));
    const { onCancel, onDone } = renderFlow();
    await signIn();
    await screen.findByText('No data moves.', { exact: false });
    confirm();
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    await screen.findByLabelText('Email of your other account');

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(onDone).toHaveBeenCalled();
    expect(onCancel).not.toHaveBeenCalled();
  });
});

it('reports no closed passkey prompt', async () => {
  renderFlow();
  await signIn();
  await screen.findByText('No data moves.', { exact: false });
  mockValidateSession.mockRejectedValue(
    Object.assign(new Error('closed'), { name: 'NotAllowedError' }),
  );

  confirm();

  expect(await screen.findByRole('status')).toHaveTextContent(
    'Cancelled. Nothing was moved.',
  );
  expect(captureException).not.toHaveBeenCalled();
});

it('ends the flow for a car that isn’t the person’s any more', async () => {
  vi.mocked(sdkMoveCar).mockRejectedValue(new UsageError('car_not_controlled', 'sold'));
  const { onDone } = renderFlow();
  await signIn();
  await screen.findByText('No data moves.', { exact: false });

  confirm();

  expect(
    await screen.findByRole('heading', { name: 'This vehicle can’t be moved here' }),
  ).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Done' }));
  expect(onDone).toHaveBeenCalled();
});

it('checks the session first, and moves nothing once the person is sent to sign in', async () => {
  renderFlow();
  await signIn();
  await screen.findByText('No data moves.', { exact: false });
  mockValidateSession.mockResolvedValue(null);

  confirm();

  await waitFor(() => expect(mockValidateSession).toHaveBeenCalledTimes(3));
  await act(async () => {});
  expect(sdkMoveCar).not.toHaveBeenCalled();
  expect(screen.queryByRole('alert')).toBeNull();
});

it('cancels from the sign-in without a call', () => {
  const { onCancel } = renderFlow();

  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

  expect(onCancel).toHaveBeenCalled();
  expect(requestOtherAccountCode).not.toHaveBeenCalled();
});
