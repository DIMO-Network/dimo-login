/* eslint-disable import/first -- vi.mock calls must precede the imports they mock */
import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';

vi.mock('../../../../services/v2/cars', () => ({
  addCar: vi.fn(),
  finishCar: vi.fn(),
  emailSessionForCars: vi.fn(),
}));
vi.mock('../../../../services/v2/carDetails', () => ({
  NAME_MAX_LENGTH: 100,
  saveCarDetails: vi.fn(),
}));
vi.mock('../../../../services/deviceDefinitionsService', () => ({
  searchDeviceDefinitions: vi.fn(),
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
import type { DeviceDefinition } from '../../../../models/deviceDefinitions';
import { searchDeviceDefinitions } from '../../../../services/deviceDefinitionsService';
import { saveCarDetails } from '../../../../services/v2/carDetails';
import { addCar, emailSessionForCars, finishCar } from '../../../../services/v2/cars';
import { AddCarDetails } from '../AddCarDetails';

const USER = { subOrganizationId: 'sub-jun' };
const CAR = 'did:dimo:carcarcarcarcarcarcarcarca';
const VIN = '1N6AD0EVXCC459517';

const bronco = (year: number): DeviceDefinition => ({
  id: `ford_bronco_${year}`,
  name: `${year} Ford Bronco`,
  make: 'Ford',
  model: 'Bronco',
  year,
});
const detailsOf = (year: number, name = `${year} Ford Bronco`) => ({
  name,
  make: 'Ford',
  model: 'Bronco',
  year,
  definitionId: `ford_bronco_${year}`,
});

beforeEach(() => {
  mockValidateSession.mockResolvedValue(true);
  vi.mocked(emailSessionForCars).mockResolvedValue(true);
  vi.mocked(addCar).mockResolvedValue({ did: CAR, finished: true, state: 'active' });
  vi.mocked(finishCar).mockResolvedValue(undefined);
  vi.mocked(saveCarDetails).mockResolvedValue(true);
  vi.mocked(searchDeviceDefinitions).mockImplementation(async ({ page }) => ({
    definitions: page === 1 ? [bronco(2021), bronco(2022)] : [bronco(2023)],
    page,
    totalPages: 2,
  }));
});

const renderScreen = () => {
  const handlers = { onBack: vi.fn(), onDone: vi.fn() };
  render(<AddCarDetails user={USER} {...handlers} />);
  return handlers;
};

const picker = () => screen.getByRole('button', { name: /^Make, model, year/ });
const nameField = () => screen.getByRole('textbox', { name: 'Name' });
const addButton = () => screen.getByRole('button', { name: 'Add this vehicle' });

/** Opens the search, types, and picks the result named `name`. */
const pick = async (name: string, query = 'bronco') => {
  fireEvent.click(picker());
  const dialog = await screen.findByRole('dialog', { name: 'Make, model, year' });
  fireEvent.change(within(dialog).getByRole('searchbox'), { target: { value: query } });
  fireEvent.click(await within(dialog).findByRole('button', { name }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
};

it('finds the car by make, model and year, names it after the pick, then adds it with its details', async () => {
  const { onDone } = renderScreen();
  expect(screen.getByRole('heading', { name: 'Add a vehicle' })).toBeInTheDocument();
  expect(screen.getByRole('tab', { name: 'Make, model, year' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  expect(addButton()).toHaveAttribute('aria-disabled', 'true');

  await pick('2021 Ford Bronco');

  expect(picker()).toHaveTextContent('2021 Ford Bronco');
  expect(nameField()).toHaveValue('2021 Ford Bronco');
  fireEvent.click(addButton());

  await waitFor(() => expect(onDone).toHaveBeenCalled());
  expect(addCar).toHaveBeenCalledWith(USER);
  expect(saveCarDetails).toHaveBeenCalledWith(USER, CAR, detailsOf(2021));
  expect(onDone).toHaveBeenCalledWith({ car: CAR, details: detailsOf(2021) });
  expect(vi.mocked(addCar).mock.invocationCallOrder[0]).toBeLessThan(
    vi.mocked(saveCarDetails).mock.invocationCallOrder[0],
  );
});

it('keeps a name the person typed when they pick another car, and needs one', async () => {
  const { onDone } = renderScreen();
  await pick('2021 Ford Bronco');

  fireEvent.change(nameField(), { target: { value: 'Weekend car' } });
  await pick('2022 Ford Bronco');
  expect(nameField()).toHaveValue('Weekend car');

  fireEvent.change(nameField(), { target: { value: '   ' } });
  expect(screen.getByText('Enter a name')).toBeInTheDocument();
  expect(addButton()).toHaveAttribute('aria-disabled', 'true');
  fireEvent.click(addButton());
  expect(addCar).not.toHaveBeenCalled();

  fireEvent.change(nameField(), { target: { value: ' Weekend car ' } });
  expect(nameField()).toHaveAttribute('maxLength', '100');
  fireEvent.click(addButton());
  await waitFor(() =>
    expect(onDone).toHaveBeenCalledWith({
      car: CAR,
      details: detailsOf(2022, 'Weekend car'),
    }),
  );
});

it('by VIN: checks the VIN, then the make, model and year are still picked from the search', async () => {
  const { onDone } = renderScreen();
  fireEvent.click(screen.getByRole('tab', { name: 'VIN' }));
  const vin = screen.getByRole('textbox', {
    name: 'VIN (vehicle identification number)',
  });
  expect(screen.queryByRole('button', { name: /^Make, model, year/ })).toBeNull();

  // A North American VIN whose check digit is wrong.
  fireEvent.change(vin, { target: { value: '4Y1SL65848Z411439' } });
  expect(screen.getByText('This isn’t a valid VIN')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /^Make, model, year/ })).toBeNull();

  fireEvent.change(vin, { target: { value: VIN.toLowerCase() } });
  expect(screen.queryByText('This isn’t a valid VIN')).toBeNull();
  expect(vin).toHaveValue(VIN);
  expect(addButton()).toHaveAttribute('aria-disabled', 'true');
  await pick('2021 Ford Bronco');
  fireEvent.click(addButton());

  await waitFor(() =>
    expect(onDone).toHaveBeenCalledWith({
      car: CAR,
      details: { ...detailsOf(2021), vin: VIN },
    }),
  );
  expect(saveCarDetails).toHaveBeenCalledWith(USER, CAR, {
    ...detailsOf(2021),
    vin: VIN,
  });
});

it('drops the VIN when the person goes back to make and model', async () => {
  const { onDone } = renderScreen();
  fireEvent.click(screen.getByRole('tab', { name: 'VIN' }));
  fireEvent.change(screen.getByRole('textbox', { name: /^VIN/ }), {
    target: { value: VIN },
  });
  await pick('2021 Ford Bronco');
  fireEvent.click(screen.getByRole('tab', { name: 'Make, model, year' }));

  expect(picker()).toHaveTextContent('2021 Ford Bronco');
  fireEvent.click(addButton());
  await waitFor(() =>
    expect(onDone).toHaveBeenCalledWith({ car: CAR, details: detailsOf(2021) }),
  );
});

it('pages the search, and says when nothing matches', async () => {
  renderScreen();
  fireEvent.click(picker());
  const dialog = await screen.findByRole('dialog');
  fireEvent.change(within(dialog).getByRole('searchbox'), {
    target: { value: 'bronco' },
  });

  await within(dialog).findByRole('button', { name: '2022 Ford Bronco' });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Show more' }));
  expect(
    await within(dialog).findByRole('button', { name: '2023 Ford Bronco' }),
  ).toBeInTheDocument();
  expect(
    within(dialog).getByRole('button', { name: '2021 Ford Bronco' }),
  ).toBeInTheDocument();
  expect(within(dialog).queryByRole('button', { name: 'Show more' })).toBeNull();

  vi.mocked(searchDeviceDefinitions).mockResolvedValue({
    definitions: [],
    page: 1,
    totalPages: 0,
  });
  fireEvent.change(within(dialog).getByRole('searchbox'), { target: { value: 'zzz' } });
  expect(await within(dialog).findByText('No match found')).toBeInTheDocument();
});

it('keeps the car when its details could not be saved, and saves them on Try again', async () => {
  vi.mocked(saveCarDetails).mockRejectedValueOnce(new Error('din down'));
  const { onDone } = renderScreen();
  await pick('2021 Ford Bronco');
  fireEvent.click(addButton());

  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Couldn’t save the vehicle’s name',
  );
  expect(captureException).toHaveBeenCalledWith(new Error('din down'));
  expect(onDone).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

  await waitFor(() =>
    expect(onDone).toHaveBeenCalledWith({ car: CAR, details: detailsOf(2021) }),
  );
  expect(addCar).toHaveBeenCalledTimes(1);
  expect(saveCarDetails).toHaveBeenCalledTimes(2);
});

it('goes back from a failed save with the car, without its details', async () => {
  vi.mocked(saveCarDetails).mockRejectedValue(new Error('din down'));
  const { onDone, onBack } = renderScreen();
  await pick('2021 Ford Bronco');
  fireEvent.click(addButton());
  await screen.findByRole('alert');

  fireEvent.click(screen.getByRole('button', { name: 'Back' }));

  expect(onDone).toHaveBeenCalledWith({ car: CAR });
  expect(onBack).not.toHaveBeenCalled();
});

it('finishes a car whose DID was not submitted before saving its details', async () => {
  const cause = new Error('directory down');
  vi.mocked(addCar).mockResolvedValue({
    did: CAR,
    finished: false,
    state: 'unfinished',
    error: cause,
  });
  vi.mocked(finishCar).mockRejectedValueOnce(new Error('still down'));
  const { onDone } = renderScreen();
  await pick('2021 Ford Bronco');
  fireEvent.click(addButton());

  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Couldn’t save the vehicle’s name',
  );
  expect(captureException).toHaveBeenCalledWith(cause);
  expect(saveCarDetails).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

  await waitFor(() => expect(onDone).toHaveBeenCalled());
  expect(finishCar).toHaveBeenCalledTimes(2);
  expect(finishCar).toHaveBeenCalledWith(USER, CAR);
  expect(vi.mocked(finishCar).mock.invocationCallOrder[1]).toBeLessThan(
    vi.mocked(saveCarDetails).mock.invocationCallOrder[0],
  );
});

it('says so when the car could not be added, and saves nothing', async () => {
  vi.mocked(addCar).mockRejectedValue(new Error('org host down'));
  const { onDone } = renderScreen();
  await pick('2021 Ford Bronco');
  fireEvent.click(addButton());

  expect(await screen.findByRole('alert')).toHaveTextContent('Couldn’t add a vehicle');
  expect(saveCarDetails).not.toHaveBeenCalled();
  expect(onDone).not.toHaveBeenCalled();
  // The form stays, to add again.
  expect(addButton()).not.toHaveAttribute('aria-disabled');
});

it('adds nothing once the person is sent to sign in', async () => {
  mockValidateSession.mockResolvedValue(null);
  const { onDone } = renderScreen();
  await pick('2021 Ford Bronco');
  fireEvent.click(addButton());

  await waitFor(() => expect(mockValidateSession).toHaveBeenCalled());
  await waitFor(() => expect(addButton()).not.toHaveAttribute('aria-busy'));
  expect(addCar).not.toHaveBeenCalled();
  expect(onDone).not.toHaveBeenCalled();
});

it('goes back without adding anything', () => {
  const { onBack } = renderScreen();
  fireEvent.click(screen.getByRole('button', { name: 'Back' }));
  expect(onBack).toHaveBeenCalled();
  expect(addCar).not.toHaveBeenCalled();
});
