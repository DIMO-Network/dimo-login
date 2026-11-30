/* eslint-disable import/first -- vi.mock calls must precede the imports they mock */
import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

vi.mock('../../../../services/v2/cars', () => ({
  carAccess: vi.fn(),
  revoke: vi.fn(),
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

import { carAccess, emailSessionForCars, revoke } from '../../../../services/v2/cars';
import { ManageCar } from '../ManageCar';

const USER = { subOrganizationId: 'sub-jun' };
const PERSON = 'did:dimo:personpersonpersonperson';
const CAR = 'did:dimo:carcarcarcarcarcarcarcarca';
const APP = 'did:dimo:appappappappappappappapp';
const PARTNER = 'did:dimo:partnerpartnerpartnerpa';
const OWN = `at://${PERSON}/network.dimo.delegation/3kabc`;
const BELOW = `at://${APP}/network.dimo.delegation/3kdef`;

const grant = {
  to: APP,
  from: PERSON,
  abilities: ['telemetry:read', 'location:precise'],
  uri: OWN,
  revocable: true,
};
const redelegated = {
  to: PARTNER,
  from: APP,
  abilities: ['telemetry:read'],
  uri: BELOW,
  revocable: false,
};

beforeEach(() => {
  mockValidateSession.mockResolvedValue(true);
  vi.mocked(emailSessionForCars).mockResolvedValue(true);
});

it('lists who can reach the car and what they can read', async () => {
  vi.mocked(carAccess).mockResolvedValue([grant, redelegated]);
  render(<ManageCar user={USER} car={CAR} onBack={vi.fn()} />);

  const app = (await screen.findByText(APP)).closest('li')!;
  expect(within(app).getByText('Vehicle data and Precise location')).toBeInTheDocument();
  expect(within(app).getByRole('button', { name: 'Stop sharing' })).toBeInTheDocument();
  const partner = screen.getByText(PARTNER).closest('li')!;
  expect(within(partner).queryByRole('button')).not.toBeInTheDocument();
  expect(carAccess).toHaveBeenCalledWith(USER, CAR);
});

// The org host lists live grants with `refused` set when they give nothing now
// (an ended one is not_valid): they are left out of "Who has access" (M1).
it('leaves out grants that give no access now', async () => {
  vi.mocked(carAccess).mockResolvedValue([
    grant,
    { ...redelegated, refused: 'not_valid' },
  ]);
  render(<ManageCar user={USER} car={CAR} onBack={vi.fn()} />);

  expect(await screen.findByText(APP)).toBeInTheDocument();
  expect(screen.queryByText(PARTNER)).toBeNull();
  expect(screen.getAllByRole('listitem')).toHaveLength(1);
});

it('says no one has access when every grant gives nothing now', async () => {
  vi.mocked(carAccess).mockResolvedValue([{ ...grant, refused: 'not_valid' }]);
  render(<ManageCar user={USER} car={CAR} onBack={vi.fn()} />);

  expect(await screen.findByText('No one else has access.')).toBeInTheDocument();
  expect(screen.queryByText(APP)).toBeNull();
  expect(screen.queryByRole('button', { name: 'Stop sharing' })).toBeNull();
});

it('revokes a grant and reads the access again', async () => {
  vi.mocked(carAccess).mockResolvedValueOnce([grant]).mockResolvedValueOnce([]);
  vi.mocked(revoke).mockResolvedValue(undefined);
  render(<ManageCar user={USER} car={CAR} onBack={vi.fn()} />);

  fireEvent.click(await screen.findByRole('button', { name: 'Stop sharing' }));

  expect(await screen.findByText('No one else has access.')).toBeInTheDocument();
  expect(revoke).toHaveBeenCalledWith(USER, OWN);
  expect(carAccess).toHaveBeenCalledTimes(2);
});

it('keeps the grant and says so when revoking fails', async () => {
  vi.mocked(carAccess).mockResolvedValue([grant]);
  vi.mocked(revoke).mockRejectedValue(new Error('org host down'));
  render(<ManageCar user={USER} car={CAR} onBack={vi.fn()} />);

  fireEvent.click(await screen.findByRole('button', { name: 'Stop sharing' }));

  expect(await screen.findByRole('alert')).toHaveTextContent('Couldn’t change sharing');
  expect(screen.getByText(APP)).toBeInTheDocument();
  expect(carAccess).toHaveBeenCalledTimes(1);
});

it('offers to try again when the access could not be read', async () => {
  vi.mocked(carAccess)
    .mockRejectedValueOnce(new Error('org host down'))
    .mockResolvedValueOnce([grant]);
  render(<ManageCar user={USER} car={CAR} onBack={vi.fn()} />);

  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Couldn’t load who has access',
  );
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

  expect(await screen.findByText(APP)).toBeInTheDocument();
});

it('goes back', async () => {
  vi.mocked(carAccess).mockResolvedValue([]);
  const onBack = vi.fn();
  render(<ManageCar user={USER} car={CAR} onBack={onBack} />);

  fireEvent.click(screen.getByRole('button', { name: 'Back' }));
  expect(onBack).toHaveBeenCalled();
  await waitFor(() => expect(carAccess).toHaveBeenCalled());
});

describe('the session check', () => {
  it('runs before the access is read, and reads nothing once the person is sent to sign in', async () => {
    mockValidateSession.mockResolvedValue(null);
    render(<ManageCar user={USER} car={CAR} onBack={vi.fn()} />);

    await waitFor(() => expect(mockValidateSession).toHaveBeenCalledTimes(1));
    await act(async () => {});
    expect(carAccess).not.toHaveBeenCalled();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('runs before a revoke, which then neither revokes nor reads again', async () => {
    vi.mocked(carAccess).mockResolvedValue([grant]);
    render(<ManageCar user={USER} car={CAR} onBack={vi.fn()} />);
    const stop = await screen.findByRole('button', { name: 'Stop sharing' });
    mockValidateSession.mockResolvedValue(null);

    fireEvent.click(stop);

    await waitFor(() => expect(mockValidateSession).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(stop).not.toHaveAttribute('aria-busy'));
    expect(revoke).not.toHaveBeenCalled();
    expect(carAccess).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('runs before the revoke, and again before the access is read again', async () => {
    vi.mocked(carAccess).mockResolvedValueOnce([grant]).mockResolvedValueOnce([]);
    vi.mocked(revoke).mockResolvedValue(undefined);
    render(<ManageCar user={USER} car={CAR} onBack={vi.fn()} />);

    fireEvent.click(await screen.findByRole('button', { name: 'Stop sharing' }));

    expect(await screen.findByText('No one else has access.')).toBeInTheDocument();
    const [, beforeRevoke, beforeRead] = mockValidateSession.mock.invocationCallOrder;
    expect(beforeRevoke).toBeLessThan(vi.mocked(revoke).mock.invocationCallOrder[0]);
    expect(beforeRead).toBeLessThan(vi.mocked(carAccess).mock.invocationCallOrder[1]);
  });
});
