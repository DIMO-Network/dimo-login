/* eslint-disable import/first -- vi.mock calls must precede the imports they mock */
/**
 * The delete flow over the real car delete service (carDelete.ts), with the
 * SDK's delete calls and the cars context as stand-ins (the real error
 * classes), so what reaches the SDK is what the screen asked for.
 */
import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

vi.mock('@dimo-network/transactions/accounts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@dimo-network/transactions/accounts')>()),
  deleteCar: vi.fn(),
  previewCarDelete: vi.fn(),
  resumeCarDelete: vi.fn(),
}));
const CTX = vi.hoisted(() => ({ person: 'did:dimo:personpersonpersonperson' }));
vi.mock('../../../../services/v2/cars', () => ({
  openContext: vi.fn(),
  emailSessionForCars: vi.fn(),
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
  CarDeleteIncompleteError,
  type CarDeleteMode,
  ClockSkewError,
  DeactivatedError,
  deleteCar as sdkDeleteCar,
  type PendingCarDeletion,
  PolicyError,
  previewCarDelete,
  resumeCarDelete,
  UsageError,
} from '@dimo-network/transactions/accounts';

import { forgetV2Session } from '../../../../services/v2/accountsV2';
import { emailSessionForCars, openContext } from '../../../../services/v2/cars';
import { DeleteCar } from '../DeleteCar';

const USER = { subOrganizationId: 'sub-jun' };
let n = 0;
// Deletions kept for a resume live in module memory: each test has its own car.
const nextCar = () => `did:dimo:car${String(++n).padStart(21, 'b')}`;

const WEEKEND = { name: 'Weekend car', make: 'Ford', model: 'Bronco', year: 2021 };
const SOFT = 'Keep history for apps I shared with';
const HARD = 'Delete everything';
// Only the car's DID goes: a vehicle that's also in the DIMO app is a record of its own.
const APP =
  'If the vehicle is also in the DIMO app, the data DIMO has of it there isn’t touched, and apps you shared it with there keep their access.';

const deletion = (
  car: string,
  mode: CarDeleteMode,
  priorErasRetained: number[] | null = [],
) => ({
  car,
  mode,
  cid: 'bafytomb',
  deletedAt: new Date('2026-12-09T12:00:00Z'),
  priorErasRetained,
  priorErasErased: [],
});
const incomplete = (
  car: string,
  code?: 'car_delete_stale' | 'car_delete_clock_skew',
  applied?: CarDeleteMode,
  priorErasRetained: number[] | null = [],
) =>
  new CarDeleteIncompleteError(
    {
      car,
      mode: 'hard',
      prevCid: 'bafyprev',
      signedTombstone: {} as PendingCarDeletion['signedTombstone'],
      priorErasRetained,
      priorErasErased: [],
    },
    new Error('directory down'),
    code,
    applied,
  );

beforeEach(() => {
  mockValidateSession.mockResolvedValue(true);
  vi.mocked(emailSessionForCars).mockResolvedValue(true);
  vi.mocked(openContext).mockResolvedValue(CTX as never);
  vi.mocked(previewCarDelete).mockResolvedValue({
    state: 'active',
    priorErasRetained: [],
    priorErasErased: [],
  });
});

const renderFlow = (car = nextCar()) => {
  const handlers = { onCancel: vi.fn(), onDone: vi.fn() };
  const view = render(
    <DeleteCar user={USER} car={car} details={WEEKEND} {...handlers} />,
  );
  return { car, ...handlers, ...view };
};

/** Chooses a mode and continues to the preview. */
const choose = async (mode: string) => {
  fireEvent.click(screen.getByRole('radio', { name: mode }));
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
  await screen.findByRole('button', { name: 'Delete vehicle' });
};

/** Delete vehicle, then the confirmation's Delete vehicle. */
const confirm = () => {
  fireEvent.click(screen.getByRole('button', { name: 'Delete vehicle' }));
  const dialog = screen.getByRole('alertdialog');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Delete vehicle' }));
};

describe('choosing', () => {
  it('names the car and offers both ways, described, with nothing chosen', () => {
    renderFlow();

    expect(
      screen.getByRole('heading', { name: 'Delete Weekend car' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: SOFT })).not.toBeChecked();
    expect(screen.getByRole('radio', { name: HARD })).not.toBeChecked();
    expect(screen.getByRole('radio', { name: SOFT })).toHaveAccessibleDescription(
      'Apps you shared this vehicle with keep its data up to the deletion. Their live access stops.',
    );
    expect(screen.getByRole('radio', { name: HARD })).toHaveAccessibleDescription(
      `Every app, and you, lose all access to this vehicle’s data from your ownership, and the stored data is erased. ${APP}`,
    );
    expect(
      screen.getByText(/Data from before you owned this vehicle isn’t affected/),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Continue' })).toHaveAttribute(
      'aria-disabled',
    );
  });

  it('cancels without a call', () => {
    const { onCancel } = renderFlow();

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalled();
    expect(openContext).not.toHaveBeenCalled();
    expect(previewCarDelete).not.toHaveBeenCalled();
  });
});

describe('each mode', () => {
  it.each([
    [SOFT, 'soft'],
    [HARD, 'hard'],
  ] as const)('“%s” previews and deletes %s', async (label, mode) => {
    vi.mocked(sdkDeleteCar).mockResolvedValue(deletion('x', mode));
    const { car, onDone } = renderFlow();

    await choose(label);
    expect(previewCarDelete).toHaveBeenCalledWith(CTX, { car, mode });
    confirm();

    expect(
      await screen.findByRole('heading', { name: 'Vehicle deleted' }),
    ).toBeInTheDocument();
    expect(sdkDeleteCar).toHaveBeenCalledWith(CTX, { car, mode });
    expect(sdkDeleteCar).toHaveBeenCalledTimes(1);
    expect(mockUi.setBusy).toHaveBeenCalledWith(true);
    expect(mockUi.setBusy).toHaveBeenLastCalledWith(false);
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(onDone).toHaveBeenCalled();
  });

  it('says what a soft delete did', async () => {
    vi.mocked(sdkDeleteCar).mockResolvedValue(deletion('x', 'soft'));
    renderFlow();
    await choose(SOFT);
    confirm();

    expect(
      await screen.findByText(
        'Apps you shared it with keep its history up to now. Their live access has stopped.',
      ),
    ).toBeInTheDocument();
  });

  it('says what a hard delete did', async () => {
    vi.mocked(sdkDeleteCar).mockResolvedValue(deletion('x', 'hard'));
    renderFlow();
    await choose(HARD);
    confirm();

    expect(
      await screen.findByText(
        `No one can reach its data from your ownership, and the stored data will be erased. ${APP}`,
      ),
    ).toBeInTheDocument();
  });
});

describe('the confirmation', () => {
  it('names the car and the choice, and says it can’t be undone', async () => {
    renderFlow();
    await choose(HARD);

    fireEvent.click(screen.getByRole('button', { name: 'Delete vehicle' }));

    const dialog = screen.getByRole('alertdialog', { name: 'Delete Weekend car?' });
    expect(dialog).toHaveAccessibleDescription(
      'You chose “Delete everything”. This can’t be undone.',
    );
    // The safe choice has the focus.
    expect(within(dialog).getByRole('button', { name: 'Keep vehicle' })).toHaveFocus();
  });

  it('makes no call but the preview before the final confirm', async () => {
    vi.mocked(sdkDeleteCar).mockResolvedValue(deletion('x', 'hard'));
    renderFlow();

    fireEvent.click(screen.getByRole('radio', { name: SOFT }));
    fireEvent.click(screen.getByRole('radio', { name: HARD }));
    expect(openContext).not.toHaveBeenCalled();
    await choose(HARD);
    fireEvent.click(screen.getByRole('button', { name: 'Delete vehicle' }));
    fireEvent.click(screen.getByRole('button', { name: 'Keep vehicle' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    await choose(HARD);
    fireEvent.click(screen.getByRole('button', { name: 'Delete vehicle' }));
    await act(async () => {});

    expect(previewCarDelete).toHaveBeenCalledTimes(2);
    expect(sdkDeleteCar).not.toHaveBeenCalled();
    expect(resumeCarDelete).not.toHaveBeenCalled();

    fireEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', {
        name: 'Delete vehicle',
      }),
    );
    await waitFor(() => expect(sdkDeleteCar).toHaveBeenCalledTimes(1));
  });

  it('checks the session first, and deletes nothing once the person is sent to sign in', async () => {
    renderFlow();
    await choose(HARD);
    mockValidateSession.mockResolvedValue(null);

    confirm();

    await waitFor(() => expect(mockValidateSession).toHaveBeenCalledTimes(2));
    await act(async () => {});
    expect(sdkDeleteCar).not.toHaveBeenCalled();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('earlier ownership periods (hard)', () => {
  const PRIOR = /earlier ownership periods of this vehicle .* won’t be erased/;
  const UNKNOWN = /We couldn’t check for data from your earlier ownership periods/;

  it('warns that they keep their data when there are some', async () => {
    vi.mocked(previewCarDelete).mockResolvedValue({
      state: 'active',
      priorErasRetained: [1, 3],
      priorErasErased: [],
    });
    renderFlow();
    await choose(HARD);

    expect(screen.getByText(PRIOR)).toHaveTextContent(
      'Data from your earlier ownership periods of this vehicle (for example, before a key change or before you bought it back) won’t be erased.',
    );
    expect(screen.queryByText(UNKNOWN)).toBeNull();
  });

  it('says they couldn’t be checked when the preview doesn’t know', async () => {
    vi.mocked(previewCarDelete).mockResolvedValue({
      state: 'active',
      priorErasRetained: null,
      priorErasErased: [],
    });
    renderFlow();
    await choose(HARD);

    expect(screen.getByText(UNKNOWN)).toBeInTheDocument();
  });

  it('says nothing of them when there are none', async () => {
    renderFlow();
    await choose(HARD);

    expect(screen.queryByText(PRIOR)).toBeNull();
    expect(screen.queryByText(UNKNOWN)).toBeNull();
  });

  it('says nothing of them for a soft delete', async () => {
    vi.mocked(previewCarDelete).mockResolvedValue({
      state: 'active',
      priorErasRetained: null,
      priorErasErased: [],
    });
    renderFlow();
    await choose(SOFT);

    expect(screen.queryByText(UNKNOWN)).toBeNull();
  });
});

describe('the preview', () => {
  it('offers to try again when the car could not be checked', async () => {
    vi.mocked(previewCarDelete)
      .mockRejectedValueOnce(new Error('org host down'))
      .mockResolvedValueOnce({
        state: 'active',
        priorErasRetained: [],
        priorErasErased: [],
      });
    renderFlow();

    fireEvent.click(screen.getByRole('radio', { name: SOFT }));
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Couldn’t check this vehicle',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(
      await screen.findByRole('button', { name: 'Delete vehicle' }),
    ).toBeInTheDocument();
  });

  it.each([
    ['deleted-soft', 'It was deleted with its history kept for apps you shared it with.'],
    ['deleted-hard', `Everything from your ownership was deleted. ${APP}`],
  ] as const)('says a %s car was already deleted, and how', async (state, how) => {
    vi.mocked(previewCarDelete).mockResolvedValue({
      state,
      priorErasRetained: [],
      priorErasErased: [],
    });
    const { onDone } = renderFlow();

    fireEvent.click(screen.getByRole('radio', { name: HARD }));
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));

    expect(
      await screen.findByRole('heading', { name: 'This vehicle was already deleted' }),
    ).toBeInTheDocument();
    expect(screen.getByText(how)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(onDone).toHaveBeenCalled();
  });

  it('says a sold car isn’t the person’s to delete', async () => {
    vi.mocked(previewCarDelete).mockResolvedValue({
      state: 'sold',
      priorErasRetained: [],
      priorErasErased: [],
    });
    renderFlow();

    fireEvent.click(screen.getByRole('radio', { name: SOFT }));
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));

    expect(
      await screen.findByRole('heading', { name: 'This vehicle can’t be deleted here' }),
    ).toBeInTheDocument();
  });
});

describe('errors', () => {
  it('keeps a deletion that wasn’t confirmed, and Try again resumes it without signing again', async () => {
    const { car, onDone } = renderFlow();
    const error = incomplete(car);
    vi.mocked(sdkDeleteCar).mockRejectedValue(error);
    vi.mocked(resumeCarDelete).mockResolvedValue(deletion(car, 'hard'));
    await choose(HARD);

    confirm();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The deletion isn’t confirmed yetIt was sent but not confirmed, so the vehicle may already be deleted. Try again to finish it.',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    expect(
      await screen.findByRole('heading', { name: 'Vehicle deleted' }),
    ).toBeInTheDocument();
    expect(resumeCarDelete).toHaveBeenCalledWith(CTX, error.pending);
    expect(sdkDeleteCar).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(onDone).toHaveBeenCalled();
  });

  it('offers to finish a kept deletion when the screen is opened again', async () => {
    const car = nextCar();
    vi.mocked(sdkDeleteCar).mockRejectedValue(incomplete(car));
    vi.mocked(resumeCarDelete).mockResolvedValue(deletion(car, 'hard'));
    const first = renderFlow(car);
    await choose(HARD);
    confirm();
    await screen.findByRole('alert');
    first.unmount();

    renderFlow(car);

    expect(screen.getByRole('alert')).toHaveTextContent(
      'The deletion isn’t confirmed yet',
    );
    expect(screen.getByText(HARD)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(
      await screen.findByRole('heading', { name: 'Vehicle deleted' }),
    ).toBeInTheDocument();
    expect(resumeCarDelete).toHaveBeenCalledTimes(1);
    expect(sdkDeleteCar).toHaveBeenCalledTimes(1);
  });

  it('never says nothing was deleted while a kept deletion can’t be resumed', async () => {
    const { car } = renderFlow();
    vi.mocked(sdkDeleteCar).mockRejectedValue(incomplete(car));
    await choose(HARD);
    confirm();
    await screen.findByRole('alert');
    vi.mocked(openContext).mockRejectedValueOnce(new Error('offline'));

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    await waitFor(() => expect(openContext).toHaveBeenCalledTimes(3));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The deletion isn’t confirmed yet',
    );
    expect(screen.queryByText(/Nothing was deleted/)).toBeNull();
  });

  it.each([
    ['soft', 'It was deleted with its history kept for apps you shared it with.'],
    ['hard', `Everything from your ownership was deleted. ${APP}`],
  ] as const)(
    'says the car was already deleted (%s) when another deletion won',
    async (applied, how) => {
      const { car, onDone } = renderFlow();
      vi.mocked(sdkDeleteCar).mockRejectedValue(
        incomplete(car, 'car_delete_stale', applied),
      );
      await choose(HARD);

      confirm();

      expect(
        await screen.findByRole('heading', { name: 'This vehicle was already deleted' }),
      ).toBeInTheDocument();
      expect(screen.getByText(how)).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Done' }));
      expect(onDone).toHaveBeenCalled();
    },
  );

  it('starts again from the preview when the tombstone went stale', async () => {
    const { car } = renderFlow();
    vi.mocked(sdkDeleteCar)
      .mockRejectedValueOnce(incomplete(car, 'car_delete_stale'))
      .mockResolvedValueOnce(deletion(car, 'hard'));
    await choose(HARD);

    confirm();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The vehicle changed while it was being deletedThis deletion didn’t apply. Continue to check the vehicle again.',
    );
    expect(screen.getByRole('radio', { name: HARD })).toBeChecked();
    await choose(HARD);
    expect(previewCarDelete).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('alert')).toBeNull();
    confirm();
    expect(
      await screen.findByRole('heading', { name: 'Vehicle deleted' }),
    ).toBeInTheDocument();
    expect(sdkDeleteCar).toHaveBeenCalledTimes(2);
    expect(resumeCarDelete).not.toHaveBeenCalled();
  });

  it('says the time couldn’t be matched, measures it again, and Try again deletes afresh', async () => {
    const { car } = renderFlow();
    vi.mocked(sdkDeleteCar)
      .mockRejectedValueOnce(incomplete(car, 'car_delete_clock_skew'))
      .mockResolvedValueOnce(deletion(car, 'soft'));
    await choose(SOFT);

    confirm();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Couldn’t match the time with the serverNothing was deleted. Try again. If this keeps happening, check that your device’s date and time are set automatically.',
    );
    expect(forgetV2Session).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(
      await screen.findByRole('heading', { name: 'Vehicle deleted' }),
    ).toBeInTheDocument();
    expect(sdkDeleteCar).toHaveBeenCalledTimes(2);
    expect(resumeCarDelete).not.toHaveBeenCalled();
  });

  it('says the car is already deleted (DeactivatedError)', async () => {
    const { car } = renderFlow();
    vi.mocked(sdkDeleteCar).mockRejectedValue(new DeactivatedError(car));
    await choose(SOFT);

    confirm();

    expect(
      await screen.findByRole('heading', { name: 'This vehicle was already deleted' }),
    ).toBeInTheDocument();
  });

  it('says a car the person no longer controls can’t be deleted (car_not_controlled)', async () => {
    renderFlow();
    vi.mocked(sdkDeleteCar).mockRejectedValue(
      new UsageError('car_not_controlled', 'the opening does not open the current era'),
    );
    await choose(SOFT);

    confirm();

    expect(
      await screen.findByRole('heading', { name: 'This vehicle can’t be deleted here' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText('It isn’t yours any more: it was sold or transferred.'),
    ).toBeInTheDocument();
  });

  it('says a car deleted elsewhere is already deleted (car_deleted)', async () => {
    renderFlow();
    vi.mocked(sdkDeleteCar).mockRejectedValue(new UsageError('car_deleted', 'deleted'));
    await choose(SOFT);

    confirm();

    expect(
      await screen.findByRole('heading', { name: 'This vehicle was already deleted' }),
    ).toBeInTheDocument();
  });

  it('says nothing was deleted when it failed before signing, and Try again deletes', async () => {
    const { car } = renderFlow();
    vi.mocked(sdkDeleteCar)
      .mockRejectedValueOnce(new Error('org host down'))
      .mockResolvedValueOnce(deletion(car, 'hard'));
    await choose(HARD);

    confirm();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Couldn’t delete the vehicleNothing was deleted. Check your connection and try again.',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(
      await screen.findByRole('heading', { name: 'Vehicle deleted' }),
    ).toBeInTheDocument();
    expect(sdkDeleteCar).toHaveBeenNthCalledWith(2, CTX, { car, mode: 'hard' });
  });
});

