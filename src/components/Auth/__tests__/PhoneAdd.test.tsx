/* eslint-disable import/first -- vi.mock calls must precede the imports they mock */
import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';

const mockSend = vi.fn();
const mockVerify = vi.fn();
const mockSave = vi.fn();
vi.mock('../../../services/v2/phone', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../services/v2/phone')>()),
  sendPhoneCode: (...a: unknown[]) => mockSend(...a),
  verifyPhoneCode: (...a: unknown[]) => mockVerify(...a),
  savePhone: (...a: unknown[]) => mockSave(...a),
}));
const mockSnooze = vi.fn();
vi.mock('../../../services/accountStore', () => ({
  snoozePhoneOffer: (...a: unknown[]) => mockSnooze(...a),
}));
const mockContinue = vi.fn();
const USER = {
  email: 'jun@example.com',
  subOrganizationId: 'sub-jun',
  walletAddress: '0xa',
};
vi.mock('../../../context/AuthContext', () => ({
  useAuthContext: () => ({ user: USER, continueAfterSignIn: mockContinue }),
}));

import { PhoneAdd } from '../PhoneAdd';
import { PhoneError } from '../../../services/v2/phone';

const numberField = () => screen.getByLabelText('Phone number');
const sendButton = () => screen.getByRole('button', { name: 'Text me a code' });
const typeNumber = (value: string) =>
  fireEvent.change(numberField(), { target: { value } });
const typeCode = (code = '654321') =>
  fireEvent.change((screen.getAllByRole('textbox') as HTMLInputElement[]).at(-6)!, {
    target: { value: code },
  });
const click = async (name: string) => {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name }));
  });
};

beforeEach(() => {
  vi.clearAllMocks();
  mockSend.mockResolvedValue({ otpId: 'otp-9', encryptionTarget: 'target-9' });
  mockVerify.mockResolvedValue({ verificationToken: 'jwt-1' });
  mockSave.mockResolvedValue(undefined);
});

it('keeps Send off until the number is E.164 (spaces and dashes allowed)', () => {
  render(<PhoneAdd />);
  typeNumber('5551234567');
  expect(sendButton()).toHaveAttribute('aria-disabled', 'true');
  typeNumber('+1 555-123-4567');
  expect(sendButton()).not.toHaveAttribute('aria-disabled', 'true');
});

it('saves the number only after its code verifies, then continues', async () => {
  let release!: (v: { verificationToken: string }) => void;
  mockVerify.mockReturnValue(new Promise((r) => (release = r)));
  render(<PhoneAdd />);
  typeNumber('+1 555-123-4567');
  await click('Text me a code');
  expect(mockSend).toHaveBeenCalledWith(USER, '+15551234567');
  typeCode();
  await click('Verify');
  // With the target the code is sealed to on this device.
  expect(mockVerify).toHaveBeenCalledWith(USER, 'otp-9', '654321', 'target-9');
  expect(mockSave).not.toHaveBeenCalled();
  await act(async () => release({ verificationToken: 'jwt-1' }));
  expect(mockSave).toHaveBeenCalledWith(USER, '+15551234567', 'jwt-1');
  expect(await screen.findByText(/Your phone number is saved/)).toBeInTheDocument();
  await click('Continue');
  expect(mockContinue).toHaveBeenCalledTimes(1);
});

it('a wrong code shows the error and keeps the number; nothing is saved', async () => {
  mockVerify.mockRejectedValue(new PhoneError('invalid_code', 'x'));
  render(<PhoneAdd />);
  typeNumber('+15551234567');
  await click('Text me a code');
  typeCode();
  await click('Verify');
  expect(screen.getByText(/That code didn.t work/)).toBeInTheDocument();
  expect(screen.getByText(/\+15551234567/)).toBeInTheDocument();
  expect(mockSave).not.toHaveBeenCalled();
});

it('Turnkey refusing to save shows an error, and the sign-in can still go on', async () => {
  mockSave.mockRejectedValue(new PhoneError('not_saved', 'x'));
  render(<PhoneAdd />);
  typeNumber('+15551234567');
  await click('Text me a code');
  typeCode();
  await click('Verify');
  expect(screen.getByText(/Couldn.t add your phone number/)).toBeInTheDocument();
  await click('Not now');
  expect(mockContinue).toHaveBeenCalledTimes(1);
});

it('Not now snoozes the offer for this account and continues', async () => {
  render(<PhoneAdd />);
  await click('Not now');
  expect(mockSnooze).toHaveBeenCalledWith('sub-jun');
  expect(mockContinue).toHaveBeenCalledTimes(1);
});

it('Not now sits full width under the main button, as on the passkey offer', () => {
  render(<PhoneAdd />);
  const notNow = screen.getByRole('button', { name: 'Not now' });
  const send = screen.getByRole('button', { name: 'Text me a code' });
  expect(notNow.className).toContain('w-full');
  // The buttons share a row inside the bar; the bar stacks that row
  // ([&>div]:flex-col), as the passkey offer's does.
  const row = notNow.parentElement!;
  expect(row).toContainElement(send);
  expect(row.parentElement!.className).toContain('[&>div]:flex-col');
});
