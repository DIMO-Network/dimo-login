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
  getSmartContractAddress: vi.fn(() => '0x5555555555555555555555555555555555555555'),
  getWalletAddress: () => '0x1111111111111111111111111111111111111111',
  initializePasskey: vi.fn(async () => 1_900_000_000_000),
  signChallenge: vi.fn(async () => '0xsignature'),
}));
vi.mock('../passkeyEnrollment', () => ({}));

import { generateChallenge, submitWeb3Challenge } from '../authService';
import { getSmartContractAddress, signChallenge } from '../turnkeyService';
import { authenticateUser, getLoginToken } from '../signInSteps';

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

it.each([
  [
    'the challenge is asked for',
    generateChallenge,
    { challenge: 'sign me', state: 'st' },
  ],
  ['it is signed', signChallenge, null],
])('left while %s, it goes no further', async (_, step, data) => {
  vi.mocked(signChallenge).mockClear();
  vi.mocked(submitWeb3Challenge).mockClear();
  vi.mocked(generateChallenge).mockResolvedValue({
    success: true,
    data: { challenge: 'sign me', state: 'st' },
  } as never);
  const leaving = new AbortController();
  vi.mocked(step).mockImplementationOnce((async () => {
    leaving.abort();
    return data ? { success: true, data } : '0xsignature';
  }) as never);

  await expect(
    authenticateUser(
      '0x2222222222222222222222222222222222222222',
      'https://app.example/cb',
      'sub-jun',
      passkey,
      { left: leaving.signal },
    ),
  ).rejects.toMatchObject({ name: 'AbortError' });
  // The wallet may hold another person's session by then.
  expect(signChallenge).toHaveBeenCalledTimes(data ? 0 : 1);
  expect(submitWeb3Challenge).not.toHaveBeenCalled();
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

describe('the login’s own token', () => {
  const b64 = (value: object) => btoa(JSON.stringify(value)).replace(/=+$/, '');
  const jwt = (exp: number) => `${b64({ alg: 'RS256' })}.${b64({ exp })}.sig`;
  const inAnHour = () => Math.floor(Date.now() / 1000) + 3600;

  beforeEach(() => {
    vi.mocked(signChallenge).mockResolvedValue('0xsig');
    vi.mocked(generateChallenge).mockResolvedValue({
      success: true,
      data: { challenge: 'sign me', state: 'st' },
    } as never);
  });

  it('is issued to the login’s client, kept, and renewed when it runs out', async () => {
    const answer = (token: string) =>
      vi.mocked(submitWeb3Challenge).mockResolvedValue({
        success: true,
        data: { access_token: token },
      } as never);
    // About to end: not worth keeping.
    answer(jwt(Math.floor(Date.now() / 1000) + 30));
    await getLoginToken();
    const token = jwt(inAnHour());
    answer(token);
    expect(await getLoginToken()).toBe(token);
    expect(await getLoginToken()).toBe(token);
    expect(submitWeb3Challenge).toHaveBeenCalledTimes(2);
    expect(generateChallenge).toHaveBeenCalledWith({
      clientId: 'login-with-dimo',
      domain: 'https://login.dev.dimo.org',
      scope: 'openid email',
      address: '0x5555555555555555555555555555555555555555',
    });

    // Another account signed in: it gets its own.
    vi.mocked(getSmartContractAddress).mockReturnValue(
      '0x6666666666666666666666666666666666666666',
    );
    const other = jwt(inAnHour() + 1);
    answer(other);
    expect(await getLoginToken()).toBe(other);
  });

  it('needs an open wallet session', async () => {
    vi.mocked(getSmartContractAddress).mockReturnValue(undefined);
    await expect(getLoginToken()).rejects.toThrow('No wallet session is open');
  });
});
