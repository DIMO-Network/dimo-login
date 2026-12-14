/* eslint-disable import/first -- vi.mock calls must precede the imports they mock */
/**
 * The sale flow over the real sale service (carTransfer.ts), with the SDK's
 * transfer calls and the cars context as stand-ins (the real codes and error
 * classes), so what reaches the SDK is what the screen asked for.
 */
import React from 'react';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';

vi.mock('@dimo-network/transactions/accounts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@dimo-network/transactions/accounts')>()),
  startTransfer: vi.fn(),
  sellCar: vi.fn(),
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
  ClockSkewError,
  DirectoryRejectedError,
  encodeTransferAcceptance,
  encodeTransferStart,
  HeadMovedError,
  PolicyError,
  sellCar as sdkSellCar,
  startTransfer,
  SummaryGrantNotRevokedError,
  UsageError,
} from '@dimo-network/transactions/accounts';

import { captureException } from '@sentry/react';

import { changeLanguage } from '../../../../i18n';
import { forgetUnknownSales } from '../../../../services/v2/carTransfer';
import { emailSessionForCars, openContext } from '../../../../services/v2/cars';
import { SellCar } from '../SellCar';

const USER = { subOrganizationId: 'sub-jun' };
const CAR = 'did:dimo:weekendcarweekendcarweek';
const WEEKEND = { name: 'Weekend car', make: 'Ford', model: 'Bronco', year: 2021 };
const START = encodeTransferStart({ car: CAR, era: 1 });
const ACCEPTANCE = {
  car: CAR,
  to: 'did:dimo:buyerbuyerbuyerbuyerbuye',
  era: 2,
  custodyKey: 'did:key:zQ3shVc2UkAfJCdc1TR8E66J85h48P43r93q8jGPkPpjF9Ef9',
  commitment: `sha256:${'A'.repeat(43)}`,
  proof: 'cHJvb2Y',
};
const ACCEPTANCE_CODE = encodeTransferAcceptance(ACCEPTANCE);

// Exact copy (Global Constraints).
const CHOICE = 'Let the new owner delete your data from before the sale?';
const KEEP = 'No, keep my data';
const ERASABLE = 'Yes, they can delete it';
const SUMMARY_NOTE =
  'The new owner will see a summary of this vehicle, never your trips or locations.';

beforeEach(() => {
  mockValidateSession.mockResolvedValue(true);
  vi.mocked(emailSessionForCars).mockResolvedValue(true);
  vi.mocked(openContext).mockResolvedValue(CTX as never);
  vi.mocked(startTransfer).mockResolvedValue({ car: CAR, era: 1 });
  // The sale lands with the choice it was sent.
  vi.mocked(sdkSellCar).mockImplementation(async (_ctx, car, _acceptance, opts) => ({
    car,
    era: 2,
    summaryGrant: `at://${CTX.person}/network.dimo.delegation/3ksum`,
    priorEra: opts.erasable ? 'erasable' : 'protected',
  }));
});

afterEach(async () => {
  forgetUnknownSales(CAR);
  await act(async () => {
    await changeLanguage('en');
  });
});

const renderFlow = () => {
  const handlers = { onCancel: vi.fn(), onDone: vi.fn() };
  render(<SellCar user={USER} car={CAR} details={WEEKEND} {...handlers} />);
  return handlers;
};

