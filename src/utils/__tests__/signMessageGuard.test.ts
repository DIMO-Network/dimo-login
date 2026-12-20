import { reservedMessageKind } from '../signMessageGuard';

// dex's web3 challenge (siwe-go), as generate_challenge returns it.
const DEX_CHALLENGE = [
  'auth.dimo.zone wants you to sign in with your Ethereum account:',
  '0x1234567890abcdef1234567890ABCDEF12345678',
  '',
  'console.dimo.org is asking you sign in.',
  '',
  'URI: https://auth.dimo.zone',
  'Version: 1',
  'Chain ID: 1',
  'Nonce: abcdefghijklmnopqrstuvwxyz0123',
  'Issued At: 2026-12-20T12:00:00Z',
].join('\n');

describe('reservedMessageKind', () => {
  it('refuses a dex sign-in challenge (EIP-4361)', () => {
    expect(reservedMessageKind(DEX_CHALLENGE)).toBe('sign_in');
  });

  it('refuses one with other casing or spacing', () => {
    expect(
      reservedMessageKind('x WANTS you to  sign in\nwith your Ethereum   account: 0x1'),
    ).toBe('sign_in');
  });

  it('refuses an SACD agreement', () => {
    const sacd = JSON.stringify({ specVersion: '1.0', type: 'dimo.sacd', data: {} });
    expect(reservedMessageKind(sacd)).toBe('agreement');
  });

  it('lets an app’s own message through', () => {
    expect(reservedMessageKind('I agree to the Acme terms, nonce 42')).toBeNull();
    expect(reservedMessageKind('Sign in to Acme')).toBeNull();
  });
});
