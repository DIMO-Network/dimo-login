/* eslint-disable import/first -- vi.mock calls must precede the imports they mock */
import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

vi.mock('../../../../services/v2/cars', async (importOriginal) => ({
  canShare: (await importOriginal<typeof import('../../../../services/v2/cars')>())
    .canShare,
  finishCar: vi.fn(),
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

import { changeLanguage } from '../../../../i18n';
import en from '../../../../i18n/locales/en';
import es from '../../../../i18n/locales/es';
import ja from '../../../../i18n/locales/ja';
import zhHans from '../../../../i18n/locales/zh-Hans';
import zhHant from '../../../../i18n/locales/zh-Hant';
import { emailSessionForCars, finishCar } from '../../../../services/v2/cars';
import { CarList, shortDid } from '../CarList';

const USER = { subOrganizationId: 'sub-jun' };

beforeEach(() => {
  mockValidateSession.mockResolvedValue(true);
  vi.mocked(emailSessionForCars).mockResolvedValue(true);
});
const DONE = 'did:dimo:aaaaaaaaaaaaaaaaaaaaaaaa';
const OPEN = 'did:dimo:bbbbbbbbbbbbbbbbbbbbbbbb';

const renderList = (props: Partial<React.ComponentProps<typeof CarList>> = {}) => {
  const handlers = { onManage: vi.fn(), onChanged: vi.fn(), onToggle: vi.fn() };
  render(
    <CarList
      user={USER}
      cars={[
        { did: DONE, finished: true, state: 'active' },
        { did: OPEN, finished: false, state: 'unfinished' },
      ]}
      selected={[]}
      {...handlers}
      {...props}
    />,
  );
  return handlers;
};

const row = (did: string) => screen.getByText(shortDid(did)).closest('div')!;

it('names a car by a short form of its DID', () => {
  expect(shortDid(DONE)).toBe('did:dimo:aaaaaa…aaaa');
  expect(shortDid('did:key:z6Mk')).toBe('did:key:z6Mk');
});

it('shows an unfinished car with a finish action, and finishes it', async () => {
  vi.mocked(finishCar).mockResolvedValue(undefined);
  const { onChanged, onToggle } = renderList();

  const unfinished = row(OPEN);
  expect(within(unfinished).getByText('Not finished')).toBeInTheDocument();
  expect(within(unfinished).queryByRole('checkbox')).not.toBeInTheDocument();
  fireEvent.click(
    within(unfinished).getByRole('button', { name: `Finish ${shortDid(OPEN)}` }),
  );

  await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1));
  expect(finishCar).toHaveBeenCalledWith(USER, OPEN);
  expect(onToggle).not.toHaveBeenCalled();
});

it('says so when a car could not be finished, and keeps the action', async () => {
  vi.mocked(finishCar).mockRejectedValue(new Error('directory down'));
  const { onChanged } = renderList();

  fireEvent.click(screen.getByRole('button', { name: `Finish ${shortDid(OPEN)}` }));

  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Couldn’t finish the vehicle',
  );
  expect(onChanged).not.toHaveBeenCalled();
  expect(
    screen.getByRole('button', { name: `Finish ${shortDid(OPEN)}` }),
  ).not.toHaveAttribute('aria-disabled');
});

it('lets a finished car be chosen and managed', () => {
  const { onToggle, onManage } = renderList({ selected: [DONE] });

  const finished = row(DONE);
  expect(within(finished).queryByText('Not finished')).not.toBeInTheDocument();
  const box = within(finished).getByRole('checkbox');
  expect(box).toBeChecked();
  fireEvent.click(box);
  expect(onToggle).toHaveBeenCalledWith(DONE);

  fireEvent.click(
    screen.getByRole('button', { name: `Manage sharing for ${shortDid(DONE)}` }),
  );
  expect(onManage).toHaveBeenCalledWith(DONE);
});

it('offers no checkbox for a deleted or sold car, and still lets it be managed', () => {
  const SOFT = 'did:dimo:cccccccccccccccccccccccc';
  const HARD = 'did:dimo:dddddddddddddddddddddddd';
  const SOLD = 'did:dimo:eeeeeeeeeeeeeeeeeeeeeeee';
  // Chosen before, for whatever reason: still neither offered nor shown chosen.
  const { onManage, onToggle } = renderList({
    cars: [
      { did: DONE, finished: true, state: 'active' },
      { did: SOFT, finished: true, state: 'deleted-soft', deletedAt: new Date() },
      { did: HARD, finished: true, state: 'deleted-hard', deletedAt: new Date() },
      { did: SOLD, finished: true, state: 'sold' },
    ],
    selected: [SOFT, HARD, SOLD],
  });

  expect(within(row(DONE)).getByRole('checkbox')).not.toBeChecked();
  for (const did of [SOFT, HARD, SOLD]) {
    expect(within(row(did)).queryByRole('checkbox')).not.toBeInTheDocument();
    expect(within(row(did)).queryByText('Not finished')).not.toBeInTheDocument();
    fireEvent.click(
      screen.getByRole('button', { name: `Manage sharing for ${shortDid(did)}` }),
    );
    expect(onManage).toHaveBeenLastCalledWith(did);
  }
  expect(screen.getAllByRole('checkbox')).toHaveLength(1);
  expect(onToggle).not.toHaveBeenCalled();
});