const pasteAcceptance = (code = ACCEPTANCE_CODE) => {
  fireEvent.change(screen.getByLabelText('The new owner’s acceptance code'), {
    target: { value: code },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
};

/** The transfer code, the acceptance code, then the choice. */
const toChoice = async () => {
  expect(await screen.findByText(START)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
  pasteAcceptance();
  await screen.findByRole('group', { name: CHOICE });
};

const confirm = () => {
  fireEvent.click(screen.getByRole('button', { name: 'Sell vehicle' }));
  fireEvent.click(
    within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Sell vehicle' }),
  );
};

it('shows the transfer code, takes the acceptance code, offers the choice, confirms, then sells', async () => {
  const { onDone } = renderFlow();

  // 1. The transfer code, for the new owner.
  expect(screen.getByRole('heading', { name: 'Sell Weekend car' })).toBeInTheDocument();
  expect(await screen.findByText(START)).toBeInTheDocument();
  expect(startTransfer).toHaveBeenCalledWith(CTX, CAR);
  expect(screen.queryByRole('group', { name: CHOICE })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }));

  // 2. Their acceptance code.
  expect(screen.queryByText(START)).toBeNull();
  pasteAcceptance();

  // 3. The choice, No by default, and the summary note.
  const choice = await screen.findByRole('group', { name: CHOICE });
  expect(within(choice).getByRole('radio', { name: KEEP })).toBeChecked();
  expect(within(choice).getByRole('radio', { name: ERASABLE })).not.toBeChecked();
  expect(screen.getByText(SUMMARY_NOTE)).toBeInTheDocument();
  expect(sdkSellCar).not.toHaveBeenCalled();

  // 4. The confirmation names the car and the choice.
  fireEvent.click(screen.getByRole('button', { name: 'Sell vehicle' }));
  const dialog = screen.getByRole('alertdialog', { name: 'Sell Weekend car?' });
  expect(dialog).toHaveAccessibleDescription(
    `You chose “${KEEP}”. The vehicle becomes the new owner’s. This can’t be undone.`,
  );
  // Who it goes to, for the two to compare with the buyer's own screen.
  expect(dialog).toHaveTextContent('New owner’s account: did:dimo:buyerb…buye');
  expect(within(dialog).getByRole('button', { name: 'Keep vehicle' })).toHaveFocus();
  expect(sdkSellCar).not.toHaveBeenCalled();
  fireEvent.click(within(dialog).getByRole('button', { name: 'Sell vehicle' }));

  // 5. Done, with the choice that landed.
  expect(
    await screen.findByRole('heading', { name: 'Vehicle sold' }),
  ).toBeInTheDocument();
  expect(
    screen.getByText(
      'It’s the new owner’s now. Your data from before the sale stays yours.',
    ),
  ).toBeInTheDocument();
  expect(screen.queryByText(/earlier choice/)).toBeNull();
  expect(sdkSellCar).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole('button', { name: 'Done' }));
  expect(onDone).toHaveBeenCalled();
});

describe('the sale that landed', () => {
  it('states the choice it landed with, and says so when it isn’t the one just picked', async () => {
    // An earlier attempt landed with Yes; its answer was lost.
    vi.mocked(sdkSellCar).mockResolvedValue({
      car: CAR,
      era: 2,
      summaryGrant: 'at://g',
      priorEra: 'erasable',
    });
    renderFlow();
    await toChoice();

    confirm();

    expect(
      await screen.findByRole('heading', { name: 'Vehicle sold' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        `This sale had already gone through with your earlier choice: “${ERASABLE}”.`,
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'It’s the new owner’s now. They can delete your data from before the sale.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/stays yours/)).toBeNull();
  });

  it('claims no summary for the new owner once their summary access is gone', async () => {
    vi.mocked(sdkSellCar).mockResolvedValue({
      car: CAR,
      era: 2,
      summaryGrant: null,
      priorEra: 'protected',
    });
    renderFlow();
    await toChoice();

    confirm();

    expect(
      await screen.findByRole('heading', { name: 'Vehicle sold' }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/summary/)).toBeNull();
  });
});

it('asks for an acceptance code from an active account when the new owner’s is gone', async () => {
  vi.mocked(sdkSellCar).mockRejectedValue(
    new UsageError('buyer_unavailable', 'the buyer is not in the directory'),
  );
  renderFlow();
  await toChoice();

  confirm();

  expect(await screen.findByRole('alert')).toHaveTextContent(
    'The new owner’s account isn’t available',
  );
  expect(screen.getByRole('alert')).toHaveTextContent(
    'Ask the new owner for an acceptance code from an active account.',
  );
  expect(screen.getByLabelText('The new owner’s acceptance code')).toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: 'Vehicle sold' })).toBeNull();
  expect(captureException).not.toHaveBeenCalled();
});

