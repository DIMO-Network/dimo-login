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
// The delete flow (DeleteCar.test), as how it ends.
vi.mock('../DeleteCar', () => ({
  DeleteCar: ({ onCancel, onDone }: { onCancel: () => void; onDone: () => void }) => (
    <div>
      <p>stub: delete flow</p>
      <button type="button" onClick={onCancel}>
        stub: cancel
      </button>
      <button type="button" onClick={onDone}>
        stub: done
      </button>
    </div>
  ),
}));

// The move and sale flows (MoveCar.test, SellCar.test), as how they end.
const flowStub =
  (name: string) =>
  ({
    onCancel,
    onDone,
    finish,
  }: {
    onCancel: () => void;
    onDone: () => void;
    finish?: boolean;
  }) => (
    <div>
      <p>
        stub: {name} flow{finish ? ' (finish)' : ''}
      </p>
      <button type="button" onClick={onCancel}>
        stub: cancel
      </button>
      <button type="button" onClick={onDone}>
        stub: done
      </button>
    </div>
  );
vi.mock('../MoveCar', () => ({ MoveCar: flowStub('move') }));
vi.mock('../SellCar', () => ({ SellCar: flowStub('sale') }));

import { captureException } from '@sentry/react';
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

it('says so when revoking fails, and reads the access again', async () => {
  vi.mocked(carAccess).mockResolvedValue([grant]);
  vi.mocked(revoke).mockRejectedValue(new Error('org host down'));
  render(<ManageCar user={USER} car={CAR} onBack={vi.fn()} />);

  fireEvent.click(await screen.findByRole('button', { name: 'Stop sharing' }));

  expect(await screen.findByRole('alert')).toHaveTextContent('Couldn’t change sharing');
  expect(screen.getByText(APP)).toBeInTheDocument();
  expect(carAccess).toHaveBeenCalledTimes(2);
  expect(captureException).toHaveBeenCalledWith(new Error('org host down'));
});

// The grant may have ended all the same (the SDK counts revoking an already
// revoked grant as done, so this is some other failure): the list shows it.
it('shows a grant gone after a revoke that failed, and still says the revoke failed', async () => {
  vi.mocked(carAccess).mockResolvedValueOnce([grant]).mockResolvedValueOnce([]);
  vi.mocked(revoke).mockRejectedValue(new Error('timed out'));
  render(<ManageCar user={USER} car={CAR} onBack={vi.fn()} />);

  fireEvent.click(await screen.findByRole('button', { name: 'Stop sharing' }));

  expect(await screen.findByText('No one else has access.')).toBeInTheDocument();
  expect(await screen.findByRole('alert')).toHaveTextContent('Couldn’t change sharing');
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

it('is titled by the car’s name, with its make, model, year and DID under it', async () => {
  vi.mocked(carAccess).mockResolvedValue([]);
  render(
    <ManageCar
      user={USER}
      car={CAR}
      details={{ name: 'Weekend car', make: 'Ford', model: 'Bronco', year: 2021 }}
      onBack={vi.fn()}
    />,
  );

  expect(screen.getByRole('heading', { name: 'Weekend car' })).toBeInTheDocument();
  expect(screen.getByText('2021 Ford Bronco')).toBeInTheDocument();
  expect(screen.getByText(CAR)).toBeInTheDocument();
  expect(await screen.findByText('No one else has access.')).toBeInTheDocument();
});

it('is titled by the short DID without details', async () => {
  vi.mocked(carAccess).mockResolvedValue([]);
  render(<ManageCar user={USER} car={CAR} onBack={vi.fn()} />);

  expect(
    screen.getByRole('heading', { name: 'did:dimo:carcar…arca' }),
  ).toBeInTheDocument();
  expect(await screen.findByText('No one else has access.')).toBeInTheDocument();
});

describe('deleting the car', () => {
  it('is offered for an active car', async () => {
    vi.mocked(carAccess).mockResolvedValue([]);
    render(
      <ManageCar
        user={USER}
        car={CAR}
        state="active"
        onBack={vi.fn()}
        onDeleted={vi.fn()}
      />,
    );

    expect(screen.getByRole('button', { name: 'Delete vehicle' })).toBeInTheDocument();
    expect(await screen.findByText('No one else has access.')).toBeInTheDocument();
  });

  it.each(['deleted-soft', 'deleted-hard', 'sold', 'unfinished', undefined] as const)(
    'is not offered for a %s car',
    async (state) => {
      vi.mocked(carAccess).mockResolvedValue([]);
      render(
        <ManageCar
          user={USER}
          car={CAR}
          state={state}
          onBack={vi.fn()}
          onDeleted={vi.fn()}
        />,
      );

      expect(await screen.findByText('No one else has access.')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Delete vehicle' })).toBeNull();
    },
  );

  it('opens the delete flow, and Cancel comes back to the car as it was', async () => {
    vi.mocked(carAccess).mockResolvedValue([grant]);
    const onDeleted = vi.fn();
    render(
      <ManageCar
        user={USER}
        car={CAR}
        state="active"
        onBack={vi.fn()}
        onDeleted={onDeleted}
      />,
    );
    await screen.findByText(APP);

    fireEvent.click(screen.getByRole('button', { name: 'Delete vehicle' }));
    fireEvent.click(await screen.findByRole('button', { name: 'stub: cancel' }));

    expect(await screen.findByText(APP)).toBeInTheDocument();
    expect(carAccess).toHaveBeenCalledTimes(1);
    expect(onDeleted).not.toHaveBeenCalled();
    // Back on the car, its heading has the focus, as a new screen's does.
    expect(screen.getByRole('heading', { name: 'did:dimo:carcar…arca' })).toHaveFocus();
  });

  it('leaves the focus where it is when the car is first shown', async () => {
    vi.mocked(carAccess).mockResolvedValue([]);
    render(
      <ManageCar
        user={USER}
        car={CAR}
        state="active"
        onBack={vi.fn()}
        onDeleted={vi.fn()}
      />,
    );

    expect(await screen.findByText('No one else has access.')).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'did:dimo:carcar…arca' }),
    ).not.toHaveFocus();
  });

  it('hands back once the flow is done, for the list to be read again', async () => {
    vi.mocked(carAccess).mockResolvedValue([]);
    const onDeleted = vi.fn();
    render(
      <ManageCar
        user={USER}
        car={CAR}
        state="active"
        onBack={vi.fn()}
        onDeleted={onDeleted}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Delete vehicle' }));
    fireEvent.click(await screen.findByRole('button', { name: 'stub: done' }));

    expect(onDeleted).toHaveBeenCalledTimes(1);
  });
});

describe('moving or selling the car', () => {
  const MOVE = 'Move to another account of mine';
  const SELL = 'Sell or transfer to someone else';

  it('offers both beside Delete for an active car', async () => {
    vi.mocked(carAccess).mockResolvedValue([]);
    render(
      <ManageCar
        user={USER}
        car={CAR}
        state="active"
        onBack={vi.fn()}
        onDeleted={vi.fn()}
      />,
    );

    expect(screen.getByRole('button', { name: MOVE })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: SELL })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Delete vehicle' })).toBeInTheDocument();
    expect(await screen.findByText('No one else has access.')).toBeInTheDocument();
  });

  it.each([
    'deleted-soft',
    'deleted-hard',
    'moved',
    'incoming',
    'sold',
    'unfinished',
    undefined,
  ] as const)('offers neither for a %s car', async (state) => {
    vi.mocked(carAccess).mockResolvedValue([]);
    render(
      <ManageCar
        user={USER}
        car={CAR}
        state={state}
        onBack={vi.fn()}
        onDeleted={vi.fn()}
      />,
    );

    expect(await screen.findByText('No one else has access.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: MOVE })).toBeNull();
    expect(screen.queryByRole('button', { name: SELL })).toBeNull();
  });

  it.each([
    [MOVE, 'move'],
    [SELL, 'sale'],
  ])('“%s” opens the %s flow, and Cancel comes back to the car', async (action, flow) => {
    vi.mocked(carAccess).mockResolvedValue([grant]);
    const onDeleted = vi.fn();
    render(
      <ManageCar
        user={USER}
        car={CAR}
        state="active"
        onBack={vi.fn()}
        onDeleted={onDeleted}
      />,
    );
    await screen.findByText(APP);

    fireEvent.click(screen.getByRole('button', { name: action }));
    expect(await screen.findByText(`stub: ${flow} flow`)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'stub: cancel' }));

    expect(await screen.findByText(APP)).toBeInTheDocument();
    expect(onDeleted).not.toHaveBeenCalled();
  });

  it.each([MOVE, SELL])(
    'hands back once “%s” is done, for the list to be read again',
    async (action) => {
      vi.mocked(carAccess).mockResolvedValue([]);
      const onDeleted = vi.fn();
      render(
        <ManageCar
          user={USER}
          car={CAR}
          state="active"
          onBack={vi.fn()}
          onDeleted={onDeleted}
        />,
      );

      fireEvent.click(screen.getByRole('button', { name: action }));
      fireEvent.click(await screen.findByRole('button', { name: 'stub: done' }));

      expect(onDeleted).toHaveBeenCalledTimes(1);
    },
  );
});

