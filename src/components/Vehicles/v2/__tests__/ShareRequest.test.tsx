/* eslint-disable import/first -- vi.mock calls must precede the imports they mock */
import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';

vi.mock('../../../../services/v2/cars', () => ({
  ShareCarsError: class extends Error {
    constructor(
      readonly shared: { car: string }[],
      cause: unknown,
    ) {
      super('stopped', { cause });
    }
  },
  loadCars: vi.fn(),
  addCar: vi.fn(),
  finishCar: vi.fn(),
  carAccess: vi.fn(),
  revoke: vi.fn(),
  shareCars: vi.fn(),
}));
const USER = {
  subOrganizationId: 'sub-jun',
  smartContractAddress: '0x1111111111111111111111111111111111111111',
};
vi.mock('../../../../context/AuthContext', () => ({
  useAuthContext: () => ({ user: USER }),
}));
const APP = 'did:dimo:appappappappappappappapp';
const REDIRECT_URI = 'https://app.example/callback';
const mockCreds: Record<string, unknown> = {};
vi.mock('../../../../context/DevCredentialsContext', () => ({
  useDevCredentials: () => mockCreds,
}));
const mockUi = { setUiState: vi.fn(), setBusy: vi.fn() };
vi.mock('../../../../context/UIManagerContext', () => ({
  useUIManager: () => mockUi,
}));
const mockSend = vi.fn();
vi.mock('../../../../hooks/useSendAuthPayloadToParent', () => ({
  useSendAuthPayloadToParent: () => mockSend,
}));
vi.mock('../../../../utils/messageHandler', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../../utils/messageHandler')>()),
  backToThirdParty: vi.fn(),
}));
vi.mock('../../../../utils/errorUtils', () => ({ sendErrorToParent: vi.fn() }));
vi.mock('@sentry/react', () => ({ captureException: vi.fn() }));

import {
  addCar,
  carAccess,
  loadCars,
  ShareCarsError,
  shareCars,
} from '../../../../services/v2/cars';
import { backToThirdParty } from '../../../../utils/messageHandler';
import { sendErrorToParent } from '../../../../utils/errorUtils';
import { getDefaultExpirationDate } from '../../../../utils/dateUtils';
import { UiStates } from '../../../../enums';
import { shortDid } from '../CarList';
import { ShareRequest } from '../ShareRequest';

const GRANTEE = 'did:dimo:granteegranteegranteegra';
const CAR = 'did:dimo:carcarcarcarcarcarcarcarca';
const OTHER = 'did:dimo:othercarothercarothercar';
const UNFINISHED = 'did:dimo:unfinishedunfinishedunfin';
const END = new Date('2027-06-01T00:00:00Z');

beforeEach(() => {
  Object.keys(mockCreds).forEach((key) => delete mockCreds[key]);
  Object.assign(mockCreds, {
    clientId: APP,
    redirectUri: REDIRECT_URI,
    utm: 'utm_source=x',
    expirationDate: BigInt(END.getTime() / 1000),
  });
  vi.mocked(loadCars).mockResolvedValue([
    { did: CAR, finished: true },
    { did: OTHER, finished: true },
    { did: UNFINISHED, finished: false },
  ]);
  vi.mocked(shareCars).mockImplementation(async (_, { cars }) =>
    cars.map((car) => ({
      car,
      uri: `at://x/network.dimo.delegation/${car}`,
      pending: false,
    })),
  );
  mockSend.mockImplementation((extra: object, onSuccess: (payload: object) => void) =>
    onSuccess({ token: 'jwt', walletAddress: USER.smartContractAddress, ...extra }),
  );
});

const choose = async (did: string) =>
  fireEvent.click(
    within((await screen.findByText(shortDid(did))).closest('div')!).getByRole(
      'checkbox',
    ),
  );

it('shows the grantee DID and what it can read', async () => {
  Object.assign(mockCreds, { grantee: GRANTEE, permissions: '1001' });
  render(<ShareRequest />);

  expect(screen.getByText(GRANTEE)).toBeInTheDocument();
  expect(screen.getByText('Vehicle data')).toBeInTheDocument();
  expect(screen.getByText('Precise location')).toBeInTheDocument();
  expect(
    screen.getByRole('heading', {
      name: `${shortDid(GRANTEE)} wants access to your vehicles`,
    }),
  ).toBeInTheDocument();
  expect(await screen.findByText(shortDid(CAR))).toBeInTheDocument();
});

it('shares the chosen cars with the parsed request, then returns to the app', async () => {
  Object.assign(mockCreds, { grantee: GRANTEE, permissions: '10000001' });
  render(<ShareRequest />);

  await choose(CAR);
  await choose(OTHER);
  fireEvent.click(screen.getByRole('button', { name: 'Share 2 vehicles' }));

  await waitFor(() => expect(backToThirdParty).toHaveBeenCalled());
  expect(shareCars).toHaveBeenCalledWith(USER, {
    cars: [CAR, OTHER],
    to: GRANTEE,
    abilities: ['telemetry:read', 'location:approximate'],
    validTo: END,
    client: APP,
  });
  expect(mockSend).toHaveBeenCalledWith(
    { sharedVehicles: [CAR, OTHER] },
    expect.any(Function),
  );
  expect(backToThirdParty).toHaveBeenCalledWith(
    {
      token: 'jwt',
      walletAddress: USER.smartContractAddress,
      sharedVehicles: [CAR, OTHER],
    },
    REDIRECT_URI,
    'utm_source=x',
    expect.any(Function),
  );
  // Embedded, the page stays: it moves on to the done screen, so nothing is shared twice.
  vi.mocked(backToThirdParty).mock.calls[0][3]!();
  expect(mockUi.setUiState).toHaveBeenCalledWith(UiStates.SUCCESS);
});

