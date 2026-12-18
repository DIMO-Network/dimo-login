/* eslint-disable import/first -- vi.mock calls must precede the imports they mock */
import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

vi.mock('../../../../services/v2/cars', async (importOriginal) => ({
  canShare: (await importOriginal<typeof import('../../../../services/v2/cars')>())
    .canShare,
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
  emailSessionForCars: vi.fn(),
}));
const USER = {
  subOrganizationId: 'sub-jun',
  smartContractAddress: '0x1111111111111111111111111111111111111111',
};
// useCarSession is the real one, over these.
const mockValidateSession = vi.fn();
vi.mock('../../../../context/AuthContext', () => ({
  useAuthContext: () => ({ user: USER, validateSession: mockValidateSession }),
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
// The login's own answer, which a share from an app DID must never send.
const mockSendLogin = vi.fn();
vi.mock('../../../../hooks/useSendAuthPayloadToParent', () => ({
  useSendAuthPayloadToParent: () => mockSendLogin,
}));
vi.mock('../../../../utils/messageHandler', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../../utils/messageHandler')>()),
  backToThirdParty: vi.fn(),
  sendMessageToReferrer: vi.fn(),
}));
vi.mock('../../../../utils/errorUtils', () => ({ sendErrorToParent: vi.fn() }));
// The sign-in code a share with the app's key (jkt) carries (appSignIn.test).
vi.mock('../../../../services/v2/appSignIn', () => ({ signInCodeForApp: vi.fn() }));
vi.mock('@sentry/react', () => ({ captureException: vi.fn() }));
vi.mock('../../../../services/v2/carDetails', () => ({
  carDetailsEnabled: vi.fn(),
  loadCarDetails: vi.fn(),
}));
// The add-a-vehicle screen (AddCarDetails.test), as what it ends with.
vi.mock('../AddCarDetails', () => ({
  AddCarDetails: ({
    onDone,
    onBack,
  }: {
    onDone: (added: { car: string; details?: object }) => void;
    onBack: () => void;
  }) => (
    <div>
      <button type="button" onClick={() => onDone({ car: NEW_CAR, details: FRESH })}>
        stub: added
      </button>
      <button type="button" onClick={onBack}>
        stub: back
      </button>
    </div>
  ),
}));

// The delete flow (DeleteCar.test), as how it ends.
vi.mock('../DeleteCar', () => ({
  DeleteCar: ({ onDone }: { onDone: () => void }) => (
    <button type="button" onClick={onDone}>
      stub: deleted
    </button>
  ),
}));

// Receiving a car (ReceiveCar.test), as how it ends.
vi.mock('../ReceiveCar', () => ({
  ReceiveCar: ({ onCancel, onDone }: { onCancel: () => void; onDone: () => void }) => (
    <div>
      <button type="button" onClick={onDone}>
        stub: received
      </button>
      <button type="button" onClick={onCancel}>
        stub: not now
      </button>
    </div>
  ),
}));

import { captureException } from '@sentry/react';
import { signInCodeForApp } from '../../../../services/v2/appSignIn';
import { carDetailsEnabled, loadCarDetails } from '../../../../services/v2/carDetails';
import {
  addCar,
  carAccess,
  emailSessionForCars,
  loadCars,
  ShareCarsError,
  shareCars,
} from '../../../../services/v2/cars';
import { UiStates } from '../../../../enums';
import {
  backToThirdParty,
  sendMessageToReferrer,
} from '../../../../utils/messageHandler';
import { sendErrorToParent } from '../../../../utils/errorUtils';
import { getDefaultExpirationDate } from '../../../../utils/dateUtils';
import { formatDate } from '../../../../i18n/format';
import { shortDid } from '../CarList';
import { ShareRequest } from '../ShareRequest';

const GRANTEE = 'did:dimo:granteegranteegranteegra';
const CAR = 'did:dimo:carcarcarcarcarcarcarcarca';
const OTHER = 'did:dimo:othercarothercarothercar';
const UNFINISHED = 'did:dimo:unfinishedunfinishedunfin';
const END = new Date('2027-06-01T00:00:00Z');
const NEW_CAR = 'did:dimo:newcarnewcarnewcarnewcarn';
const FRESH = { name: 'Fresh car', make: 'Ford', model: 'Bronco', year: 2022 };
const WEEKEND = { name: 'Weekend car', make: 'Ford', model: 'Bronco', year: 2021 };

beforeEach(() => {
  sessionStorage.clear();
  vi.mocked(carDetailsEnabled).mockReturnValue(false);
  vi.mocked(loadCarDetails).mockResolvedValue({});
  mockValidateSession.mockResolvedValue(true);
  vi.mocked(emailSessionForCars).mockResolvedValue(true);
  Object.keys(mockCreds).forEach((key) => delete mockCreds[key]);
  Object.assign(mockCreds, {
    clientId: APP,
    redirectUri: REDIRECT_URI,
    utm: 'utm_source=x',
    expirationDate: BigInt(END.getTime() / 1000),
  });
  vi.mocked(loadCars).mockResolvedValue([
    { did: CAR, finished: true, state: 'active' },
    { did: OTHER, finished: true, state: 'active' },
    { did: UNFINISHED, finished: false, state: 'unfinished' },
  ]);
  vi.mocked(shareCars).mockImplementation(async (_, { cars }) =>
    cars.map((car) => ({
      car,
      uri: `at://x/network.dimo.delegation/${car}`,
      pending: false,
    })),
  );
});

const grantOf = (car: string) => `at://x/network.dimo.delegation/${car}`;
// Nothing of a login: no token, code, JWT, wallet or email.
const LOGIN_KEYS = ['token', 'code', 'jwt', 'access_token', 'walletAddress', 'email'];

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
});