describe('finishing a move', () => {
  const FINISH = 'Finish moving';
  const SUMMARY = {
    to: 'did:dimo:buyerbuyerbuyerbuyerbuye',
    from: PERSON,
    abilities: ['summary:read'],
    uri: `at://${PERSON}/network.dimo.delegation/3ksum`,
    revocable: true,
  };

  it('is offered on a moved car while this account still holds a grant of it', async () => {
    // Once the org host sees the move, this account's grants give nothing now:
    // still this account's to carry over.
    vi.mocked(carAccess).mockResolvedValue([{ ...grant, refused: 'not_covered' }]);
    const onDeleted = vi.fn();
    render(
      <ManageCar
        user={USER}
        car={CAR}
        state="moved"
        onBack={vi.fn()}
        onDeleted={onDeleted}
      />,
    );

    fireEvent.click(await screen.findByRole('button', { name: FINISH }));

    expect(await screen.findByText('stub: move flow (finish)')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'stub: done' }));
    expect(onDeleted).toHaveBeenCalled();
  });

  it.each([
    ['no grant', []],
    ['only a sale’s summary grant', [SUMMARY]],
    ['only a grant made below', [redelegated]],
    ['only an expired grant', [{ ...grant, refused: 'not_valid' }]],
  ])('isn’t offered with %s', async (_, entries) => {
    vi.mocked(carAccess).mockResolvedValue(entries as never);
    render(
      <ManageCar
        user={USER}
        car={CAR}
        state="moved"
        onBack={vi.fn()}
        onDeleted={vi.fn()}
      />,
    );

    await waitFor(() => expect(carAccess).toHaveBeenCalled());
    await act(async () => {});
    expect(screen.queryByRole('button', { name: FINISH })).toBeNull();
  });

  it('isn’t offered on an active car', async () => {
    vi.mocked(carAccess).mockResolvedValue([grant]);
    render(
      <ManageCar
        user={USER}
        car={CAR}
        state="active"
        onBack={vi.fn()}
        onDeleted={vi.fn()}
      />,
    );

    await screen.findByText(APP);
    expect(screen.queryByRole('button', { name: FINISH })).toBeNull();
  });
});
