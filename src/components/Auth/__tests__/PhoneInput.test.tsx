/* eslint-disable import/first -- vi.mock calls must precede the imports they mock */
import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';

const mockUi = {
  componentData: null as unknown,
  setComponentData: vi.fn(),
  setError: vi.fn(),
  setUiState: vi.fn(),
};
vi.mock('../../../context/UIManagerContext', () => ({ useUIManager: () => mockUi }));
const mockSend = vi.fn();
vi.mock('../../../services/v2/phoneCode', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../services/v2/phoneCode')>()),
  sendPhoneCode: (typed: string) => mockSend(typed),
}));

import { PhoneInput } from '../PhoneInput';
import { UiStates } from '../../../enums';
import { usePhoneProof } from '../../../hooks/usePhoneProof';
import {
  PhoneCodeError,
  type PhoneCodeFailure,
  type SentPhoneCode,
} from '../../../services/v2/phoneCode';

const SENT: SentPhoneCode = {
  phone: '+12125550123',
  codeId: 'code-1',
  encryptionTarget: 'target-1',
  sentAt: 1,
};
const onUseEmail = vi.fn();
const onSending = vi.fn();
const props = { onUseEmail, onSending };
const field = () => screen.getByLabelText('Phone number');
const send = () =>
  fireEvent.click(screen.getByRole('button', { name: 'Text me a code' }));

const type = (value: string) => fireEvent.change(field(), { target: { value } });

beforeEach(() => {
  mockUi.componentData = null;
});

it('asks for a US or Canada number, with the telephone keypad and autofill', () => {
  render(<PhoneInput {...props} />);
  expect(field()).toHaveAttribute('type', 'tel');
  expect(field()).toHaveAttribute('inputmode', 'tel');
  expect(field()).toHaveAttribute('autocomplete', 'tel-national');
  expect(field()).toHaveAccessibleDescription(
    'US and Canada numbers only for now. Message and data rates may apply.',
  );
  expect(screen.getByText('+1')).toBeInTheDocument();
});

it('texts the code, then goes to the code screen, which Back leads from', async () => {
  mockSend.mockResolvedValue(SENT);
  render(<PhoneInput {...props} />);
  type('(212) 555-0123');
  send();
  await waitFor(() =>
    expect(mockUi.setUiState).toHaveBeenCalledWith(UiStates.PHONE_CODE, {
      setBack: true,
    }),
  );
  expect(mockSend.mock.calls).toEqual([['(212) 555-0123']]);
  expect(mockUi.setComponentData).toHaveBeenCalledWith({
    phoneCode: { ...SENT, typed: '(212) 555-0123', flow: expect.any(Number) },
  });
  // The code is of the flow under way.
  const { flow } = mockUi.setComponentData.mock.calls[0][0].phoneCode;
  expect(usePhoneProof().isCurrent(flow)).toBe(true);
});

it('while a code is on its way the number can’t change, and the screen around knows', async () => {
  let answer = (_sent: SentPhoneCode) => {};
  mockSend.mockReturnValue(
    new Promise<SentPhoneCode>((resolve) => {
      answer = resolve;
    }),
  );
  render(<PhoneInput {...props} />);
  expect(field()).not.toHaveAttribute('readonly');
  type('2125550123');
  send();
  expect(field()).toHaveAttribute('readonly');
  expect(onSending).toHaveBeenLastCalledWith(true);
  await act(async () => answer(SENT));
  expect(field()).not.toHaveAttribute('readonly');
  expect(onSending).toHaveBeenLastCalledWith(false);
});

it('leaving while a code is on its way ends the wait for the screen around', () => {
  mockSend.mockReturnValue(new Promise(() => {}));
  const { unmount } = render(<PhoneInput {...props} />);
  type('2125550123');
  send();
  unmount();
  expect(onSending).toHaveBeenLastCalledWith(false);
});

