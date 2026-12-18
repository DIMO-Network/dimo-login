/* eslint-disable import/first -- vi.mock calls must precede the imports they mock */
/**
 * Receiving a car over the real sale service (carTransfer.ts), with the SDK's
 * transfer calls and the cars context as stand-ins (the real codes and error
 * classes).
 */
import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';

vi.mock('@dimo-network/transactions/accounts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@dimo-network/transactions/accounts')>()),
  acceptTransfer: vi.fn(),
  claimCar: vi.fn(),
}));
const CTX = vi.hoisted(() => ({ person: 'did:dimo:buyerbuyerbuyerbuyerbuye' }));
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
  acceptTransfer,
  claimCar,
  DeactivatedError,
  encodeTransferAcceptance,
  encodeTransferStart,
  UsageError,
} from '@dimo-network/transactions/accounts';

import { captureException } from '@sentry/react';

import { emailSessionForCars, openContext } from '../../../../services/v2/cars';
import { shortDid } from '../CarList';
import { ReceiveCar } from '../ReceiveCar';

const USER = { subOrganizationId: 'sub-ana' };
const CAR = 'did:dimo:weekendcarweekendcarweek';
const START = encodeTransferStart({ car: CAR, era: 1 });
const ACCEPTANCE = {
  car: CAR,
  to: CTX.person,
  era: 2,
  custodyKey: 'did:key:zQ3shVc2UkAfJCdc1TR8E66J85h48P43r93q8jGPkPpjF9Ef9',
  commitment: `sha256:${'A'.repeat(43)}`,
  proof: 'cHJvb2Y',
};
const ACCEPTANCE_CODE = encodeTransferAcceptance(ACCEPTANCE);
const notYet = () => new UsageError('not_yet', 'the sale has not landed');

beforeEach(() => {
  mockValidateSession.mockResolvedValue(true);
  vi.mocked(emailSessionForCars).mockResolvedValue(true);
  vi.mocked(openContext).mockResolvedValue(CTX as never);
  vi.mocked(acceptTransfer).mockResolvedValue(ACCEPTANCE);
  vi.mocked(claimCar).mockRejectedValue(notYet());
});

const renderFlow = () => {
  const handlers = { onCancel: vi.fn(), onDone: vi.fn() };
  render(<ReceiveCar user={USER} pollMs={5} {...handlers} />);
  return handlers;
};

const pasteStart = (code = START) => {
  fireEvent.change(screen.getByLabelText('Transfer code'), { target: { value: code } });
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
};

it('takes the transfer code, shows the acceptance code, waits for the sale, then shows the car active', async () => {
  vi.mocked(claimCar)
    .mockRejectedValueOnce(notYet())
    .mockRejectedValueOnce(notYet())
    .mockResolvedValue({ did: CAR, finished: true, state: 'active' });
  const { onDone } = renderFlow();

  // 1. The seller's transfer code.
  expect(screen.getByRole('heading', { name: 'Receive a vehicle' })).toBeInTheDocument();
  expect(acceptTransfer).not.toHaveBeenCalled();
  pasteStart(`  ${START}\n`);

  // 2. The acceptance code, for the seller, while it waits.
  expect(await screen.findByText(ACCEPTANCE_CODE)).toBeInTheDocument();
  expect(acceptTransfer).toHaveBeenCalledWith(CTX, { car: CAR, era: 1 });
  expect(screen.getByText('Waiting for the seller…')).toBeInTheDocument();
  // The car and the buyer's own account, for the two to compare with the seller's screen.
  expect(screen.getByText('Vehicle: did:dimo:weeken…week')).toBeInTheDocument();
  expect(screen.getByText(`Your account: ${shortDid(CTX.person)}`)).toBeInTheDocument();

  // 3. The sale lands: active.
  expect(
    await screen.findByRole('heading', { name: 'Vehicle received' }),
  ).toBeInTheDocument();
  expect(screen.getByText('Active')).toBeInTheDocument();
  expect(claimCar).toHaveBeenCalledWith(CTX, CAR);
  expect(claimCar).toHaveBeenCalledTimes(3);
  fireEvent.click(screen.getByRole('button', { name: 'Done' }));
  expect(onDone).toHaveBeenCalled();
});

it('refuses a transfer code that isn’t one, before any call', async () => {
  renderFlow();

  pasteStart('nope');

  expect(
    await screen.findByText('This isn’t a transfer code. Check it and paste it again.'),
  ).toBeInTheDocument();
  expect(acceptTransfer).not.toHaveBeenCalled();
  // Read on the device: no session check, so no passkey prompt for a bad paste.
  expect(mockValidateSession).not.toHaveBeenCalled();
});