it('returns only the share result to the redirect: the cars and their grants, no login', async () => {
  Object.assign(mockCreds, { permissions: '1' });
  render(<ShareRequest />);

  await choose(CAR);
  await choose(OTHER);
  fireEvent.click(screen.getByRole('button', { name: 'Share 2 vehicles' }));

  await waitFor(() => expect(backToThirdParty).toHaveBeenCalled());
  const [payload, redirect, utm, onEmbed] = vi.mocked(backToThirdParty).mock.calls[0];
  expect(payload).toEqual({
    sharedVehicles: `${CAR},${OTHER}`,
    grants: `${grantOf(CAR)},${grantOf(OTHER)}`,
  });
  expect([redirect, utm]).toEqual([REDIRECT_URI, 'utm_source=x']);
  expect(sendMessageToReferrer).toHaveBeenCalledTimes(1);
  const [message, to] = vi.mocked(sendMessageToReferrer).mock.calls[0];
  expect(message).toEqual({
    eventType: 'authResponse',
    sharedVehicles: [CAR, OTHER],
    grants: [grantOf(CAR), grantOf(OTHER)],
  });
  expect(to).toBe(REDIRECT_URI);
  for (const key of LOGIN_KEYS) {
    expect(payload).not.toHaveProperty(key);
    expect(message).not.toHaveProperty(key);
  }
  expect(mockSendLogin).not.toHaveBeenCalled();

  // Embedded, the page stays: it shows the share done, so nothing is shared twice.
  act(() => onEmbed!());
  expect(
    screen.getByRole('heading', { name: `Shared 2 vehicles with ${shortDid(APP)}` }),
  ).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Share/ })).not.toBeInTheDocument();
});

// The app exchanging a grant to itself is the caller, and dauth refuses a client
// assertion naming the caller: such a grant carries no client allowlist (C1).
it('grants the app itself when the request names no grantee, with no end date and no client allowlist', async () => {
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
  });
});

it('sends no client allowlist when the grantee is the app itself', async () => {
  Object.assign(mockCreds, { grantee: APP, permissions: '1' });
  render(<ShareRequest />);

  await choose(CAR);
  fireEvent.click(screen.getByRole('button', { name: 'Share 1 vehicle' }));

  await waitFor(() => expect(shareCars).toHaveBeenCalled());
  expect(vi.mocked(shareCars).mock.calls[0][1]).not.toHaveProperty('client');
  expect(vi.mocked(shareCars).mock.calls[0][1].to).toBe(APP);
});

it("shows when the access ends: the request's end date", async () => {
  Object.assign(mockCreds, { grantee: GRANTEE, permissions: '1' });
  render(<ShareRequest />);

  expect(screen.getByText('How long')).toBeInTheDocument();
  expect(screen.getByText(`Until ${formatDate(END)}`)).toBeInTheDocument();
  await screen.findByText(shortDid(CAR));
});

it('shows when the access ends: no end date', async () => {
  Object.assign(mockCreds, {
    grantee: GRANTEE,
    permissions: '1',
    expirationDate: getDefaultExpirationDate(),
  });
  render(<ShareRequest />);

  expect(screen.getByText('How long')).toBeInTheDocument();
  expect(screen.getByText('No end date')).toBeInTheDocument();
  await screen.findByText(shortDid(CAR));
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
  expect(sendMessageToReferrer).not.toHaveBeenCalled();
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
  expect(vi.mocked(backToThirdParty).mock.calls[0][0]).toEqual({
    sharedVehicles: `${CAR},${OTHER}`,
    grants: `at://x/y/1,${grantOf(OTHER)}`,
  });
});

it('cancels as before when nothing was shared', async () => {
  Object.assign(mockCreds, { permissions: '1' });
  render(<ShareRequest />);

  await screen.findByText(shortDid(CAR));
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

  expect(sendErrorToParent).toHaveBeenCalledWith(
    'User cancelled vehicle sharing',
    REDIRECT_URI,
    'utm_source=x',
    mockUi.setUiState,
  );
  expect(backToThirdParty).not.toHaveBeenCalled();
});

