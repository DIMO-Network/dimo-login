/* eslint-disable import/first -- vi.mock calls must precede the imports they mock */
/**
 * The sign-in code an app DID gets (spec §2 step 4): the person's DID and
 * wallet signer come from the car context (the accounts v2 sign-in, its DID
 * claimed first if need be), and the SDK's appSignInCode makes the code.
 */
vi.mock('@dimo-network/transactions/accounts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@dimo-network/transactions/accounts')>()),
  appSignInCode: vi.fn(),
}));
vi.mock('../cars', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../cars')>()),
  carsContext: vi.fn(),
}));
vi.mock('../accountsV2', () => ({
  v2Config: () => ({
    accountsUrl: 'https://accounts.dev.dimo.org',
    dauthUrl: 'https://dauth.dev.dimo.zone',
    directoryUrl: 'https://did.dev.dimo.zone',
    turnkeyParentOrgId: 'parent-org',
    rpcUrls: { 80002: 'https://rpc.example/amoy' },
  }),
}));

import { appSignInCode } from '@dimo-network/transactions/accounts';

import { carsContext, CarsUnavailableError } from '../cars';
import { signInCodeForApp } from '../appSignIn';

const APP = 'did:dimo:appappappappappappappapp';
const PERSON = 'did:dimo:personpersonpersonperson';
const JKT = 'NzbLsXh8uDCcd-6MNwXF4W_7noWXFZAfHkxZsRGC9Xs';
const USER = {
  subOrganizationId: 'sub-jun',
  walletAddress: '0x1111111111111111111111111111111111111111' as const,
  smartContractAddress: '0x5555555555555555555555555555555555555555' as const,
};
const WALLET = { sign: vi.fn() };
const ON = {
  REACT_APP_ORG_HOST_URL: 'https://org-host.example',
  REACT_APP_DAUTH_URL: 'https://dauth.dev.dimo.zone',
  REACT_APP_DID_DIRECTORY_URL: 'https://did.dev.dimo.zone',
};

beforeEach(() => {
  Object.assign(process.env, ON);
  vi.mocked(carsContext).mockResolvedValue({ person: PERSON, wallet: WALLET } as never);
  vi.mocked(appSignInCode).mockResolvedValue('the-code');
});
afterEach(() => Object.keys(ON).forEach((key) => delete process.env[key]));

it("signs the app's challenge with the person's wallet key", async () => {
  expect(await signInCodeForApp(USER, { app: APP, jkt: JKT })).toBe('the-code');

  expect(carsContext).toHaveBeenCalledWith(USER);
  expect(appSignInCode).toHaveBeenCalledWith({
    dauthUrl: 'https://dauth.dev.dimo.zone',
    did: PERSON,
    signer: WALLET,
    fragment: 'wallet',
    app: APP,
    jkt: JKT,
    fetchImpl: expect.any(Function),
  });
});

it.each([
  'REACT_APP_ORG_HOST_URL',
  'REACT_APP_DAUTH_URL',
  'REACT_APP_DID_DIRECTORY_URL',
] as const)('is not allowed without %s, and signs nothing', async (name) => {
  delete process.env[name];

  await expect(signInCodeForApp(USER, { app: APP, jkt: JKT })).rejects.toMatchObject({
    name: 'CarsUnavailableError',
    reason: 'not_allowed',
  });
  expect(carsContext).not.toHaveBeenCalled();
  expect(appSignInCode).not.toHaveBeenCalled();
});

it('fails as the accounts v2 sign-in does, and signs nothing', async () => {
  vi.mocked(carsContext).mockRejectedValue(new CarsUnavailableError('v2_down'));

  await expect(signInCodeForApp(USER, { app: APP, jkt: JKT })).rejects.toMatchObject({
    reason: 'v2_down',
  });
  expect(appSignInCode).not.toHaveBeenCalled();
});

it('gives each dauth request a timeout', async () => {
  await signInCodeForApp(USER, { app: APP, jkt: JKT });
  const { fetchImpl } = vi.mocked(appSignInCode).mock.calls[0][0];
  const fetchSpy = vi.fn(async () => new Response('{}'));
  vi.stubGlobal('fetch', fetchSpy);

  await fetchImpl!('https://dauth.dev.dimo.zone/signin/challenge', { method: 'POST' });

  const init = (fetchSpy.mock.calls[0] as unknown[])[1] as RequestInit;
  expect(init.method).toBe('POST');
  expect(init.signal).toBeInstanceOf(AbortSignal);
  vi.unstubAllGlobals();
});