describe('focus', () => {
  const heading = () => screen.getByRole('heading', { name: 'Delete Weekend car' });

  it('starts on the heading', () => {
    renderFlow();

    expect(heading()).toHaveFocus();
  });

  it('moves to the review’s heading after Continue, not to a button', async () => {
    renderFlow();
    fireEvent.click(screen.getByRole('radio', { name: HARD }));
    const continueButton = screen.getByRole('button', { name: 'Continue' });
    continueButton.focus();

    fireEvent.click(continueButton);
    await screen.findByRole('button', { name: 'Delete vehicle' });

    await waitFor(() => expect(heading()).toHaveFocus());
    expect(document.activeElement?.tagName).toBe('H1');
  });

  it('moves to the choice’s heading after Back', async () => {
    renderFlow();
    await choose(HARD);

    fireEvent.click(screen.getByRole('button', { name: 'Back' }));

    await waitFor(() => expect(heading()).toHaveFocus());
    expect(screen.getByRole('radio', { name: HARD })).toBeChecked();
  });

  it('moves to the result’s heading', async () => {
    vi.mocked(sdkDeleteCar).mockResolvedValue(deletion('x', 'soft'));
    renderFlow();
    await choose(SOFT);

    confirm();

    const done = await screen.findByRole('heading', { name: 'Vehicle deleted' });
    await waitFor(() => expect(done).toHaveFocus());
  });

  it('stays where it is in the confirmation when the parent renders again', async () => {
    const car = nextCar();
    const { rerender } = renderFlow(car);
    await choose(HARD);
    fireEvent.click(screen.getByRole('button', { name: 'Delete vehicle' }));
    const dialog = screen.getByRole('alertdialog');
    const destroy = within(dialog).getByRole('button', { name: 'Delete vehicle' });
    destroy.focus();

    rerender(
      <DeleteCar
        user={USER}
        car={car}
        details={WEEKEND}
        onCancel={vi.fn()}
        onDone={vi.fn()}
      />,
    );

    expect(destroy).toHaveFocus();
  });
});

