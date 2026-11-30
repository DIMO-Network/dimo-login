/* eslint-disable import/first -- vi.mock calls must precede the imports they mock */
import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';

vi.mock('../../../../services/v2/cars', () => ({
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
        { did: DONE, finished: true },
        { did: OPEN, finished: false },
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
