/* eslint-disable import/first -- vi.mock calls must precede the imports they mock */
import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

vi.mock('../../../../services/v2/cars', () => ({
  addCar: vi.fn(),
  emailSessionForCars: vi.fn(),
}));
vi.mock('@sentry/react', () => ({ captureException: vi.fn() }));
// useCarSession is the real one, over these.
const mockValidateSession = vi.fn();
vi.mock('../../../../context/AuthContext', () => ({
  useAuthContext: () => ({ user: USER, validateSession: mockValidateSession }),
}));
const mockUi = { setUiState: vi.fn() };
vi.mock('../../../../context/UIManagerContext', () => ({ useUIManager: () => mockUi }));

import { captureException } from '@sentry/react';
import { addCar, emailSessionForCars } from '../../../../services/v2/cars';
import { AddCar } from '../AddCar';

const USER = { subOrganizationId: 'sub-jun' };
const CAR = {
  did: 'did:dimo:aaaaaaaaaaaaaaaaaaaaaaaa',
  finished: true,
  state: 'active' as const,
};

beforeEach(() => {
  mockValidateSession.mockResolvedValue(true);
  vi.mocked(emailSessionForCars).mockResolvedValue(true);
});

it('adds a car once, however often it is clicked, then refreshes the list', async () => {
  let resolve!: (car: typeof CAR) => void;
  vi.mocked(addCar).mockReturnValue(new Promise((r) => (resolve = r)));
  const onAdded = vi.fn();
  render(<AddCar user={USER} onAdded={onAdded} />);

  const button = screen.getByRole('button', { name: 'Add a vehicle' });
  fireEvent.click(button);
  fireEvent.click(button);
  expect(await screen.findByText('Adding…')).toBeInTheDocument();
  resolve(CAR);

  await waitFor(() => expect(onAdded).toHaveBeenCalledWith(CAR));
  expect(addCar).toHaveBeenCalledTimes(1);
  expect(addCar).toHaveBeenCalledWith(USER);
  expect(screen.getByRole('button', { name: 'Add a vehicle' })).not.toHaveAttribute(
    'aria-disabled',
  );
});

it('says so when the car could not be added', async () => {
  vi.mocked(addCar).mockRejectedValue(new Error('org host down'));
  const onAdded = vi.fn();
  render(<AddCar user={USER} onAdded={onAdded} />);

  fireEvent.click(screen.getByRole('button', { name: 'Add a vehicle' }));

  expect(await screen.findByRole('alert')).toHaveTextContent('Couldn’t add a vehicle');
  expect(onAdded).not.toHaveBeenCalled();
});

it('reports why a car was left unfinished, and still lists it', async () => {
  const cause = new Error('directory down');
  const unfinished = {
    did: CAR.did,
    finished: false,
    state: 'unfinished' as const,
    error: cause,
  };
  vi.mocked(addCar).mockResolvedValue(unfinished);
  const onAdded = vi.fn();
  render(<AddCar user={USER} onAdded={onAdded} />);

  fireEvent.click(screen.getByRole('button', { name: 'Add a vehicle' }));

  await waitFor(() => expect(onAdded).toHaveBeenCalledWith(unfinished));
  expect(captureException).toHaveBeenCalledWith(cause);
  expect(screen.queryByRole('alert')).toBeNull();
});

it('reports nothing for a finished car', async () => {
  vi.mocked(addCar).mockResolvedValue(CAR);
  const onAdded = vi.fn();
  render(<AddCar user={USER} onAdded={onAdded} />);

  fireEvent.click(screen.getByRole('button', { name: 'Add a vehicle' }));

  await waitFor(() => expect(onAdded).toHaveBeenCalledWith(CAR));
  expect(captureException).not.toHaveBeenCalled();
});

it('checks the session first, and adds nothing once the person is sent to sign in', async () => {
  mockValidateSession.mockResolvedValue(null);
  const onAdded = vi.fn();
  render(<AddCar user={USER} onAdded={onAdded} />);

  fireEvent.click(screen.getByRole('button', { name: 'Add a vehicle' }));

  await waitFor(() => expect(mockValidateSession).toHaveBeenCalledTimes(1));
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Add a vehicle' })).not.toHaveAttribute(
      'aria-busy',
    ),
  );
  expect(addCar).not.toHaveBeenCalled();
  expect(onAdded).not.toHaveBeenCalled();
  expect(screen.queryByRole('alert')).toBeNull();
});

it('checks the session before it adds', async () => {
  vi.mocked(addCar).mockResolvedValue(CAR);
  render(<AddCar user={USER} onAdded={vi.fn()} />);

  fireEvent.click(screen.getByRole('button', { name: 'Add a vehicle' }));

  await waitFor(() => expect(addCar).toHaveBeenCalled());
  expect(mockValidateSession.mock.invocationCallOrder[0]).toBeLessThan(
    vi.mocked(addCar).mock.invocationCallOrder[0],
  );
});

it('opens the add-a-vehicle screen instead of adding, when given onStart', () => {
  const onStart = vi.fn();
  const onAdded = vi.fn();
  render(<AddCar user={USER} onAdded={onAdded} onStart={onStart} />);

  fireEvent.click(screen.getByRole('button', { name: 'Add a vehicle' }));

  expect(onStart).toHaveBeenCalledTimes(1);
  expect(addCar).not.toHaveBeenCalled();
  expect(mockValidateSession).not.toHaveBeenCalled();
});

it('opens nothing while disabled', () => {
  const onStart = vi.fn();
  render(<AddCar user={USER} onAdded={vi.fn()} onStart={onStart} disabled />);

  fireEvent.click(screen.getByRole('button', { name: 'Add a vehicle' }));

  expect(onStart).not.toHaveBeenCalled();
});