describe('earlier ownership periods, announced', () => {
  const PRIOR =
    'Data from your earlier ownership periods of this vehicle (for example, before a key change or before you bought it back) won’t be erased.';
  const UNKNOWN =
    'We couldn’t check for data from your earlier ownership periods of this vehicle (for example, before a key change or before you bought it back). Any there is won’t be erased.';

  it('as a status, and in the confirmation’s description', async () => {
    vi.mocked(previewCarDelete).mockResolvedValue({
      state: 'active',
      priorErasRetained: [1],
      priorErasErased: [],
    });
    renderFlow();
    await choose(HARD);

    expect(screen.getByRole('status')).toHaveTextContent(PRIOR);
    fireEvent.click(screen.getByRole('button', { name: 'Delete vehicle' }));
    expect(screen.getByRole('alertdialog')).toHaveAccessibleDescription(
      `You chose “Delete everything”. This can’t be undone. ${PRIOR}`,
    );
  });

  it('says in the confirmation that they couldn’t be checked', async () => {
    vi.mocked(previewCarDelete).mockResolvedValue({
      state: 'active',
      priorErasRetained: null,
      priorErasErased: [],
    });
    renderFlow();
    await choose(HARD);

    fireEvent.click(screen.getByRole('button', { name: 'Delete vehicle' }));
    expect(screen.getByRole('alertdialog')).toHaveAccessibleDescription(
      `You chose “Delete everything”. This can’t be undone. ${UNKNOWN}`,
    );
  });

  it('leaves them out of the confirmation when there are none', async () => {
    renderFlow();
    await choose(HARD);

    fireEvent.click(screen.getByRole('button', { name: 'Delete vehicle' }));
    expect(screen.getByRole('alertdialog')).toHaveAccessibleDescription(
      'You chose “Delete everything”. This can’t be undone.',
    );
  });

  it.each([
    [[2], PRIOR],
    [null, UNKNOWN],
  ] as const)('shows %j again once a hard delete is done', async (retained, text) => {
    vi.mocked(sdkDeleteCar).mockResolvedValue(deletion('x', 'hard', retained as never));
    renderFlow();
    await choose(HARD);

    confirm();

    await screen.findByRole('heading', { name: 'Vehicle deleted' });
    expect(screen.getByText(text)).toBeInTheDocument();
  });

  it('shows nothing of them once a hard delete with none is done', async () => {
    vi.mocked(sdkDeleteCar).mockResolvedValue(deletion('x', 'hard', []));
    renderFlow();
    await choose(HARD);

    confirm();

    await screen.findByRole('heading', { name: 'Vehicle deleted' });
    expect(screen.queryByText(PRIOR)).toBeNull();
    expect(screen.queryByText(UNKNOWN)).toBeNull();
  });

  it('shows what the kept deletion found on the screen that offers to finish it', async () => {
    const car = nextCar();
    vi.mocked(sdkDeleteCar).mockRejectedValue(incomplete(car, undefined, undefined, [1]));
    const first = renderFlow(car);
    await choose(HARD);
    confirm();
    await screen.findByRole('alert');
    first.unmount();

    renderFlow(car);

    expect(screen.getByRole('status')).toHaveTextContent(PRIOR);
  });

  it('is gone after going back from hard to soft, and soft is what’s deleted', async () => {
    vi.mocked(previewCarDelete).mockImplementation(async (_, { mode }) => ({
      state: 'active',
      priorErasRetained: mode === 'hard' ? [1] : [],
      priorErasErased: [],
    }));
    vi.mocked(sdkDeleteCar).mockResolvedValue(deletion('x', 'soft'));
    const { car } = renderFlow();
    await choose(HARD);
    expect(screen.getByText(PRIOR)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    await choose(SOFT);

    expect(screen.queryByText(PRIOR)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Delete vehicle' }));
    expect(screen.getByRole('alertdialog')).toHaveAccessibleDescription(
      `You chose “${SOFT}”. This can’t be undone.`,
    );
    fireEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', {
        name: 'Delete vehicle',
      }),
    );
    await screen.findByRole('heading', { name: 'Vehicle deleted' });
    expect(sdkDeleteCar).toHaveBeenCalledWith(CTX, { car, mode: 'soft' });
    expect(sdkDeleteCar).toHaveBeenCalledTimes(1);
  });
});