it('grants the app itself when the request names no grantee, with no end date by default', async () => {
  Object.assign(mockCreds, {
    abilities: 'documents:read',
    permissions: '11',
    expirationDate: getDefaultExpirationDate(),
  });
  render(<ShareRequest />);

  await choose(CAR);
  fireEvent.click(screen.getByRole('button', { name: 'Share 1 vehicle' }));

  await waitFor(() => expect(shareCars).toHaveBeenCalled());
  expect(shareCars).toHaveBeenCalledWith(USER, {
    cars: [CAR],
    to: APP,
    abilities: ['documents:read'],
    client: APP,
  });
});

it('refuses a request for what the login cannot share, and only offers Cancel', async () => {
  Object.assign(mockCreds, { permissions: '11' });
  render(<ShareRequest />);

  expect(screen.getByRole('alert')).toHaveTextContent('Lock and unlock');
  expect(screen.queryByRole('button', { name: /Share/ })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

  expect(sendErrorToParent).toHaveBeenCalledWith(
    'User cancelled vehicle sharing',
    REDIRECT_URI,
    'utm_source=x',
    mockUi.setUiState,
  );
  expect(shareCars).not.toHaveBeenCalled();
});

it('names a refused v2 ability as sent', async () => {
  Object.assign(mockCreds, { abilities: 'telemetry:read,command:lock' });
  render(<ShareRequest />);

  expect(screen.getByRole('alert')).toHaveTextContent('command:lock');
});

it('keeps the screen and says so when sharing fails', async () => {
  Object.assign(mockCreds, { permissions: '1' });
  vi.mocked(shareCars).mockRejectedValue(new Error('org host down'));
  render(<ShareRequest />);

  await choose(CAR);
  fireEvent.click(screen.getByRole('button', { name: 'Share 1 vehicle' }));

  expect(await screen.findByText('Couldn’t share your vehicles')).toBeInTheDocument();
  expect(mockSend).not.toHaveBeenCalled();
  expect(backToThirdParty).not.toHaveBeenCalled();
});

it('keeps cars shared before a failure out of the retry, and reports them with the rest', async () => {
  Object.assign(mockCreds, { permissions: '1' });
  vi.mocked(shareCars).mockRejectedValueOnce(
    new ShareCarsError(
      [{ car: CAR, uri: 'at://x/y/1', pending: false }],
      new Error('down'),
    ),
  );
  render(<ShareRequest />);

  await choose(CAR);
  await choose(OTHER);
  fireEvent.click(screen.getByRole('button', { name: 'Share 2 vehicles' }));

  expect(await screen.findByText('Couldn’t share your vehicles')).toBeInTheDocument();
  expect(
    screen.queryByText('Nothing was shared. Check your connection and try again.'),
  ).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

  await waitFor(() => expect(backToThirdParty).toHaveBeenCalled());
  expect(vi.mocked(shareCars).mock.calls.map(([, req]) => req.cars)).toEqual([
    [CAR, OTHER],
    [OTHER],
  ]);
  expect(mockSend).toHaveBeenCalledWith(
    { sharedVehicles: [CAR, OTHER] },
    expect.any(Function),
  );
});

it('offers no checkbox for an unfinished car', async () => {
  Object.assign(mockCreds, { permissions: '1' });
  render(<ShareRequest />);

  const unfinished = (await screen.findByText(shortDid(UNFINISHED))).closest('div')!;
  expect(within(unfinished).queryByRole('checkbox')).not.toBeInTheDocument();
});

it('reads the list again after a car is added', async () => {
  Object.assign(mockCreds, { permissions: '1' });
  vi.mocked(addCar).mockResolvedValue({
    did: 'did:dimo:newnewnewnewnewnewnewnewn',
    finished: true,
  });
  render(<ShareRequest />);

  await screen.findByText(shortDid(CAR));
  fireEvent.click(screen.getByRole('button', { name: 'Add a vehicle' }));

  await waitFor(() => expect(loadCars).toHaveBeenCalledTimes(2));
});

it('manages a car and comes back to the request', async () => {
  Object.assign(mockCreds, { permissions: '1' });
  vi.mocked(carAccess).mockResolvedValue([]);
  render(<ShareRequest />);

  fireEvent.click(
    await screen.findByRole('button', { name: `Manage sharing for ${shortDid(CAR)}` }),
  );
  expect(await screen.findByText('No one else has access.')).toBeInTheDocument();
  expect(carAccess).toHaveBeenCalledWith(USER, CAR);

  fireEvent.click(screen.getByRole('button', { name: 'Back' }));
  expect(await screen.findByText(shortDid(CAR))).toBeInTheDocument();
  expect(loadCars).toHaveBeenCalledTimes(1);
});

it('offers to try again when the cars could not be read', async () => {
  Object.assign(mockCreds, { permissions: '1' });
  vi.mocked(loadCars)
    .mockRejectedValueOnce(new Error('org host down'))
    .mockResolvedValueOnce([{ did: CAR, finished: true }]);
  render(<ShareRequest />);

  expect(await screen.findByText('Couldn’t load your vehicles')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

  expect(await screen.findByText(shortDid(CAR))).toBeInTheDocument();
});
