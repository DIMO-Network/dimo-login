/* eslint-disable import/first -- vi.mock calls must precede the imports they mock */
/**
 * The dex step of a sign-in: the challenge that trades the wallet's signature
 * for the app's token. The Turnkey session and the auth API are stand-ins.
 */
vi.mock('../authService', () => ({
  generateChallenge: vi.fn(),
  submitWeb3Challenge: vi.fn(),
}));
vi.mock('../turnkeyService', () => ({
  getKernelSigner: () => ({}),
  getSmartContractAddress: () => '0x5555555555555555555555555555555555555555',
  getWalletAddress: () => '0x1111111111111111111111111111111111111111',
  initializePasskey: vi.fn(async () => 1_900_000_000_000),
  signChallenge: vi.fn(async () => '0xsignature'),
}));
vi.mock('../passkeyEnrollment', () => ({}));

import { generateChallenge, submitWeb3Challenge } from '../authService';
import { signChallenge } from '../turnkeyService';
import { authenticateUser } from '../signInSteps';

const passkey = { stamp: vi.fn() } as never;

it('trades the signed challenge for the app’s token', async () => {
  vi.mocked(generateChallenge).mockResolvedValue({
    success: true,
    data: { challenge: 'sign me', state: 'st' },
  } as never);
  vi.mocked(submitWeb3Challenge).mockResolvedValue({
    success: true,
    data: { access_token: 'jwt' },
  } as never);

  const result = await authenticateUser(
    '0x2222222222222222222222222222222222222222',
    'https://app.example/cb',
    'sub-jun',
    passkey,
  );

  expect(result.accessToken).toBe('jwt');
  expect(generateChallenge).toHaveBeenCalledWith(
    expect.objectContaining({ clientId: '0x2222222222222222222222222222222222222222' }),
  );
});

it('never takes an app DID to dex: the Turnkey session only, and no token', async () => {
  const result = await authenticateUser(
    'did:dimo:appappappappappappappapp' as never,
    'https://app.example/cb',
    'sub-jun',
    passkey,
  );

  expect(result).toEqual({
    accessToken: '',
    smartContractAddress: '0x5555555555555555555555555555555555555555',
    walletAddress: '0x1111111111111111111111111111111111111111',
    turnkeySessionExpiration: 1_900_000_000_000,
  });
  expect(generateChallenge).not.toHaveBeenCalled();
  expect(signChallenge).not.toHaveBeenCalled();
  expect(submitWeb3Challenge).not.toHaveBeenCalled();
});