describe('the unconfirmed state', () => {
  it('offers Not now, which says nothing was undone and goes back to the list, read again', async () => {
    const { car, onDone, onCancel } = renderFlow();
    vi.mocked(sdkDeleteCar).mockRejectedValue(incomplete(car));
    await choose(HARD);
    confirm();
    await screen.findByRole('alert');

    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Back' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }));

    expect(onDone).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();
    expect(resumeCarDelete).not.toHaveBeenCalled();
  });

  it('runs one deletion for a double click on the confirmation', async () => {
    vi.mocked(sdkDeleteCar).mockResolvedValue(deletion('x', 'hard'));
    renderFlow();
    await choose(HARD);
    fireEvent.click(screen.getByRole('button', { name: 'Delete vehicle' }));
    const destroy = within(screen.getByRole('alertdialog')).getByRole('button', {
      name: 'Delete vehicle',
    });

    fireEvent.click(destroy);
    fireEvent.click(destroy);

    await screen.findByRole('heading', { name: 'Vehicle deleted' });
    expect(sdkDeleteCar).toHaveBeenCalledTimes(1);
  });
});

describe('setup errors', () => {
  it('says the vehicle’s key isn’t in the account (custody_key_missing)', async () => {
    const { onDone } = renderFlow();
    vi.mocked(sdkDeleteCar).mockRejectedValue(
      new PolicyError('custody_key_missing', 'no custody key is a rotation key'),
    );
    await choose(SOFT);

    confirm();

    expect(
      await screen.findByRole('heading', {
        name: 'This vehicle’s key isn’t in your account',
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'It may have been sold, or its key moved to another account. Nothing was deleted.',
      ),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(onDone).toHaveBeenCalled();
  });

  it('says the vehicle isn’t in the account’s records (car_unknown)', async () => {
    const { onDone } = renderFlow();
    vi.mocked(previewCarDelete).mockRejectedValue(
      new UsageError('car_unknown', 'no opening'),
    );

    fireEvent.click(screen.getByRole('radio', { name: SOFT }));
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));

    expect(
      await screen.findByRole('heading', {
        name: 'Couldn’t find this vehicle in your account',
      }),
    ).toBeInTheDocument();
    expect(screen.getByText('Nothing was deleted.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(onDone).toHaveBeenCalled();
  });

  it('says the time couldn’t be matched when signing in finds the clock off (ClockSkewError)', async () => {
    renderFlow();
    vi.mocked(previewCarDelete)
      .mockRejectedValueOnce(new ClockSkewError(90_000_000))
      .mockResolvedValueOnce({
        state: 'active',
        priorErasRetained: [],
        priorErasErased: [],
      });

    fireEvent.click(screen.getByRole('radio', { name: SOFT }));
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Couldn’t match the time with the server',
    );
    expect(forgetV2Session).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(
      await screen.findByRole('button', { name: 'Delete vehicle' }),
    ).toBeInTheDocument();
  });

  it('says it was cancelled when the passkey prompt is closed at the confirmation', async () => {
    renderFlow();
    await choose(HARD);
    mockValidateSession.mockRejectedValue(
      new DOMException('The prompt was dismissed', 'NotAllowedError'),
    );

    confirm();

    expect(await screen.findByRole('status')).toHaveTextContent(
      'Cancelled. Nothing was deleted.',
    );
    expect(screen.queryByRole('alert')).toBeNull();
    expect(sdkDeleteCar).not.toHaveBeenCalled();
    // Deleting again asks again.
    fireEvent.click(screen.getByRole('button', { name: 'Delete vehicle' }));
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
  });

  it('says it was cancelled when the passkey prompt is closed at the preview', async () => {
    renderFlow();
    mockValidateSession.mockRejectedValue(
      new DOMException('The prompt was dismissed', 'NotAllowedError'),
    );

    fireEvent.click(screen.getByRole('radio', { name: SOFT }));
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));

    expect(await screen.findByRole('status')).toHaveTextContent(
      'Cancelled. Nothing was deleted.',
    );
    expect(previewCarDelete).not.toHaveBeenCalled();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('erasing what nodes received (Connected nodes)', () => {
  const ERASE = 'Erase sent data';
  const renderErase = (car = nextCar()) => {
    const handlers = { onCancel: vi.fn(), onDone: vi.fn() };
    render(
      <DeleteCar user={USER} car={car} details={WEEKEND} purpose="erase" {...handlers} />,
    );
    return { car, ...handlers };
  };
  const erase = async () => {
    fireEvent.click(screen.getByRole('button', { name: ERASE }));
    const dialog = await screen.findByRole('alertdialog');
    fireEvent.click(within(dialog).getByRole('button', { name: ERASE }));
  };

  it('says what goes and what stays, offers no other way, and asks before it signs', async () => {
    const { car } = renderErase();
    expect(screen.queryByRole('radio')).toBeNull();
    for (const words of [
      /Every node this car sent to through DIMO erases what it received/,
      /What DIMO itself has of this car, there and in its APIs, isn’t touched, and apps you shared it with there keep their access/,
      /If you connect the car again later, it starts empty/,
    ]) {
      expect(screen.getByText(words)).toBeInTheDocument();
    }
    fireEvent.click(screen.getByRole('button', { name: ERASE }));
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent('Erase the sent data of Weekend car?');
    expect(dialog).toHaveTextContent(/the data that DIMO itself has of it stay/);
    expect(dialog).toHaveTextContent('This can’t be undone.');
    expect(previewCarDelete).toHaveBeenCalledWith(CTX, { car, mode: 'hard' });
    expect(sdkDeleteCar).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Keep the data' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(sdkDeleteCar).not.toHaveBeenCalled();
  });

  it('deletes the DID hard, and never says that the vehicle is deleted', async () => {
    const { car, onDone } = renderErase();
    vi.mocked(sdkDeleteCar).mockResolvedValue(deletion(car, 'hard'));
    await erase();
    await screen.findByRole('heading', { name: 'The sent data is being erased' });
    expect(
      screen.getByText(/the data that DIMO itself has of it stay/),
    ).toBeInTheDocument();
    expect(sdkDeleteCar).toHaveBeenCalledWith(CTX, { car, mode: 'hard' });
    expect(document.body).not.toHaveTextContent(/delete/i);
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(onDone).toHaveBeenCalledWith(true);
  });

  it('warns of what isn’t reached, before the confirmation is given', async () => {
    vi.mocked(previewCarDelete).mockResolvedValue({
      state: 'active',
      priorErasRetained: [0],
      priorErasErased: [],
    });
    renderErase();
    fireEvent.click(screen.getByRole('button', { name: ERASE }));
    expect(await screen.findByRole('alertdialog')).toHaveTextContent(
      /earlier ownership periods .* won’t be erased/,
    );
  });

  it.each([
    ['deleted-hard', 'Already erased', true],
    // Can't become an erasure any more: never called one.
    ['deleted-soft', 'This can’t be erased here', true],
    ['sold', 'This can’t be erased here', false],
  ] as const)('one that is %s: %s', async (state, title, deleted) => {
    vi.mocked(previewCarDelete).mockResolvedValue({
      state,
      priorErasRetained: [],
      priorErasErased: [],
    });
    const { onDone } = renderErase();
    fireEvent.click(screen.getByRole('button', { name: ERASE }));
    await screen.findByRole('heading', { name: title });
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(onDone).toHaveBeenCalledWith(deleted);
  });

  it('one that isn’t confirmed can be finished, without signing again', async () => {
    const { car } = renderErase();
    vi.mocked(sdkDeleteCar).mockRejectedValue(incomplete(car));
    await erase();
    expect(await screen.findByText('Erasing isn’t confirmed yet')).toBeInTheDocument();
    vi.mocked(resumeCarDelete).mockResolvedValue(deletion(car, 'hard'));
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await screen.findByRole('heading', { name: 'The sent data is being erased' });
  });
});
