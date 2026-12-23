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
import { authenticateUser, sessionNaming } from '../signInSteps';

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

describe('sessionNaming', () => {
  const DID = 'did:dimo:pppppppppppppppppppppppp';
  const ask = () =>
    sessionNaming({
      clientId: 'node-relay',
      redirectUri: 'https://login.dimo.org',
      smartContractAddress: '0x5555555555555555555555555555555555555555',
      nonce: DID,
    });
  const answer = (challenge: string) =>
    vi.mocked(generateChallenge).mockResolvedValue({
      success: true,
      data: { challenge, state: 'st' },
    } as never);

  it('asks dex for a session that names the DID', async () => {
    const challenge =
      'login.dimo.org wants you to sign in with your Ethereum account:\n0x5';
    answer(challenge);
    vi.mocked(signChallenge).mockResolvedValue('0xsignature');
    vi.mocked(submitWeb3Challenge).mockResolvedValue({
      success: true,
      data: { access_token: 'named' },
    } as never);
    expect(await ask()).toBe('named');
    expect(generateChallenge).toHaveBeenCalledWith({
      clientId: 'node-relay',
      domain: 'https://login.dimo.org',
      scope: 'openid email',
      address: '0x5555555555555555555555555555555555555555',
      nonce: DID,
    });
    expect(signChallenge).toHaveBeenCalledWith(challenge);
  });

  it('signs nothing that isn’t a sign-in', async () => {
    answer('{"type":"dimo.sacd"}');
    await expect(ask()).rejects.toThrow('isn’t a sign-in');
    expect(signChallenge).not.toHaveBeenCalled();
  });
});