describe('after a share that stopped partway', () => {
  const stopAfterCar = async () => {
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
    return screen.findByRole('alert');
  };

  it('names the cars already shared in the error', async () => {
    const alert = await stopAfterCar();

    expect(alert).toHaveTextContent('Couldn’t share your vehicles');
    expect(within(alert).getByText('Already shared')).toBeInTheDocument();
    expect(within(alert).getByText(shortDid(CAR))).toBeInTheDocument();
    expect(within(alert).queryByText(shortDid(OTHER))).toBeNull();
  });

  it('Cancel answers with what was shared, not "cancelled"', async () => {
    await stopAfterCar();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(sendErrorToParent).not.toHaveBeenCalled();
    expect(sendMessageToReferrer).toHaveBeenCalledWith(
      { eventType: 'authResponse', sharedVehicles: [CAR], grants: ['at://x/y/1'] },
      REDIRECT_URI,
    );
    const [payload, redirect, utm, onEmbed] = vi.mocked(backToThirdParty).mock.calls[0];
    expect(payload).toEqual({ sharedVehicles: CAR, grants: 'at://x/y/1' });
    expect([redirect, utm]).toEqual([REDIRECT_URI, 'utm_source=x']);
    expect(shareCars).toHaveBeenCalledTimes(1);

    act(() => onEmbed!());
    expect(
      screen.getByRole('heading', { name: `Shared 1 vehicle with ${shortDid(APP)}` }),
    ).toBeInTheDocument();
  });
});

it('offers no checkbox for an unfinished car', async () => {
  Object.assign(mockCreds, { permissions: '1' });
  render(<ShareRequest />);

  const unfinished = (await screen.findByText(shortDid(UNFINISHED))).closest('div')!;
  expect(within(unfinished).queryByRole('checkbox')).not.toBeInTheDocument();
});

describe('receiving a vehicle', () => {
  it('opens from the list, and the list is read again once it’s done', async () => {
    Object.assign(mockCreds, { permissions: '1' });
    render(<ShareRequest />);

    fireEvent.click(await screen.findByRole('button', { name: 'Receive a vehicle' }));
    fireEvent.click(await screen.findByRole('button', { name: 'stub: received' }));

    expect(
      await screen.findByRole('button', { name: 'Receive a vehicle' }),
    ).toBeInTheDocument();
    await waitFor(() => expect(loadCars).toHaveBeenCalledTimes(2));
  });

  it('comes back to the list as it was when cancelled', async () => {
    Object.assign(mockCreds, { permissions: '1' });
    render(<ShareRequest />);

    fireEvent.click(await screen.findByRole('button', { name: 'Receive a vehicle' }));
    fireEvent.click(await screen.findByRole('button', { name: 'stub: not now' }));

    expect(
      await screen.findByRole('button', { name: 'Receive a vehicle' }),
    ).toBeInTheDocument();
    expect(loadCars).toHaveBeenCalledTimes(1);
  });
});

