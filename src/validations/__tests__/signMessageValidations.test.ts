import { signMessageValidations } from '../signMessageValidations';
import type { AllParams } from '../../types';

const validate = (messageData: unknown) =>
  signMessageValidations.validateMessageData({ messageData } as unknown as AllParams);

it('refuses a DIMO sign-in challenge an app asks to sign', () => {
  const result = validate({
    message: 'auth.dimo.zone wants you to sign in with your Ethereum account:\n0x1',
    isHex: false,
  });
  expect(result.isValid).toBe(false);
  expect(result.error?.title).toEqual(
    expect.objectContaining({ key: 'error.reserved_message.title' }),
  );
});

it('refuses an SACD agreement an app asks to sign', () => {
  const result = validate({ message: '{"type":"dimo.sacd"}', isHex: false });
  expect(result.isValid).toBe(false);
});

it('signs an app’s own text and a 32-byte hash', () => {
  expect(validate({ message: 'Hello from Acme', isHex: false }).isValid).toBe(true);
  expect(validate({ message: `0x${'ab'.repeat(32)}`, isHex: true }).isValid).toBe(true);
});
