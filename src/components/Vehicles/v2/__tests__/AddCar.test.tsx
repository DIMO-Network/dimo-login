/* eslint-disable import/first -- vi.mock calls must precede the imports they mock */
import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

vi.mock('../../../../services/v2/cars', () => ({ addCar: vi.fn() }));
vi.mock('@sentry/react', () => ({ captureException: vi.fn() }));

import { captureException } from '@sentry/react';
import { addCar } from '../../../../services/v2/cars';
import { AddCar } from '../AddCar';

const USER = { subOrganizationId: 'sub-jun' };
const CAR = { did: 'did:dimo:aaaaaaaaaaaaaaaaaaaaaaaa', finished: true };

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
  const unfinished = { did: CAR.did, finished: false, error: cause };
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