it.each([
  [KEEP, false],
  [ERASABLE, true],
])('passes “%s” to sellCar as erasable: %s', async (label, erasable) => {
  renderFlow();
  await toChoice();

  fireEvent.click(screen.getByRole('radio', { name: label }));
  confirm();

  await screen.findByRole('heading', { name: 'Vehicle sold' });
  expect(sdkSellCar).toHaveBeenCalledWith(CTX, CAR, ACCEPTANCE, { erasable });
});

it('says what each answer means', async () => {
  renderFlow();
  await toChoice();

  expect(screen.getByRole('radio', { name: KEEP })).toHaveAccessibleDescription(
    'Your data from before the sale stays. If the new owner deletes the vehicle, only their own data is deleted.',
  );
  expect(screen.getByRole('radio', { name: ERASABLE })).toHaveAccessibleDescription(
    'If the new owner deletes the vehicle and everything in it, your data from before the sale is deleted too.',
  );
});

describe('the acceptance code', () => {
  it('refuses one that isn’t a code, and stays', async () => {
    renderFlow();
    expect(await screen.findByText(START)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));

    pasteAcceptance('not-a-code');

    expect(
      await screen.findByText(
        'This isn’t an acceptance code. Check it and paste it again.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: CHOICE })).toBeNull();
  });

  it('refuses one for another vehicle', async () => {
    renderFlow();
    expect(await screen.findByText(START)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));

    pasteAcceptance(
      encodeTransferAcceptance({
        ...ACCEPTANCE,
        car: 'did:dimo:othercarothercarothercar',
      }),
    );

    expect(
      await screen.findByText('This acceptance code is for another vehicle.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: CHOICE })).toBeNull();
  });
});

describe('a refused sale', () => {
  it('shows the refusal and doesn’t say it sold', async () => {
    vi.mocked(sdkSellCar).mockRejectedValue(
      new DirectoryRejectedError('invalid transition: stale effectiveAt', 400),
    );
    renderFlow();
    await toChoice();

    confirm();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The sale was refusedThe vehicle is still yours. Try again.',
    );
    // The SDK may keep the summary grant (a failed re-read): never claimed withdrawn.
    expect(screen.queryByText(/withdrawn/)).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Vehicle sold' })).toBeNull();
    // The person's doing or the directory's answer, not an error to report.
    expect(captureException).not.toHaveBeenCalled();
  });

  it('says when the summary access couldn’t be withdrawn, and starts again for a new code', async () => {
    vi.mocked(sdkSellCar).mockRejectedValue(
      new SummaryGrantNotRevokedError('at://g', new HeadMovedError(), new Error('down')),
    );
    renderFlow();
    await toChoice();

    confirm();

    expect(await screen.findByRole('alert')).toHaveTextContent('The sale was refused');
    expect(screen.getByRole('alert')).toHaveTextContent(
      'the new owner’s summary access couldn’t be withdrawn',
    );
    expect(screen.queryByRole('heading', { name: 'Vehicle sold' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Start again' }));
    // A new transfer code: startTransfer revokes what this attempt left.
    await waitFor(() => expect(startTransfer).toHaveBeenCalledTimes(2));
    expect(await screen.findByText(START)).toBeInTheDocument();
  });

  it('asks for a new acceptance code when this one doesn’t match the sale', async () => {
    vi.mocked(sdkSellCar).mockRejectedValue(
      new PolicyError('custody_acceptance_invalid', 'bad proof'),
    );
    renderFlow();
    await toChoice();

    confirm();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The acceptance code doesn’t match this sale',
    );
    expect(screen.getByLabelText('The new owner’s acceptance code')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Vehicle sold' })).toBeNull();
    expect(captureException).not.toHaveBeenCalled();
  });

  it('confirms another choice afresh, never with Try again', async () => {
    vi.mocked(sdkSellCar).mockRejectedValueOnce(
      new DirectoryRejectedError('invalid transition: stale effectiveAt', 400),
    );
    renderFlow();
    await toChoice();
    confirm();
    await screen.findByRole('alert');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('radio', { name: ERASABLE }));

    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Sell vehicle' }));
    expect(screen.getByRole('alertdialog')).toHaveAccessibleDescription(
      `You chose “${ERASABLE}”. The vehicle becomes the new owner’s. This can’t be undone.`,
    );
    expect(sdkSellCar).toHaveBeenCalledTimes(1);
  });

  it('keeps the choice of a sale that may have landed, and Try again finishes it', async () => {
    vi.mocked(sdkSellCar).mockRejectedValueOnce(new Error('offline'));
    renderFlow();
    await toChoice();
    confirm();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The sale isn’t confirmed yet',
    );
    expect(screen.getByRole('radio', { name: ERASABLE })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    expect(
      await screen.findByRole('heading', { name: 'Vehicle sold' }),
    ).toBeInTheDocument();
    expect(sdkSellCar).toHaveBeenLastCalledWith(CTX, CAR, ACCEPTANCE, {
      erasable: false,
    });
  });

  it('ends the flow for a car that isn’t the person’s any more', async () => {
    vi.mocked(sdkSellCar).mockRejectedValue(new UsageError('car_not_controlled', 'sold'));
    renderFlow();
    await toChoice();

    confirm();

    expect(
      await screen.findByRole('heading', { name: 'This vehicle can’t be sold here' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Vehicle sold' })).toBeNull();
  });
});

describe('a sale that may have landed', () => {
  const offline = () => new Error('offline');

  it('keeps the choice through a new acceptance code, and Try again sends it', async () => {
    vi.mocked(sdkSellCar)
      .mockRejectedValueOnce(offline())
      .mockRejectedValueOnce(new PolicyError('custody_acceptance_invalid', 'bad proof'));
    renderFlow();
    await toChoice();
    fireEvent.click(screen.getByRole('radio', { name: ERASABLE }));
    confirm();
    await screen.findByText('The sale isn’t confirmed yet');
    // No way back to change it: Not now leaves, Try again finishes.
    expect(screen.queryByRole('button', { name: 'Back' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    // Sent back for a new acceptance code, then on again.
    expect(
      await screen.findByText('The acceptance code doesn’t match this sale'),
    ).toBeInTheDocument();
    // An earlier attempt may have landed: never "Nothing changed".
    expect(screen.queryByText(/Nothing changed/)).toBeNull();
    // A new code from the buyer: another opening, so nothing kept for it, and
    // the choice stays locked all the same, saying why.
    pasteAcceptance(
      encodeTransferAcceptance({ ...ACCEPTANCE, commitment: `sha256:${'Q'.repeat(43)}` }),
    );
    const group = await screen.findByRole('group', { name: CHOICE });

    expect(group).toHaveAccessibleDescription(
      'Your choice is kept because this sale may have gone through.',
    );
    expect(screen.getByRole('radio', { name: ERASABLE })).toBeChecked();
    expect(screen.getByRole('radio', { name: ERASABLE })).toBeDisabled();
    expect(screen.getByRole('radio', { name: KEEP })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });

  it('says why the choice is locked, and dims it', async () => {
    vi.mocked(sdkSellCar).mockRejectedValueOnce(new Error('offline'));
    renderFlow();
    await toChoice();
    expect(screen.getByRole('group', { name: CHOICE })).not.toHaveAccessibleDescription();
    confirm();
    await screen.findByText('The sale isn’t confirmed yet');

    expect(screen.getByRole('group', { name: CHOICE })).toHaveAccessibleDescription(
      'Your choice is kept because this sale may have gone through.',
    );
    const card = screen.getByRole('radio', { name: KEEP }).closest('label');
    expect(card).toHaveClass('opacity-60');
    expect(card).not.toHaveClass('cursor-pointer');
  });

  it('locks the choice after a 408: it may have landed, and Sentry hears of it', async () => {
    vi.mocked(sdkSellCar).mockRejectedValueOnce(
      new DirectoryRejectedError('Request Timeout', 408),
    );
    renderFlow();
    await toChoice();
    fireEvent.click(screen.getByRole('radio', { name: ERASABLE }));
    confirm();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The sale isn’t confirmed yet',
    );
    expect(screen.queryByText('The sale was refused')).toBeNull();
    expect(screen.getByRole('radio', { name: KEEP })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Not now' })).toBeInTheDocument();
    expect(captureException).toHaveBeenCalledTimes(1);
  });

  it('reopened on a kept sale, Start again opens the new sale on No, unlocked, with an empty paste', async () => {
    vi.mocked(sdkSellCar).mockRejectedValueOnce(new Error('offline'));
    renderFlow();
    await toChoice();
    confirm();
    await screen.findByText('The sale isn’t confirmed yet');
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }));
    cleanup();

    // Reopened: a code that isn't the kept one, Yes, then Back.
    renderFlow();
    await screen.findByText(/Paste the same acceptance code to finish it/);
    const other = encodeTransferAcceptance({
      ...ACCEPTANCE,
      commitment: `sha256:${'Q'.repeat(43)}`,
    });
    pasteAcceptance(other);
    await screen.findByRole('group', { name: CHOICE });
    fireEvent.click(screen.getByRole('radio', { name: ERASABLE }));
    expect(screen.getByRole('radio', { name: ERASABLE })).toBeChecked();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));

    fireEvent.click(await screen.findByRole('button', { name: 'Start again' }));

    expect(await screen.findByText(START)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(screen.getByLabelText('The new owner’s acceptance code')).toHaveValue('');
    pasteAcceptance(other);
    const group = await screen.findByRole('group', { name: CHOICE });
    expect(group).not.toHaveAccessibleDescription();
    expect(screen.getByRole('radio', { name: KEEP })).toBeChecked();
    expect(screen.getByRole('radio', { name: KEEP })).toBeEnabled();
    expect(screen.getByRole('radio', { name: ERASABLE })).toBeEnabled();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('reopened on a kept sale, leaves without a sweep, and starts a new sale only on Start again', async () => {
    vi.mocked(sdkSellCar).mockRejectedValueOnce(new Error('offline'));
    renderFlow();
    await toChoice();
    confirm();
    await screen.findByText('The sale isn’t confirmed yet');
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }));
    cleanup();

    // Cancel leaves without a new transfer code.
    const reopened = renderFlow();
    await screen.findByText(/Paste the same acceptance code to finish it/);
    expect(screen.queryByRole('button', { name: 'Back' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(reopened.onCancel).toHaveBeenCalled();
    expect(startTransfer).toHaveBeenCalledTimes(1);
    cleanup();

    // A new sale is the person's own step: only then a new transfer code.
    renderFlow();
    await screen.findByText(/Paste the same acceptance code to finish it/);
    fireEvent.click(screen.getByRole('button', { name: 'Start again' }));

    expect(await screen.findByText(START)).toBeInTheDocument();
    expect(startTransfer).toHaveBeenCalledTimes(2);
    cleanup();

    // Nothing is kept for the car after that.
    renderFlow();
    expect(await screen.findByText(START)).toBeInTheDocument();
  });

  it('reads a 409 as unknown: the choice stays locked, and a later refusal keeps it', async () => {
    vi.mocked(sdkSellCar)
      .mockRejectedValueOnce(new HeadMovedError())
      .mockRejectedValueOnce(
        new DirectoryRejectedError('invalid transition: stale effectiveAt', 400),
      )
      .mockResolvedValueOnce({
        car: CAR,
        era: 2,
        summaryGrant: 'at://g',
        priorEra: 'erasable',
      });
    renderFlow();
    await toChoice();
    fireEvent.click(screen.getByRole('radio', { name: ERASABLE }));
    confirm();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The sale isn’t confirmed yet',
    );
    expect(screen.getByRole('radio', { name: KEEP })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    // An earlier attempt may have landed: still unknown, never "refused".
    await waitFor(() => expect(sdkSellCar).toHaveBeenCalledTimes(2));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The sale isn’t confirmed yet',
    );
    expect(screen.queryByText('The sale was refused')).toBeNull();
    expect(screen.getByRole('radio', { name: KEEP })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    expect(
      await screen.findByText(
        'It’s the new owner’s now. They can delete your data from before the sale.',
      ),
    ).toBeInTheDocument();
    expect(sdkSellCar).toHaveBeenLastCalledWith(CTX, CAR, ACCEPTANCE, { erasable: true });
  });

  it('never says nothing changed once it may have: summary access kept, a time mismatch, a closed prompt', async () => {
    vi.mocked(sdkSellCar)
      .mockRejectedValueOnce(offline())
      .mockRejectedValueOnce(
        new SummaryGrantNotRevokedError(
          'at://g',
          new HeadMovedError(),
          new Error('down'),
        ),
      )
      .mockRejectedValueOnce(new ClockSkewError(90_000_000));
    renderFlow();
    await toChoice();
    fireEvent.click(screen.getByRole('radio', { name: ERASABLE }));
    confirm();
    await screen.findByText('The sale isn’t confirmed yet');

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(
      await screen.findByText(
        'It may or may not have gone through, and the new owner’s summary access couldn’t be withdrawn. Try again to finish it: nothing is done twice.',
      ),
    ).toBeInTheDocument();
    // Try again finishes that sale; Start again would drop the lock.
    expect(screen.queryByRole('button', { name: 'Start again' })).toBeNull();
    expect(screen.getByRole('radio', { name: KEEP })).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(
      await screen.findByText(
        'The sale may or may not have gone through. Try again. If this keeps happening, check that your device’s date and time are set automatically.',
      ),
    ).toBeInTheDocument();

    mockValidateSession.mockRejectedValueOnce(
      Object.assign(new Error('closed'), { name: 'NotAllowedError' }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Cancelled. The sale may or may not have gone through: try again to finish it.',
    );
    expect(screen.queryByText(/Nothing changed/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: ERASABLE })).toBeChecked();
    expect(screen.getByRole('radio', { name: KEEP })).toBeDisabled();
    expect(sdkSellCar).toHaveBeenCalledTimes(3);
  });

  it('keeps the choice locked through a language switch', async () => {
    vi.mocked(sdkSellCar).mockRejectedValueOnce(offline());
    renderFlow();
    await toChoice();
    fireEvent.click(screen.getByRole('radio', { name: ERASABLE }));
    confirm();
    await screen.findByText('The sale isn’t confirmed yet');

    await act(async () => {
      await changeLanguage('es');
    });

    // The screen re-renders in Spanish, the same screen: nothing remounted.
    expect(screen.queryByText('The sale isn’t confirmed yet')).toBeNull();
    const [keep, erasable] = screen.getAllByRole('radio');
    expect(erasable).toBeChecked();
    expect(keep).toBeDisabled();
    expect(erasable).toBeDisabled();
  });

  it('keeps the choice for the same acceptance code when the screen opens again', async () => {
    vi.mocked(sdkSellCar).mockRejectedValueOnce(offline());
    const first = renderFlow();
    await toChoice();
    fireEvent.click(screen.getByRole('radio', { name: ERASABLE }));
    confirm();
    await screen.findByText('The sale isn’t confirmed yet');
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }));
    expect(first.onDone).toHaveBeenCalled();
    cleanup();

    // Opened again (or remounted): no new transfer code, so no sweep of the
    // summary grant a landed sale may hold; the same acceptance code finishes.
    renderFlow();
    expect(
      await screen.findByText(
        'A sale of this vehicle may have gone through. Paste the same acceptance code to finish it.',
      ),
    ).toBeInTheDocument();
    expect(startTransfer).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(START)).toBeNull();
    pasteAcceptance();
    await screen.findByRole('group', { name: CHOICE });

    expect(screen.getByRole('alert')).toHaveTextContent('The sale isn’t confirmed yet');
    expect(screen.getByRole('radio', { name: ERASABLE })).toBeChecked();
    expect(screen.getByRole('radio', { name: KEEP })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(
      await screen.findByRole('heading', { name: 'Vehicle sold' }),
    ).toBeInTheDocument();
    expect(sdkSellCar).toHaveBeenLastCalledWith(CTX, CAR, ACCEPTANCE, { erasable: true });
    cleanup();

    // Sold: nothing is kept for it.
    renderFlow();
    await toChoice();
    expect(screen.getByRole('radio', { name: KEEP })).toBeChecked();
    expect(screen.getByRole('radio', { name: KEEP })).toBeEnabled();
  });

  it('goes back to the list, read again, with Not now', async () => {
    vi.mocked(sdkSellCar).mockRejectedValueOnce(offline());
    const { onCancel, onDone } = renderFlow();
    await toChoice();
    confirm();
    await screen.findByText('The sale isn’t confirmed yet');

    fireEvent.click(screen.getByRole('button', { name: 'Not now' }));

    expect(onDone).toHaveBeenCalled();
    expect(onCancel).not.toHaveBeenCalled();
  });
});

it('starts again with the choice back on No', async () => {
  vi.mocked(sdkSellCar).mockRejectedValueOnce(
    new SummaryGrantNotRevokedError('at://g', new HeadMovedError(), new Error('down')),
  );
  renderFlow();
  await toChoice();
  fireEvent.click(screen.getByRole('radio', { name: ERASABLE }));
  confirm();
  fireEvent.click(await screen.findByRole('button', { name: 'Start again' }));

  expect(await screen.findByText(START)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
  pasteAcceptance();
  await screen.findByRole('group', { name: CHOICE });
  expect(screen.getByRole('radio', { name: KEEP })).toBeChecked();
  expect(screen.getByRole('radio', { name: KEEP })).toBeEnabled();
});

it('says so when the passkey prompt is closed before the transfer code', async () => {
  vi.mocked(startTransfer)
    .mockRejectedValueOnce(
      Object.assign(new Error('closed'), { name: 'NotAllowedError' }),
    )
    .mockResolvedValueOnce({ car: CAR, era: 1 });
  renderFlow();

  expect(await screen.findByRole('status')).toHaveTextContent(
    'Cancelled. Nothing changed.',
  );
  expect(screen.queryByText('Couldn’t start the sale')).toBeNull();
  expect(captureException).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

  expect(await screen.findByText(START)).toBeInTheDocument();
});

it('offers to try again when the sale couldn’t start', async () => {
  vi.mocked(startTransfer)
    .mockRejectedValueOnce(new Error('org host down'))
    .mockResolvedValueOnce({ car: CAR, era: 1 });
  renderFlow();

  expect(await screen.findByRole('alert')).toHaveTextContent('Couldn’t start the sale');
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

  expect(await screen.findByText(START)).toBeInTheDocument();
});

it('checks the session first, and sells nothing once the person is sent to sign in', async () => {
  renderFlow();
  await toChoice();
  mockValidateSession.mockResolvedValue(null);

  confirm();

  await waitFor(() => expect(mockValidateSession).toHaveBeenCalledTimes(2));
  await act(async () => {});
  expect(sdkSellCar).not.toHaveBeenCalled();
  expect(screen.queryByRole('alert')).toBeNull();
});