describe('deleted and sold cars', () => {
  const SOFT = 'did:dimo:softsoftsoftsoftsoftsoft';
  const HARD = 'did:dimo:hardhardhardhardhardhard';
  const SOLD = 'did:dimo:soldsoldsoldsoldsoldsold';
  const gone = [
    { did: SOFT, finished: true, state: 'deleted-soft' as const, deletedAt: END },
    { did: HARD, finished: true, state: 'deleted-hard' as const, deletedAt: END },
    { did: SOLD, finished: true, state: 'sold' as const },
  ];
  const rowOf = async (did: string) =>
    (await screen.findByText(shortDid(did))).closest('div')!;

  it('offers only the active cars: deleted and sold ones are listed to manage, never to share', async () => {
    Object.assign(mockCreds, { permissions: '1' });
    vi.mocked(loadCars).mockResolvedValue([
      { did: CAR, finished: true, state: 'active' },
      ...gone,
    ]);
    vi.mocked(carAccess).mockResolvedValue([]);
    render(<ShareRequest />);

    await choose(CAR);
    for (const { did } of gone) {
      const row = await rowOf(did);
      expect(within(row).queryByRole('checkbox')).not.toBeInTheDocument();
      expect(
        within(row).getByRole('button', { name: `Manage sharing for ${shortDid(did)}` }),
      ).toBeInTheDocument();
    }
    expect(screen.getAllByRole('checkbox')).toHaveLength(1);

    fireEvent.click(screen.getByRole('button', { name: 'Share 1 vehicle' }));
    await waitFor(() => expect(backToThirdParty).toHaveBeenCalled());
    expect(vi.mocked(shareCars).mock.calls).toHaveLength(1);
    expect(vi.mocked(shareCars).mock.calls[0][1].cars).toEqual([CAR]);
  });

  it('offers nothing, and no hint to choose, when every car is deleted or sold', async () => {
    Object.assign(mockCreds, { permissions: '1' });
    vi.mocked(loadCars).mockResolvedValue(gone);
    render(<ShareRequest />);

    for (const { did } of gone) await rowOf(did);
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(screen.queryByText('Choose at least one vehicle to share.')).toBeNull();
    expect(screen.getByRole('button', { name: 'Select a vehicle' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    expect(shareCars).not.toHaveBeenCalled();
  });

  it.each(gone.map(({ did, state }) => [state, did] as const))(
    'drops a chosen car from the share once the list reads it %s',
    async (state, did) => {
      Object.assign(mockCreds, { permissions: '1' });
      vi.mocked(addCar).mockResolvedValue({
        did: NEW_CAR,
        finished: true,
        state: 'active',
      });
      vi.mocked(loadCars)
        .mockResolvedValueOnce([
          { did: CAR, finished: true, state: 'active' },
          { did, finished: true, state: 'active' },
        ])
        .mockResolvedValueOnce([
          { did: CAR, finished: true, state: 'active' },
          gone.find((car) => car.did === did)!,
        ]);
      render(<ShareRequest />);

      await choose(CAR);
      await choose(did);
      expect(
        screen.getByRole('button', { name: 'Share 2 vehicles' }),
      ).toBeInTheDocument();
      // Adding a car reads the list again: the other car is no longer active.
      fireEvent.click(screen.getByRole('button', { name: 'Add a vehicle' }));
      await waitFor(() => expect(loadCars).toHaveBeenCalledTimes(2));
      await waitFor(() =>
        expect(
          within(screen.getByText(shortDid(did)).closest('div')!).queryByRole('checkbox'),
        ).toBeNull(),
      );

      fireEvent.click(screen.getByRole('button', { name: 'Share 1 vehicle' }));
      await waitFor(() => expect(backToThirdParty).toHaveBeenCalled());
      expect(vi.mocked(shareCars).mock.calls[0][1].cars).toEqual([CAR]);
    },
  );
});

it('reads the list again after a car is added', async () => {
  Object.assign(mockCreds, { permissions: '1' });
  vi.mocked(addCar).mockResolvedValue({
    did: 'did:dimo:newnewnewnewnewnewnewnewn',
    finished: true,
    state: 'active',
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

it('deletes an active car from Manage, then reads the list again', async () => {
  Object.assign(mockCreds, { permissions: '1' });
  vi.mocked(carAccess).mockResolvedValue([]);
  render(<ShareRequest />);

  fireEvent.click(
    await screen.findByRole('button', { name: `Manage sharing for ${shortDid(CAR)}` }),
  );
  vi.mocked(loadCars).mockResolvedValue([
    { did: CAR, finished: true, state: 'deleted-hard', deletedAt: new Date() },
    { did: OTHER, finished: true, state: 'active' },
  ]);
  fireEvent.click(await screen.findByRole('button', { name: 'Delete vehicle' }));
  fireEvent.click(await screen.findByRole('button', { name: 'stub: deleted' }));

  const row = (await screen.findByText('Deleted')).closest('div')!;
  expect(within(row).getByText(shortDid(CAR))).toBeInTheDocument();
  expect(loadCars).toHaveBeenCalledTimes(2);
});

// It may be deleted (or its deletion unconfirmed): never shared from what was
// chosen before, even when the list can't be read again.
it('unchooses a car the delete flow handed back, even when the list can’t be read again', async () => {
  Object.assign(mockCreds, { permissions: '1' });
  vi.mocked(carAccess).mockResolvedValue([]);
  render(<ShareRequest />);
  await choose(CAR);
  await choose(OTHER);

  fireEvent.click(
    screen.getByRole('button', { name: `Manage sharing for ${shortDid(CAR)}` }),
  );
  vi.mocked(loadCars).mockRejectedValueOnce(new Error('org host down'));
  fireEvent.click(await screen.findByRole('button', { name: 'Delete vehicle' }));
  fireEvent.click(await screen.findByRole('button', { name: 'stub: deleted' }));

  expect(await screen.findByText('Couldn’t load your vehicles')).toBeInTheDocument();
  // Read again, the car is still active (a deletion that didn't apply): not chosen.
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  const row = (await screen.findByText(shortDid(CAR))).closest('div')!;
  expect(within(row).getByRole('checkbox')).not.toBeChecked();
  expect(
    within((await screen.findByText(shortDid(OTHER))).closest('div')!).getByRole(
      'checkbox',
    ),
  ).toBeChecked();
  fireEvent.click(screen.getByRole('button', { name: /^Share/ }));
  await waitFor(() => expect(shareCars).toHaveBeenCalled());
  expect(vi.mocked(shareCars).mock.calls[0][1].cars).toEqual([OTHER]);
});

it('offers no Delete for a car that is already deleted', async () => {
  Object.assign(mockCreds, { permissions: '1' });
  vi.mocked(carAccess).mockResolvedValue([]);
  vi.mocked(loadCars).mockResolvedValue([
    { did: CAR, finished: true, state: 'deleted-soft', deletedAt: new Date() },
  ]);
  render(<ShareRequest />);

  fireEvent.click(
    await screen.findByRole('button', { name: `Manage sharing for ${shortDid(CAR)}` }),
  );

  expect(await screen.findByText('No one else has access.')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Delete vehicle' })).toBeNull();
});

it('offers to try again when the cars could not be read', async () => {
  Object.assign(mockCreds, { permissions: '1' });
  vi.mocked(loadCars)
    .mockRejectedValueOnce(new Error('org host down'))
    .mockResolvedValueOnce([{ did: CAR, finished: true, state: 'active' }]);
  render(<ShareRequest />);

  expect(await screen.findByText('Couldn’t load your vehicles')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

  expect(await screen.findByText(shortDid(CAR))).toBeInTheDocument();
});

// Every car action checks the session first, as the signing screens do: a
// session near its end is renewed, or the person is sent to sign in (the
// check then returns null) and the action stops without a car call or an error.
describe('the session check', () => {
  beforeEach(() => {
    Object.assign(mockCreds, { permissions: '1' });
  });

  it('runs before the cars are read', async () => {
    render(<ShareRequest />);

    expect(await screen.findByText(shortDid(CAR))).toBeInTheDocument();
    expect(mockValidateSession).toHaveBeenCalledTimes(1);
    expect(mockValidateSession.mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(loadCars).mock.invocationCallOrder[0],
    );
  });

  it('reads no cars, and shows no error, once the person is sent to sign in', async () => {
    mockValidateSession.mockResolvedValue(null);
    render(<ShareRequest />);

    await waitFor(() => expect(mockValidateSession).toHaveBeenCalled());
    await act(async () => {});
    expect(loadCars).not.toHaveBeenCalled();
    expect(emailSessionForCars).not.toHaveBeenCalled();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('sends an email session without the time a car call needs to the code step', async () => {
    vi.mocked(emailSessionForCars).mockResolvedValue(false);
    render(<ShareRequest />);

    await waitFor(() =>
      expect(mockUi.setUiState).toHaveBeenCalledWith(UiStates.OTP_INPUT),
    );
    expect(emailSessionForCars).toHaveBeenCalledWith(USER.subOrganizationId);
    expect(loadCars).not.toHaveBeenCalled();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('runs before sharing, and shares nothing once the person is sent to sign in', async () => {
    render(<ShareRequest />);
    await choose(CAR);
    mockValidateSession.mockResolvedValue(null);

    fireEvent.click(screen.getByRole('button', { name: 'Share 1 vehicle' }));

    await waitFor(() => expect(mockValidateSession).toHaveBeenCalledTimes(2));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Share 1 vehicle' })).not.toHaveAttribute(
        'aria-busy',
      ),
    );
    expect(shareCars).not.toHaveBeenCalled();
    expect(backToThirdParty).not.toHaveBeenCalled();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(mockUi.setBusy).toHaveBeenLastCalledWith(false);
  });

  it('runs before Try again reads the cars', async () => {
    vi.mocked(loadCars).mockRejectedValueOnce(new Error('no_session'));
    render(<ShareRequest />);
    expect(await screen.findByText('Couldn’t load your vehicles')).toBeInTheDocument();
    mockValidateSession.mockResolvedValue(null);

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    await waitFor(() => expect(mockValidateSession).toHaveBeenCalledTimes(2));
    expect(loadCars).toHaveBeenCalledTimes(1);
  });
});

// The code step (an email session without the time a car call needs) unmounts
// the screen; the cars a share granted before it must neither be shared again
// nor left out of the answer by the screen that comes back after the code.
describe('a share that stopped partway, across the code step', () => {
  const stopThenCodeStep = async () => {
    Object.assign(mockCreds, { permissions: '1', dimoState: 'state-1' });
    vi.mocked(shareCars).mockRejectedValueOnce(
      new ShareCarsError(
        [{ car: CAR, uri: 'at://x/y/1', pending: false }],
        new Error('down'),
      ),
    );
    const view = render(<ShareRequest />);
    await choose(CAR);
    await choose(OTHER);
    fireEvent.click(screen.getByRole('button', { name: 'Share 2 vehicles' }));
    await screen.findByRole('alert');
    vi.mocked(emailSessionForCars).mockResolvedValue(false);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() =>
      expect(mockUi.setUiState).toHaveBeenCalledWith(UiStates.OTP_INPUT),
    );
    view.unmount();
    vi.mocked(emailSessionForCars).mockResolvedValue(true);
  };

  it('Cancel on the screen after the code answers with the earlier grants', async () => {
    await stopThenCodeStep();
    render(<ShareRequest />);
    await screen.findByText(shortDid(CAR));

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(sendErrorToParent).not.toHaveBeenCalled();
    expect(vi.mocked(backToThirdParty).mock.calls[0][0]).toEqual({
      sharedVehicles: CAR,
      grants: 'at://x/y/1',
    });
  });

  it('shares only the cars not shared before, answers with all, and keeps nothing after', async () => {
    await stopThenCodeStep();
    const view = render(<ShareRequest />);
    await choose(CAR);
    await choose(OTHER);

    fireEvent.click(screen.getByRole('button', { name: 'Share 2 vehicles' }));

    await waitFor(() => expect(backToThirdParty).toHaveBeenCalled());
    expect(vi.mocked(shareCars).mock.calls.map(([, req]) => req.cars)).toEqual([
      [CAR, OTHER],
      [OTHER],
    ]);
    expect(vi.mocked(backToThirdParty).mock.calls[0][0]).toEqual({
      sharedVehicles: `${CAR},${OTHER}`,
      grants: `at://x/y/1,${grantOf(OTHER)}`,
    });
    expect(sessionStorage.length).toBe(0);

    // Answered: a screen for the same request starts from nothing.
    view.unmount();
    render(<ShareRequest />);
    await screen.findByText(shortDid(CAR));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(sendErrorToParent).toHaveBeenCalledTimes(1);
  });

  it('answers at once when every car chosen was shared before', async () => {
    await stopThenCodeStep();
    render(<ShareRequest />);
    await choose(CAR);

    fireEvent.click(screen.getByRole('button', { name: 'Share 1 vehicle' }));

    expect(vi.mocked(backToThirdParty).mock.calls[0][0]).toEqual({
      sharedVehicles: CAR,
      grants: 'at://x/y/1',
    });
    expect(shareCars).toHaveBeenCalledTimes(1);
  });

  it('is kept for that request only', async () => {
    await stopThenCodeStep();
    mockCreds.dimoState = 'state-2';
    render(<ShareRequest />);
    await screen.findByText(shortDid(CAR));

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(sendErrorToParent).toHaveBeenCalledTimes(1);
    expect(backToThirdParty).not.toHaveBeenCalled();
  });

  it('is kept for that person only: someone else signing in for the request starts from nothing', async () => {
    await stopThenCodeStep();
    const before = USER.subOrganizationId;
    USER.subOrganizationId = 'sub-someone-else';
    try {
      render(<ShareRequest />);
      await screen.findByText(shortDid(CAR));

      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

      expect(sendErrorToParent).toHaveBeenCalledTimes(1);
      expect(backToThirdParty).not.toHaveBeenCalled();
    } finally {
      USER.subOrganizationId = before;
    }
  });

  it('is kept for the screen alone where storage is blocked', async () => {
    const blocked = () => {
      throw new DOMException('The operation is insecure.', 'SecurityError');
    };
    const spies = (['getItem', 'setItem', 'removeItem'] as const).map((method) =>
      vi.spyOn(Storage.prototype, method).mockImplementation(blocked),
    );
    try {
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
      await screen.findByRole('alert');

      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

      expect(vi.mocked(backToThirdParty).mock.calls[0][0]).toEqual({
        sharedVehicles: CAR,
        grants: 'at://x/y/1',
      });
    } finally {
      spies.forEach((spy) => spy.mockRestore());
    }
  });
});

describe('car details', () => {
  beforeEach(() => {
    Object.assign(mockCreds, { abilities: 'telemetry:read' });
    vi.mocked(carDetailsEnabled).mockReturnValue(true);
    vi.mocked(carAccess).mockResolvedValue([]);
  });

  it('shows each finished car by its name, with its make, model and year', async () => {
    vi.mocked(loadCarDetails).mockResolvedValue({ [CAR]: WEEKEND });
    render(<ShareRequest />);

    expect(await screen.findByText('Weekend car')).toBeInTheDocument();
    expect(screen.getByText('2021 Ford Bronco')).toBeInTheDocument();
    expect(screen.queryByText(shortDid(CAR))).toBeNull();
    expect(screen.getByText(shortDid(OTHER))).toBeInTheDocument();
    expect(loadCarDetails).toHaveBeenCalledWith(USER, [CAR, OTHER]);

    fireEvent.click(
      screen.getByRole('button', { name: 'Manage sharing for Weekend car' }),
    );
    expect(
      await screen.findByRole('heading', { name: 'Weekend car' }),
    ).toBeInTheDocument();
  });

  it('shows the short DID when the details cannot be read', async () => {
    vi.mocked(loadCarDetails).mockRejectedValue(new Error('dq down'));
    render(<ShareRequest />);

    expect(await screen.findByText(shortDid(CAR))).toBeInTheDocument();
    await waitFor(() =>
      expect(captureException).toHaveBeenCalledWith(new Error('dq down')),
    );
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('reads nothing while details are off, and Add a vehicle adds at once', async () => {
    vi.mocked(carDetailsEnabled).mockReturnValue(false);
    vi.mocked(addCar).mockResolvedValue({
      did: NEW_CAR,
      finished: true,
      state: 'active',
    });
    render(<ShareRequest />);

    fireEvent.click(await screen.findByRole('button', { name: 'Add a vehicle' }));

    await waitFor(() => expect(addCar).toHaveBeenCalledWith(USER));
    expect(loadCarDetails).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'stub: added' })).toBeNull();
  });

  it('adds a car through the add screen, and lists it by the name it was given, over a read that lags', async () => {
    vi.mocked(loadCars)
      .mockResolvedValueOnce([{ did: CAR, finished: true, state: 'active' }])
      .mockResolvedValue([
        { did: CAR, finished: true, state: 'active' },
        { did: NEW_CAR, finished: true, state: 'active' },
      ]);
    // din writes in batches: right after the save, dq may still have nothing, or older details.
    vi.mocked(loadCarDetails)
      .mockResolvedValueOnce({})
      .mockResolvedValue({ [NEW_CAR]: { name: 'Older name' } });
    render(<ShareRequest />);

    fireEvent.click(await screen.findByRole('button', { name: 'Add a vehicle' }));
    fireEvent.click(await screen.findByRole('button', { name: 'stub: added' }));

    expect(await screen.findByText('Fresh car')).toBeInTheDocument();
    expect(screen.getByText('2022 Ford Bronco')).toBeInTheDocument();
    await waitFor(() => expect(loadCarDetails).toHaveBeenCalledTimes(2));
    expect(screen.getByText('Fresh car')).toBeInTheDocument();
    expect(screen.queryByText('Older name')).toBeNull();
    expect(addCar).not.toHaveBeenCalled();
  });

  it('comes back from the add screen without adding anything', async () => {
    render(<ShareRequest />);

    fireEvent.click(await screen.findByRole('button', { name: 'Add a vehicle' }));
    fireEvent.click(await screen.findByRole('button', { name: 'stub: back' }));

    expect(await screen.findByText(shortDid(CAR))).toBeInTheDocument();
    expect(loadCars).toHaveBeenCalledTimes(1);
  });
});

// The name the app published (its profile, DevCredentialsContext), where the
// share showed its DID.
describe("the app's name", () => {
  it('names the app as it published itself, in the title and once shared', async () => {
    Object.assign(mockCreds, { permissions: '1', devLicenseAlias: 'Fleet Example' });
    render(<ShareRequest />);

    expect(
      screen.getByRole('heading', {
        name: 'Fleet Example wants access to your vehicles',
      }),
    ).toBeInTheDocument();
    await choose(CAR);
    fireEvent.click(screen.getByRole('button', { name: 'Share 1 vehicle' }));

    await waitFor(() => expect(backToThirdParty).toHaveBeenCalled());
    act(() => vi.mocked(backToThirdParty).mock.calls[0][3]!());
    expect(
      screen.getByRole('heading', { name: 'Shared 1 vehicle with Fleet Example' }),
    ).toBeInTheDocument();
  });

  it('still shows another grantee by its DID', () => {
    Object.assign(mockCreds, {
      permissions: '1',
      grantee: GRANTEE,
      devLicenseAlias: 'Fleet Example',
    });
    render(<ShareRequest />);

    expect(
      screen.getByRole('heading', {
        name: `${shortDid(GRANTEE)} wants access to your vehicles`,
      }),
    ).toBeInTheDocument();
  });

  it('names the app in a refused request too', () => {
    Object.assign(mockCreds, { permissions: '11', devLicenseAlias: 'Fleet Example' });
    render(<ShareRequest />);

    expect(
      screen.getByRole('heading', {
        name: 'Fleet Example wants access to your vehicles',
      }),
    ).toBeInTheDocument();
  });
});

// jkt is optional for a share: with it, the answer signs the person in to the
// app as well (spec §2 steps 3 to 5).
describe('a share that signs in too (jkt)', () => {
  const JKT = 'NzbLsXh8uDCcd-6MNwXF4W_7noWXFZAfHkxZsRGC9Xs';
  const DIMO_STATE = 'abcdefABCDEF0123456789';

  beforeEach(() => {
    Object.assign(mockCreds, {
      permissions: '1',
      jkt: JKT,
      dimoState: DIMO_STATE,
      devLicenseAlias: 'Fleet Example',
    });
    vi.mocked(signInCodeForApp).mockResolvedValue('the-code');
  });

  const share = async () => {
    render(<ShareRequest />);
    await choose(CAR);
    fireEvent.click(screen.getByRole('button', { name: 'Share 1 vehicle' }));
  };

  it('answers with the cars, their grants and the code; the message has dimoState', async () => {
    await share();

    await waitFor(() => expect(backToThirdParty).toHaveBeenCalled());
    expect(signInCodeForApp).toHaveBeenCalledWith(USER, { app: APP, jkt: JKT });
    // An app DID's redirect answer: the code in the fragment unless the request asked otherwise.
    expect(vi.mocked(backToThirdParty).mock.calls[0][4]).toEqual({
      defaultResponseMode: 'fragment',
    });
    expect(vi.mocked(backToThirdParty).mock.calls[0][0]).toEqual({
      sharedVehicles: CAR,
      grants: grantOf(CAR),
      signInCode: 'the-code',
    });
    expect(sendMessageToReferrer).toHaveBeenCalledWith(
      {
        eventType: 'authResponse',
        sharedVehicles: [CAR],
        grants: [grantOf(CAR)],
        signInCode: 'the-code',
        dimoState: DIMO_STATE,
      },
      REDIRECT_URI,
    );
    // The code is made once the cars are shared, so it has its whole 5 minutes.
    expect(vi.mocked(shareCars).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(signInCodeForApp).mock.invocationCallOrder[0],
    );
  });

  it('makes no code without a jkt', async () => {
    delete mockCreds.jkt;
    await share();

    await waitFor(() => expect(backToThirdParty).toHaveBeenCalled());
    expect(signInCodeForApp).not.toHaveBeenCalled();
    expect(vi.mocked(backToThirdParty).mock.calls[0][0]).not.toHaveProperty('signInCode');
  });

  it('keeps the cars shared when the code can’t be made, and Try again answers with both', async () => {
    vi.mocked(signInCodeForApp).mockRejectedValueOnce(new Error('dauth down'));
    await share();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Couldn’t sign you in to Fleet Example');
    expect(alert).toHaveTextContent('Your vehicles are shared.');
    expect(backToThirdParty).not.toHaveBeenCalled();
    expect(sendMessageToReferrer).not.toHaveBeenCalled();
    expect(captureException).toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    await waitFor(() => expect(backToThirdParty).toHaveBeenCalled());
    expect(shareCars).toHaveBeenCalledTimes(1);
    expect(signInCodeForApp).toHaveBeenCalledTimes(2);
    expect(vi.mocked(backToThirdParty).mock.calls[0][0]).toEqual({
      sharedVehicles: CAR,
      grants: grantOf(CAR),
      signInCode: 'the-code',
    });
  });

  it('Cancel then answers with the shared cars and no sign-in', async () => {
    vi.mocked(signInCodeForApp).mockRejectedValueOnce(new Error('dauth down'));
    await share();
    await screen.findByRole('alert');

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(sendErrorToParent).not.toHaveBeenCalled();
    expect(vi.mocked(backToThirdParty).mock.calls[0][0]).toEqual({
      sharedVehicles: CAR,
      grants: grantOf(CAR),
    });
    expect(signInCodeForApp).toHaveBeenCalledTimes(1);
  });

  // The sign-in is for the app (clientId), whoever the cars are shared with.
  it('says which app it signs the person in to: its published name and redirect host', async () => {
    render(<ShareRequest />);

    expect(screen.getByText('Also signs you in to')).toBeInTheDocument();
    const row = screen.getByText('Also signs you in to').parentElement!;
    expect(within(row).getByText('Fleet Example')).toBeInTheDocument();
    expect(within(row).getByText('app.example')).toBeInTheDocument();
    await screen.findByText(shortDid(CAR));
  });

  it('names the app it signs in to when the cars go to another grantee', async () => {
    Object.assign(mockCreds, { grantee: GRANTEE });
    render(<ShareRequest />);

    expect(
      screen.getByRole('heading', {
        name: `${shortDid(GRANTEE)} wants access to your vehicles`,
      }),
    ).toBeInTheDocument();
    const row = screen.getByText('Also signs you in to').parentElement!;
    expect(within(row).getByText('Fleet Example')).toBeInTheDocument();
    expect(within(row).getByText('app.example')).toBeInTheDocument();

    await choose(CAR);
    fireEvent.click(screen.getByRole('button', { name: 'Share 1 vehicle' }));
    await waitFor(() => expect(backToThirdParty).toHaveBeenCalled());
    expect(shareCars).toHaveBeenCalledWith(
      USER,
      expect.objectContaining({ to: GRANTEE }),
    );
    expect(signInCodeForApp).toHaveBeenCalledWith(USER, { app: APP, jkt: JKT });
  });

  it("names the client app, not the grantee, when the code can't be made", async () => {
    Object.assign(mockCreds, { grantee: GRANTEE });
    vi.mocked(signInCodeForApp).mockRejectedValueOnce(new Error('dauth down'));
    await share();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Couldn’t sign you in to Fleet Example',
    );
  });

  it('says nothing of a sign-in without a jkt', async () => {
    delete mockCreds.jkt;
    render(<ShareRequest />);

    await screen.findByText(shortDid(CAR));
    expect(screen.queryByText('Also signs you in to')).toBeNull();
  });
});