it('asks for a new code when the seller’s is out of date', async () => {
  vi.mocked(acceptTransfer).mockRejectedValue(new UsageError('transfer_stale', 'old'));
  renderFlow();

  pasteStart();

  expect(await screen.findByRole('alert')).toHaveTextContent(
    'This transfer code is out of date',
  );
  expect(screen.queryByText(ACCEPTANCE_CODE)).toBeNull();
  expect(claimCar).not.toHaveBeenCalled();
  expect(captureException).not.toHaveBeenCalled();
});

it('says the car is already the person’s', async () => {
  vi.mocked(acceptTransfer).mockRejectedValue(new UsageError('self_transfer', 'own'));
  renderFlow();

  pasteStart();

  expect(await screen.findByRole('alert')).toHaveTextContent(
    'This vehicle is already yours',
  );
  expect(captureException).not.toHaveBeenCalled();
});

it.each([
  ['deleted-soft', 'Deleted, history kept'],
  ['deleted-hard', 'Deleted'],
] as const)(
  'labels a car the person deleted since as %s, never Active',
  async (state, label) => {
    vi.mocked(claimCar).mockResolvedValue({ did: CAR, finished: true, state });
    renderFlow();
    pasteStart();

    expect(
      await screen.findByRole('heading', { name: 'Vehicle received' }),
    ).toBeInTheDocument();
    expect(screen.getByText(label)).toBeInTheDocument();
    expect(screen.queryByText('Active')).toBeNull();
  },
);

it('stops asking when the passkey prompt is closed, and Check again asks again', async () => {
  const closed = Object.assign(new Error('closed'), { name: 'NotAllowedError' });
  vi.mocked(claimCar).mockResolvedValue({ did: CAR, finished: true, state: 'active' });
  renderFlow();
  pasteStart();
  await screen.findByText(ACCEPTANCE_CODE);
  mockValidateSession.mockRejectedValueOnce(closed);

  expect(await screen.findByRole('button', { name: 'Check again' })).toBeInTheDocument();
  const asked = mockValidateSession.mock.calls.length;
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 30));
  });
  expect(mockValidateSession).toHaveBeenCalledTimes(asked);
  expect(claimCar).not.toHaveBeenCalled();
  expect(captureException).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole('button', { name: 'Check again' }));

  expect(
    await screen.findByRole('heading', { name: 'Vehicle received' }),
  ).toBeInTheDocument();
});

it('reports a check that keeps failing once', async () => {
  vi.mocked(claimCar)
    .mockRejectedValueOnce(new Error('offline'))
    .mockRejectedValueOnce(new Error('offline'))
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValue({ did: CAR, finished: true, state: 'active' });
  renderFlow();
  pasteStart();

  expect(
    await screen.findByRole('heading', { name: 'Vehicle received' }),
  ).toBeInTheDocument();
  expect(claimCar).toHaveBeenCalledTimes(4);
  expect(captureException).toHaveBeenCalledTimes(1);
});

it.each([
  [
    new UsageError('car_not_controlled', 'sold to another'),
    'This vehicle went to someone else',
  ],
  [new DeactivatedError(CAR), 'The seller deleted this vehicle'],
])('stops waiting for good when %s', async (error, title) => {
  vi.mocked(claimCar).mockRejectedValueOnce(notYet()).mockRejectedValue(error);
  const { onDone } = renderFlow();
  pasteStart();

  expect(await screen.findByRole('heading', { name: title })).toBeInTheDocument();
  const calls = vi.mocked(claimCar).mock.calls.length;
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 30));
  });
  expect(claimCar).toHaveBeenCalledTimes(calls);
  expect(screen.queryByRole('heading', { name: 'Vehicle received' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Done' }));
  expect(onDone).toHaveBeenCalled();
});

it('keeps waiting through a failed check', async () => {
  vi.mocked(claimCar)
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValue({ did: CAR, finished: true, state: 'active' });
  renderFlow();
  pasteStart();

  expect(
    await screen.findByRole('heading', { name: 'Vehicle received' }),
  ).toBeInTheDocument();
});

it('can be closed while waiting', async () => {
  const { onDone } = renderFlow();
  pasteStart();
  await screen.findByText(ACCEPTANCE_CODE);

  // Closing leaves the car listed as incoming until the sale lands.
  fireEvent.click(screen.getByRole('button', { name: 'Close' }));
  expect(onDone).toHaveBeenCalled();
});

it('checks the session first, and accepts nothing once the person is sent to sign in', async () => {
  mockValidateSession.mockResolvedValue(null);
  renderFlow();

  pasteStart();

  await waitFor(() => expect(mockValidateSession).toHaveBeenCalledTimes(1));
  await act(async () => {});
  expect(acceptTransfer).not.toHaveBeenCalled();
  expect(screen.queryByRole('alert')).toBeNull();
});