it('sends nothing while another sign-in runs beside it', () => {
  render(<PhoneInput {...props} blocked />);
  type('2125550123');
  send();
  fireEvent.keyDown(field(), { key: 'Enter' });
  expect(mockSend).not.toHaveBeenCalled();
  expect(screen.getByRole('button', { name: 'Text me a code' })).toHaveAttribute(
    'aria-disabled',
    'true',
  );
});

it('an answer that comes after another sign-in started leads nowhere, though the form still shows', async () => {
  let answer = (_sent: SentPhoneCode) => {};
  mockSend.mockReturnValue(
    new Promise<SentPhoneCode>((resolve) => {
      answer = resolve;
    }),
  );
  render(<PhoneInput {...props} />);
  type('2125550123');
  send();
  usePhoneProof().drop();
  await act(async () => answer(SENT));
  expect(mockUi.setUiState).not.toHaveBeenCalled();
  expect(mockUi.setComponentData).not.toHaveBeenCalled();
});

it('sends on Enter, and once while a code is on its way', async () => {
  mockSend.mockReturnValue(new Promise(() => {}));
  render(<PhoneInput {...props} />);
  type('2125550123');
  fireEvent.keyDown(field(), { key: 'Enter' });
  fireEvent.keyDown(field(), { key: 'Enter' });
  expect(mockSend).toHaveBeenCalledTimes(1);
  expect(screen.getAllByRole('button').some((b) => b.ariaBusy === 'true')).toBe(true);
});

it('keeps the number typed before, to correct it', () => {
  mockUi.componentData = { phoneCode: { ...SENT, typed: '212 555 0132' } };
  render(<PhoneInput {...props} />);
  expect(field()).toHaveValue('212 555 0132');
});

it('goes back to the email', () => {
  render(<PhoneInput {...props} />);
  fireEvent.click(screen.getByRole('button', { name: 'Use email' }));
  expect(onUseEmail).toHaveBeenCalledTimes(1);
});

it('leaves the person where they went when the answer comes late', async () => {
  let answer = (_sent: SentPhoneCode) => {};
  mockSend.mockReturnValue(
    new Promise<SentPhoneCode>((resolve) => {
      answer = resolve;
    }),
  );
  const { unmount } = render(<PhoneInput {...props} />);
  type('2125550123');
  send();
  // Cancelled, say, or signed in with a passkey.
  unmount();
  await act(async () => answer(SENT));
  expect(mockUi.setUiState).not.toHaveBeenCalled();
  expect(mockUi.setComponentData).not.toHaveBeenCalled();
});

describe('each state', () => {
  const failWith = async (kind: PhoneCodeFailure, retryAfterSeconds?: number) => {
    mockSend.mockRejectedValue(new PhoneCodeError(kind, undefined, retryAfterSeconds));
    render(<PhoneInput {...props} />);
    type('415 555');
    send();
    return screen.findByRole('alert');
  };

  // On the field, and announced.
  it.each([
    ['number', 'Enter a 10-digit US or Canada number.'],
    ['country', 'We can’t text numbers in this country yet. Use your email instead.'],
  ] as const)('%s, next to the field', async (kind, text) => {
    expect(await failWith(kind)).toHaveTextContent(text);
    expect(field()).toHaveAttribute('aria-invalid', 'true');
    expect(field()).toHaveAccessibleDescription(text);
    // Typing again takes it away.
    type('415 555 0');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(field()).not.toHaveAttribute('aria-invalid');
  });

  it.each([
    [
      'locked',
      700,
      'Too many codes for this number.Try again in 12 minutes, or use your email.',
    ],
    ['off', undefined, 'We can’t text codes right now.Use your email instead.'],
    [
      'refused',
      undefined,
      'We couldn’t text this number.Landlines and some internet numbers don’t get texts. Use your email instead.',
    ],
  ] as const)('%s, above it', async (kind, retry, text) => {
    expect(await failWith(kind, retry)).toHaveTextContent(text);
    expect(field()).not.toHaveAttribute('aria-invalid');
    expect(field()).toHaveValue('415 555');
    expect(mockUi.setUiState).not.toHaveBeenCalled();
  });
});