it.each([
  ['deleted-soft', 'Deleted, history kept'],
  ['deleted-hard', 'Deleted'],
  ['sold', 'Sold'],
  ['moved', 'Moved'],
  ['incoming', 'Incoming'],
] as const)('labels a %s car “%s”', (state, label) => {
  const CAR = 'did:dimo:ffffffffffffffffffffffff';
  renderList({
    cars: [
      { did: DONE, finished: true, state: 'active' },
      { did: CAR, finished: true, state },
      { did: OPEN, finished: false, state: 'unfinished' },
    ],
  });

  expect(within(row(CAR)).getByText(label)).toBeInTheDocument();
  // An active car has no label; an unfinished one keeps its own.
  expect(within(row(DONE)).queryByText(label)).toBeNull();
  expect(within(row(DONE)).queryByText('Not finished')).toBeNull();
  expect(within(row(OPEN)).getByText('Not finished')).toBeInTheDocument();
  expect(within(row(OPEN)).queryByText(label)).toBeNull();
});

describe('in every language', () => {
  afterEach(async () => {
    await act(async () => {
      await changeLanguage('en');
    });
  });

  it.each([
    ['es', es],
    ['ja', ja],
    ['zh-Hans', zhHans],
    ['zh-Hant', zhHant],
  ] as const)('labels each state in %s', async (language, table) => {
    const [SOFT, HARD, SOLD, MOVED, INCOMING] = ['c', 'd', 'e', 'f', 'g'].map(
      (c) => `did:dimo:${c.repeat(24)}`,
    );
    await act(async () => {
      await changeLanguage(language);
    });
    renderList({
      cars: [
        { did: SOFT, finished: true, state: 'deleted-soft' },
        { did: HARD, finished: true, state: 'deleted-hard' },
        { did: SOLD, finished: true, state: 'sold' },
        { did: MOVED, finished: true, state: 'moved' },
        { did: INCOMING, finished: true, state: 'incoming' },
        { did: OPEN, finished: false, state: 'unfinished' },
      ],
    });

    for (const [did, key] of [
      [SOFT, 'cars.deleted_soft'],
      [HARD, 'cars.deleted_hard'],
      [SOLD, 'cars.sold'],
      [MOVED, 'cars.moved'],
      [INCOMING, 'cars.incoming'],
      [OPEN, 'cars.unfinished'],
    ] as const) {
      expect(table[key]).not.toBe(en[key]);
      expect(within(row(did)).getByText(table[key])).toBeInTheDocument();
    }
  });
});

it('offers to receive a vehicle when asked to', () => {
  const onReceive = vi.fn();
  renderList({ onReceive });

  fireEvent.click(screen.getByRole('button', { name: 'Receive a vehicle' }));
  expect(onReceive).toHaveBeenCalled();
});

it('offers no Receive without a handler', () => {
  renderList();
  expect(screen.queryByRole('button', { name: 'Receive a vehicle' })).toBeNull();
});

it('checks the session first, and finishes nothing once the person is sent to sign in', async () => {
  mockValidateSession.mockResolvedValue(null);
  const { onChanged } = renderList();
  const finishButton = () =>
    screen.getByRole('button', { name: `Finish ${shortDid(OPEN)}` });

  fireEvent.click(finishButton());

  await waitFor(() => expect(mockValidateSession).toHaveBeenCalledTimes(1));
  await waitFor(() => expect(finishButton()).not.toHaveAttribute('aria-busy'));
  expect(finishCar).not.toHaveBeenCalled();
  expect(onChanged).not.toHaveBeenCalled();
  expect(screen.queryByRole('alert')).toBeNull();
});

it('checks the session before it finishes', async () => {
  vi.mocked(finishCar).mockResolvedValue(undefined);
  const { onChanged } = renderList();

  fireEvent.click(screen.getByRole('button', { name: `Finish ${shortDid(OPEN)}` }));

  await waitFor(() => expect(onChanged).toHaveBeenCalled());
  expect(mockValidateSession.mock.invocationCallOrder[0]).toBeLessThan(
    vi.mocked(finishCar).mock.invocationCallOrder[0],
  );
});

describe('with details', () => {
  const WEEKEND = { name: 'Weekend car', make: 'Ford', model: 'Bronco', year: 2021 };

  it('names a car by its details, with the make, model and year under it', () => {
    const { onManage } = renderList({ details: { [DONE]: WEEKEND } });

    const named = screen.getByText('Weekend car').closest('div')!;
    expect(within(named).getByText('2021 Ford Bronco')).toBeInTheDocument();
    expect(screen.queryByText(shortDid(DONE))).toBeNull();
    fireEvent.click(
      screen.getByRole('button', { name: 'Manage sharing for Weekend car' }),
    );
    expect(onManage).toHaveBeenCalledWith(DONE);
    // A car without details keeps its short DID.
    expect(screen.getByText(shortDid(OPEN))).toBeInTheDocument();
  });

  it('shows the make, model and year once when the name is just that', () => {
    renderList({ details: { [DONE]: { ...WEEKEND, name: '2021 Ford Bronco' } } });

    expect(screen.getAllByText('2021 Ford Bronco')).toHaveLength(1);
  });

  it('shows the name alone when the details have no make, model or year', () => {
    renderList({ details: { [DONE]: { name: 'Weekend car' } } });

    // The name is the only line: no make, model and year under it.
    expect(screen.getByText('Weekend car').parentElement!.children).toHaveLength(1);
  });
});
