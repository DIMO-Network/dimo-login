/* eslint-disable import/first -- vi.mock calls must precede the imports they mock */
import React from 'react';
import { fireEvent, render, renderHook, screen } from '@testing-library/react';
import type { PhoneCodeProof } from '@dimo-network/transactions/accounts';

const mockUi = {
  componentData: null as unknown,
  setComponentData: vi.fn(),
  setError: vi.fn(),
  setUiState: vi.fn(),
};
vi.mock('../../../context/UIManagerContext', () => ({ useUIManager: () => mockUi }));
const mockAuth = { setUser: vi.fn(), resetUser: vi.fn(), openEmailForm: vi.fn() };
vi.mock('../../../context/AuthContext', () => ({ useAuthContext: () => mockAuth }));
const mockPreload = vi.fn();
vi.mock('../../../screens', () => ({
  preloadScreens: (states: string[]) => mockPreload(states),
}));

import { PhoneEmail } from '../PhoneEmail';
import { UiStates } from '../../../enums';
import { usePhoneProof } from '../../../hooks/usePhoneProof';

const PROOF = { phone: '+12125550199' } as PhoneCodeProof;
const phoneProof = () => renderHook(() => usePhoneProof()).result.current;
const onSubmit = vi.fn();
const field = () => screen.getByLabelText('Email');
const type = (value: string) => fireEvent.change(field(), { target: { value } });
const next = () => fireEvent.click(screen.getByRole('button', { name: 'Continue' }));

beforeEach(() => {
  mockUi.componentData = { phoneCode: { typed: '212 555 0199' } };
  phoneProof().hold(phoneProof().start(), PROOF);
});
afterEach(() => phoneProof().drop());

it('names the number and asks for the email, and offers no other way in', () => {
  render(<PhoneEmail onSubmit={onSubmit} />);
  expect(screen.getByRole('heading', { name: 'What’s your email?' })).toBeInTheDocument();
  expect(
    screen.getByText(
      '(212) 555\u20110199 isn’t on a DIMO account yet. Enter your email to find your account or create one.',
    ),
  ).toBeInTheDocument();
  expect(field()).toHaveAttribute('autocomplete', 'email');
  expect(screen.getAllByRole('button')).toHaveLength(1);
});

it('goes to the code screen for that email, with Back, and keeps the number', () => {
  render(<PhoneEmail onSubmit={onSubmit} />);
  type(' jun@x.co ');
  next();
  expect(mockAuth.setUser).toHaveBeenCalledWith({
    email: 'jun@x.co',
    subOrganizationId: '',
    hasPasskey: false,
    walletAddress: null,
    smartContractAddress: null,
    emailVerified: false,
  });
  expect(onSubmit).toHaveBeenCalledWith('jun@x.co');
  expect(mockUi.setUiState).toHaveBeenCalledWith(UiStates.OTP_INPUT, { setBack: true });
  // Either would forget the number.
  expect(mockAuth.resetUser).not.toHaveBeenCalled();
  expect(mockAuth.openEmailForm).not.toHaveBeenCalled();
  expect(phoneProof().held()).toBe(PROOF);
});

it('Enter goes on too', () => {
  render(<PhoneEmail onSubmit={onSubmit} />);
  type('jun@x.co');
  fireEvent.keyDown(field(), { key: 'Enter' });
  expect(mockUi.setUiState).toHaveBeenCalledWith(UiStates.OTP_INPUT, { setBack: true });
});

it('says an email isn’t one, until it’s changed', () => {
  render(<PhoneEmail onSubmit={onSubmit} />);
  type('jun@');
  next();
  expect(screen.getByRole('alert')).toHaveTextContent('Please enter a valid email');
  expect(field()).toHaveAttribute('aria-invalid', 'true');
  expect(mockUi.setUiState).not.toHaveBeenCalled();
  type('jun@x');
  expect(screen.queryByRole('alert')).toBeNull();
});

it('finds the email again on the way back from its code', () => {
  render(<PhoneEmail onSubmit={onSubmit} />);
  type('jun@x.co');
  next();
  const kept = mockUi.setComponentData.mock.lastCall![0];
  expect(kept(mockUi.componentData)).toEqual({
    phoneCode: { typed: '212 555 0199', email: 'jun@x.co' },
  });
  mockUi.componentData = kept(mockUi.componentData);
  screen.getByRole('heading');
  render(<PhoneEmail onSubmit={onSubmit} />);
  expect(screen.getAllByLabelText('Email').at(-1)).toHaveValue('jun@x.co');
});

it('loads what comes next, so the sign-in doesn’t wait for it', () => {
  render(<PhoneEmail onSubmit={onSubmit} />);
  expect(mockPreload).toHaveBeenCalledWith([UiStates.OTP_INPUT, UiStates.PHONE_FINISH]);
});

it('with no number proven, goes back to the number’s form', () => {
  phoneProof().drop();
  render(<PhoneEmail onSubmit={onSubmit} />);
  expect(screen.queryByLabelText('Email')).toBeNull();
  expect(mockUi.setUiState).toHaveBeenCalledWith(UiStates.PHONE_INPUT);
});
