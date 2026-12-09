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
  DeactivatedError,
  deleteCar as sdkDeleteCar,
  type PendingCarDeletion,
  previewCarDelete,
  resumeCarDelete,
  UsageError,
} from '@dimo-network/transactions/accounts';

import { emailSessionForCars, openContext } from '../../../../services/v2/cars';
import { DeleteCar } from '../DeleteCar';

const USER = { subOrganizationId: 'sub-jun' };
let n = 0;
// Deletions kept for a resume live in module memory: each test has its own car.
const nextCar = () => `did:dimo:car${String(++n).padStart(21, 'b')}`;

const WEEKEND = { name: 'Weekend car', make: 'Ford', model: 'Bronco', year: 2021 };
const SOFT = 'Keep history for apps I shared with';
const HARD = 'Delete everything';

const deletion = (car: string, mode: CarDeleteMode) => ({
  car,
  mode,
  cid: 'bafytomb',
  deletedAt: new Date('2026-12-09T12:00:00Z'),
  priorErasRetained: [],
});
const incomplete = (
  car: string,
  code?: 'car_delete_stale' | 'car_delete_clock_skew',
  applied?: CarDeleteMode,
) =>
  new CarDeleteIncompleteError(
    {
      car,
      mode: 'hard',
      prevCid: 'bafyprev',
      signedTombstone: {} as PendingCarDeletion['signedTombstone'],
      priorErasRetained: [],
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
      'Every app, and you, lose all access to this vehicle’s data from your ownership, and the stored data is erased.',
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
        'No one can reach its data from your ownership, and the stored data will be erased.',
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
      .mockResolvedValueOnce({ state: 'active', priorErasRetained: [] });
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
    ['deleted-hard', 'Everything from your ownership was deleted.'],
  ] as const)('says a %s car was already deleted, and how', async (state, how) => {
    vi.mocked(previewCarDelete).mockResolvedValue({ state, priorErasRetained: [] });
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
      'The deletion isn’t confirmed yetIt was sent but not confirmed. Try again to finish it.',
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
    ['hard', 'Everything from your ownership was deleted.'],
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
      'The vehicle changed while it was being deletedNothing was deleted. Continue to check it again.',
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

  it('asks to check the device clock, and Try again deletes afresh', async () => {
    const { car } = renderFlow();
    vi.mocked(sdkDeleteCar)
      .mockRejectedValueOnce(incomplete(car, 'car_delete_clock_skew'))
      .mockResolvedValueOnce(deletion(car, 'soft'));
    await choose(SOFT);

    confirm();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Check your device’s clockYour device’s date or time is off, so the deletion was refused and nothing was deleted.',
    );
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
