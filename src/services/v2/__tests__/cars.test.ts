/* eslint-disable import/first -- vi.mock calls must precede the imports they mock */
/**
 * The cars service. The SDK's flows and sign-in are stand-ins; the org host
 * client, the custody and the directory client only record how they were made.
 */
const made = vi.hoisted(() => ({
  orgHosts: [] as Array<{ url: string; sessions: (...args: unknown[]) => unknown }>,
  custodies: [] as Array<{ client: unknown; organizationId: string }>,
  directories: [] as string[],
  turnkeyClients: [] as Array<{ config: unknown; stamper: unknown }>,
}));

vi.mock('@dimo-network/transactions/accounts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@dimo-network/transactions/accounts')>()),
  signIn: vi.fn(),
  turnkeyWalletDidKey: vi.fn(),
  openRepository: vi.fn(),
  listCars: vi.fn(),
  addCar: vi.fn(),
  finishCar: vi.fn(),
  carAccess: vi.fn(),
  revokeShare: vi.fn(),
  shareCar: vi.fn(),
  OrgHostClient: class {
    constructor(opts: { url: string; sessions: (...args: unknown[]) => unknown }) {
      made.orgHosts.push(opts);
    }
  },
  TurnkeyCarCustody: class {
    constructor(opts: { client: unknown; organizationId: string }) {
      made.custodies.push(opts);
    }
  },
  DirectoryClient: class {
    constructor(url: string) {
      made.directories.push(url);
    }
  },
}));
vi.mock('@turnkey/http', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@turnkey/http')>()),
  TurnkeyClient: class {
    constructor(
      public config: unknown,
      public stamper: unknown,
    ) {
      made.turnkeyClients.push(this);
    }
  },
}));
vi.mock('../../turnkeyService', () => ({
  getKernelSigner: () => ({
    config: { turnkeyApiBaseUrl: 'https://api.turnkey.example' },
  }),
}));
vi.mock('../accountsV2', () => ({
  ensureV2Session: vi.fn(),
  v2Config: () => ({
    accountsUrl: 'https://accounts.dev.dimo.org',
    dauthUrl: 'https://dauth.dev.dimo.zone',
    directoryUrl: 'https://did.dev.dimo.zone',
    turnkeyParentOrgId: 'parent-org',
    rpcUrls: { 80002: 'https://rpc.example/amoy' },
  }),
}));

import {
  addCar as sdkAddCar,
  carAccess as sdkCarAccess,
  finishCar as sdkFinishCar,
  listCars,
  openRepository,
  revokeShare,
  shareCar,
  signIn,
  TurnkeyWalletSigner,
  turnkeyWalletDidKey,
  type Session,
} from '@dimo-network/transactions/accounts';
import type { ApiKeyStamper } from '@turnkey/api-key-stamper';
import type { Hex } from 'viem';

import { clearSessionStamper, setSessionStamper } from '../../sessionStamper';
import { ensureV2Session, type V2Ready } from '../accountsV2';
import type { OtherAccountSession } from '../otherAccount';
import {
  addCar,
  canShare,
  carAccess,
  carsContext,
  carsContextFor,
  CarsUnavailableError,
  exchangeIdentity,
  finishCar,
  loadCars,
  revoke,
  ShareCarsError,
  shareCars,
} from '../cars';

const ENV = {
  REACT_APP_ORG_HOST_URL: 'https://org-host.example',
};
const ORG_HOST = 'https://org-host.example';
const PERSON = 'did:dimo:personpersonpersonperson';
const CAR = 'did:dimo:carcarcarcarcarcarcarcarca';
const APP = 'did:dimo:appappappappappappappapp';
const WALLET: Hex = '0x1111111111111111111111111111111111111111';
const WALLET_DID_KEY = 'did:key:zQ3shWallet';
const USER = {
  subOrganizationId: 'sub-jun',
  walletAddress: WALLET,
  smartContractAddress: '0xabcdef000000000000000000000000000000abcd' as Hex,
};
const dpopKey = { keyPair: {} } as unknown as Session['dpopKey'];

const ready = (): V2Ready => ({
  kind: 'ready',
  session: {
    did: PERSON,
    token: 'accounts-token',
    expiresAt: new Date(Date.now() + 900_000),
    dpopKey,
    scopes: ['read', 'write'],
  },
  walletAccount: {} as V2Ready['walletAccount'],
  chainId: 80002,
});

/** An org host session that lasts `ms` by the device clock. */
const orgHostSession = (ms = 900_000, clockOffsetMs?: number): Session => ({
  did: PERSON,
  token: `org-host-${Math.random()}`,
  expiresAt: new Date(Date.now() + ms),
  dpopKey,
  scopes: ['read'],
  ...(clockOffsetMs === undefined ? {} : { clockOffsetMs }),
});

let stamper: ApiKeyStamper;
const openTurnkeySession = () => {
  stamper = { stamp: vi.fn() } as unknown as ApiKeyStamper;
  setSessionStamper(stamper, Date.now() + 3_600_000);
};
const sessionsOf = (index = made.orgHosts.length - 1) =>
  made.orgHosts[index].sessions as (
    scope: string,
    opts?: { fresh?: boolean },
  ) => Promise<Session>;

beforeEach(() => {
  Object.assign(process.env, ENV);
  made.orgHosts = [];
  made.custodies = [];
  made.directories = [];
  made.turnkeyClients = [];
  openTurnkeySession();
  vi.mocked(ensureV2Session).mockImplementation(async () => ready());
  vi.mocked(turnkeyWalletDidKey).mockResolvedValue(WALLET_DID_KEY);
  vi.mocked(signIn).mockImplementation(async () => orgHostSession());
  vi.mocked(openRepository).mockResolvedValue({ dimoOrgKey: 'did:key:zDnaeOrg' });
  vi.mocked(listCars).mockResolvedValue([{ did: CAR, finished: true, state: 'active' }]);
});
afterEach(() => {
  clearSessionStamper();
  Object.keys(ENV).forEach((key) => delete process.env[key]);
  vi.useRealTimers();
});

describe('carsContext', () => {
  it("is the person's DID, wallet, directory, org host and custody", async () => {
    const ctx = await carsContext(USER);

    expect(ctx.person).toBe(PERSON);
    expect(ctx.orgHostUrl).toBe(ORG_HOST);
    expect(made.directories).toEqual(['https://did.dev.dimo.zone']);
    expect(made.orgHosts).toEqual([{ url: ORG_HOST, sessions: expect.any(Function) }]);
    expect(ctx.wallet).toBeInstanceOf(TurnkeyWalletSigner);
    expect(ctx.wallet.didKey).toBe(WALLET_DID_KEY);
  });

  it("keeps the custody keys in the user's sub-org, signed with the session stamper", async () => {
    await carsContext(USER);

    expect(made.turnkeyClients).toEqual([
      { config: { baseUrl: 'https://api.turnkey.example' }, stamper },
    ]);
    const [client] = made.turnkeyClients;
    expect(made.custodies).toEqual([{ client, organizationId: 'sub-jun' }]);
    expect(turnkeyWalletDidKey).toHaveBeenCalledWith(client, 'sub-jun', WALLET);
  });

  it.each([
    ['a trailing slash', 'https://org-host.example/'],
    ['slashes and spaces', '  https://org-host.example//  '],
  ])('normalizes an org host URL with %s', async (_, url) => {
    process.env.REACT_APP_ORG_HOST_URL = url;

    const ctx = await carsContext(USER);
    await sessionsOf()('read');

    expect(ctx.orgHostUrl).toBe(ORG_HOST);
    expect(made.orgHosts[0].url).toBe(ORG_HOST);
    expect(vi.mocked(signIn).mock.calls[0][1].audience).toEqual([ORG_HOST]);
  });

  // Sends keep 20 s and fall back to v1; cars have no fallback (turnkeyService.v2.test).
  it('gives the v2 sign-in the cars budget: 45 s, and 30 s a request', async () => {
    await carsContext(USER);

    expect(ensureV2Session).toHaveBeenCalledWith(USER, {
      signInBudgetMs: 45_000,
      requestTimeoutMs: 30_000,
    });
  });

  it('is not allowed without the org host, and asks v2 for nothing', async () => {
    delete process.env.REACT_APP_ORG_HOST_URL;

    await expect(carsContext(USER)).rejects.toMatchObject({
      name: 'CarsUnavailableError',
      reason: 'not_allowed',
    });
    expect(ensureV2Session).not.toHaveBeenCalled();
  });

  it('is unavailable, with the reason, when v2 cannot serve the account', async () => {
    vi.mocked(ensureV2Session).mockResolvedValue({
      kind: 'unavailable',
      reason: 'address_mismatch',
    });

    const failure = carsContext(USER);
    await expect(failure).rejects.toBeInstanceOf(CarsUnavailableError);
    await expect(failure).rejects.toMatchObject({ reason: 'address_mismatch' });
  });

  it('is forgotten once v2 cannot serve the account (signed out)', async () => {
    await carsContext(USER);
    vi.mocked(ensureV2Session).mockResolvedValueOnce({
      kind: 'unavailable',
      reason: 'no_session',
    });
    await expect(carsContext(USER)).rejects.toMatchObject({ reason: 'no_session' });

    await carsContext(USER);
    expect(turnkeyWalletDidKey).toHaveBeenCalledTimes(2);
  });

  it('is reused for the same account and Turnkey session, and made again for a new one', async () => {
    const first = await carsContext(USER);
    expect(await carsContext(USER)).toBe(first);
    expect(turnkeyWalletDidKey).toHaveBeenCalledTimes(1);

    openTurnkeySession();
    expect(await carsContext(USER)).not.toBe(first);
    expect(turnkeyWalletDidKey).toHaveBeenCalledTimes(2);
  });
});

// Grant times (validFrom, issuedAt, the validTo check) follow dauth's clock, not the device's (M3).
describe("the context's clock", () => {
  const withOffset = (clockOffsetMs?: number): V2Ready => {
    const r = ready();
    return {
      ...r,
      session: {
        ...r.session,
        ...(clockOffsetMs === undefined ? {} : { clockOffsetMs }),
      },
    };
  };

  it("is the device clock corrected by the v2 session's offset", async () => {
    vi.useFakeTimers({ now: new Date('2026-11-30T12:00:00Z'), toFake: ['Date'] });
    vi.mocked(ensureV2Session).mockImplementation(async () => withOffset(-90_000));

    const ctx = await carsContext(USER);

    expect(ctx.now?.().toISOString()).toBe('2026-11-30T11:58:30.000Z');
  });

  it('follows the latest session, and is the device clock when the session has no offset', async () => {
    vi.useFakeTimers({ now: new Date('2026-11-30T12:00:00Z'), toFake: ['Date'] });
    vi.mocked(ensureV2Session).mockImplementationOnce(async () => withOffset(5_000));
    const ctx = await carsContext(USER);
    expect(ctx.now?.().toISOString()).toBe('2026-11-30T12:00:05.000Z');

    vi.mocked(ensureV2Session).mockImplementation(async () => withOffset());
    expect(await carsContext(USER)).toBe(ctx);
    expect(ctx.now?.().toISOString()).toBe('2026-11-30T12:00:00.000Z');
  });

  it('is the clock shareCar gets', async () => {
    vi.useFakeTimers({ now: new Date('2026-11-30T12:00:00Z'), toFake: ['Date'] });
    vi.mocked(ensureV2Session).mockImplementation(async () => withOffset(60_000));
    vi.mocked(shareCar).mockResolvedValue({ uri: 'at://x/y/z', pending: false });

    await shareCars(USER, { cars: [CAR], to: APP, abilities: ['raw:read'] });

    const [ctx] = vi.mocked(shareCar).mock.calls[0];
    expect(ctx.now?.().toISOString()).toBe('2026-11-30T12:01:00.000Z');
  });
});

describe('org host sessions', () => {
  it('signs the wallet in with the org host as the audience and the scope asked for', async () => {
    const ctx = await carsContext(USER);
    const session = await sessionsOf()('approve');

    expect(signIn).toHaveBeenCalledWith(
      expect.objectContaining({ dauthUrl: 'https://dauth.dev.dimo.zone' }),
      {
        did: PERSON,
        signer: ctx.wallet,
        fragment: 'wallet',
        scope: ['approve'],
        audience: [ORG_HOST],
        dpopKey,
      },
    );
    expect(session).toBe(await vi.mocked(signIn).mock.results[0].value);
  });

  it('keeps one session per scope', async () => {
    await carsContext(USER);
    const sessions = sessionsOf();

    const read = await sessions('read');
    expect(await sessions('read')).toBe(read);
    const write = await sessions('write');
    expect(write).not.toBe(read);
    expect(await sessions('write')).toBe(write);
    expect(vi.mocked(signIn).mock.calls.map(([, args]) => args.scope)).toEqual([
      ['read'],
      ['write'],
    ]);
  });

  it('signs in again 20 s before a session expires', async () => {
    vi.useFakeTimers({ now: Date.parse('2026-11-30T12:00:00Z'), toFake: ['Date'] });
    vi.mocked(signIn).mockImplementation(async () => orgHostSession(30_000));
    await carsContext(USER);
    const sessions = sessionsOf();

    const first = await sessions('read');
    vi.setSystemTime(Date.now() + 9_000);
    expect(await sessions('read')).toBe(first);
    vi.setSystemTime(Date.now() + 2_000);
    expect(await sessions('read')).not.toBe(first);
    expect(signIn).toHaveBeenCalledTimes(2);
  });

  // signIn sets expiresAt as the device's time plus the token's lifetime, so the
  // token runs out at expiresAt by the device clock whatever the clock offset:
  // adding the offset would keep a token past its end when the device runs ahead.
  it.each([
    ['ahead of', -60_000],
    ['behind', 15_000],
  ])(
    'times the session by the clock that set it, with the device %s the server',
    async (_, clockOffsetMs) => {
      vi.useFakeTimers({ now: Date.parse('2026-11-30T12:00:00Z'), toFake: ['Date'] });
      vi.mocked(signIn).mockImplementation(async () =>
        orgHostSession(30_000, clockOffsetMs),
      );
      await carsContext(USER);
      const sessions = sessionsOf();

      const first = await sessions('read');
      vi.setSystemTime(Date.now() + 9_000);
      expect(await sessions('read')).toBe(first);
      vi.setSystemTime(Date.now() + 2_000);
      expect(await sessions('read')).not.toBe(first);
    },
  );

  it('signs in again when asked for a fresh session', async () => {
    await carsContext(USER);
    const sessions = sessionsOf();

    const first = await sessions('write');
    const fresh = await sessions('write', { fresh: true });
    expect(fresh).not.toBe(first);
    expect(await sessions('write')).toBe(fresh);
  });

  it('does not keep a failed sign-in', async () => {
    vi.mocked(signIn).mockRejectedValueOnce(new Error('dauth down'));
    await carsContext(USER);
    const sessions = sessionsOf();

    await expect(sessions('read')).rejects.toThrow('dauth down');
    await expect(sessions('read')).resolves.toMatchObject({ did: PERSON });
    expect(signIn).toHaveBeenCalledTimes(2);
  });
});

// Car details: dauth's /exchange takes only an identity token addressed to it.
describe('exchange identity', () => {
  it('signs the wallet in for the read scope, with the exchange as the audience and the same DPoP key', async () => {
    const session = await exchangeIdentity(USER);

    const ctx = await carsContext(USER);
    expect(signIn).toHaveBeenCalledWith(
      expect.objectContaining({ dauthUrl: 'https://dauth.dev.dimo.zone' }),
      {
        did: PERSON,
        signer: ctx.wallet,
        fragment: 'wallet',
        scope: ['read'],
        audience: ['https://dauth.dev.dimo.zone/exchange'],
        dpopKey,
      },
    );
    expect(session).toBe(await vi.mocked(signIn).mock.results[0].value);
  });

  it('is reused until it ends soon, and signed in again when asked fresh', async () => {
    const first = await exchangeIdentity(USER);
    expect(await exchangeIdentity(USER)).toBe(first);
    expect(signIn).toHaveBeenCalledTimes(1);

    const fresh = await exchangeIdentity(USER, { fresh: true });
    expect(fresh).not.toBe(first);
    expect(signIn).toHaveBeenCalledTimes(2);
  });

  it('is not allowed without the org host', async () => {
    delete process.env.REACT_APP_ORG_HOST_URL;
    await expect(exchangeIdentity(USER)).rejects.toMatchObject({ reason: 'not_allowed' });
    expect(signIn).not.toHaveBeenCalled();
  });
});

describe('canShare', () => {
  it('offers only an active car', () => {
    expect(canShare({ did: CAR, finished: true, state: 'active' })).toBe(true);
  });

  it.each(['deleted-soft', 'deleted-hard', 'sold', 'unfinished'] as const)(
    'never a %s car',
    (state) => {
      expect(canShare({ did: CAR, finished: state !== 'unfinished', state })).toBe(false);
    },
  );
});

describe('the flows', () => {
  it('opens the repository on first use, then lists', async () => {
    expect(await loadCars(USER)).toEqual([{ did: CAR, finished: true, state: 'active' }]);
    expect(await loadCars(USER)).toEqual([{ did: CAR, finished: true, state: 'active' }]);

    const ctx = await carsContext(USER);
    expect(openRepository).toHaveBeenCalledTimes(1);
    expect(openRepository).toHaveBeenCalledWith(ctx);
    expect(listCars).toHaveBeenCalledTimes(2);
  });

  it('opens the repository again after a failed open', async () => {
    vi.mocked(openRepository).mockRejectedValueOnce(new Error('directory down'));

    await expect(loadCars(USER)).rejects.toThrow('directory down');
    await loadCars(USER);
    expect(openRepository).toHaveBeenCalledTimes(2);
    expect(listCars).toHaveBeenCalledTimes(1);
  });

  it('adds a car in an open repository', async () => {
    vi.mocked(sdkAddCar).mockResolvedValue({
      did: CAR,
      finished: false,
      state: 'unfinished',
    });

    expect(await addCar(USER)).toEqual({
      did: CAR,
      finished: false,
      state: 'unfinished',
    });
    const ctx = await carsContext(USER);
    expect(openRepository).toHaveBeenCalledWith(ctx);
    expect(sdkAddCar).toHaveBeenCalledWith(ctx);
  });

  it('finishes a car', async () => {
    await finishCar(USER, CAR);
    expect(sdkFinishCar).toHaveBeenCalledWith(await carsContext(USER), CAR);
  });

  it("marks only the person's own grants as revocable", async () => {
    const own = `at://${PERSON}/network.dimo.delegation/3kabc`;
    const below = `at://${APP}/network.dimo.delegation/3kdef`;
    vi.mocked(sdkCarAccess).mockResolvedValue([
      { to: APP, from: PERSON, abilities: ['telemetry:read'], uri: own },
      { to: 'did:dimo:other', from: APP, abilities: ['telemetry:read'], uri: below },
    ]);

    expect(await carAccess(USER, CAR)).toEqual([
      expect.objectContaining({ uri: own, revocable: true }),
      expect.objectContaining({ uri: below, revocable: false }),
    ]);
    expect(sdkCarAccess).toHaveBeenCalledWith(await carsContext(USER), CAR);
  });

  it('revokes a grant by its URI', async () => {
    const uri = `at://${PERSON}/network.dimo.delegation/3kabc`;
    await revoke(USER, uri);
    expect(revokeShare).toHaveBeenCalledWith(await carsContext(USER), uri);
  });

  it('shares each car with the grantee, limited to the app', async () => {
    const other = 'did:dimo:othercarothercarothercar';
    const grantee = 'did:dimo:granteegranteegranteegra';
    const validTo = new Date('2027-01-01T00:00:00Z');
    vi.mocked(shareCar).mockImplementation(async (_, { vehicle }) => ({
      uri: `at://${PERSON}/network.dimo.delegation/${vehicle.slice(-4)}`,
      pending: false,
    }));

    const shared = await shareCars(USER, {
      cars: [CAR, other],
      to: grantee,
      abilities: ['telemetry:read', 'location:approximate'],
      validTo,
      client: APP,
    });

    const ctx = await carsContext(USER);
    expect(vi.mocked(shareCar).mock.calls).toEqual([
      [
        ctx,
        {
          vehicle: CAR,
          to: grantee,
          abilities: ['telemetry:read', 'location:approximate'],
          validTo,
          clients: [APP],
        },
      ],
      [
        ctx,
        {
          vehicle: other,
          to: grantee,
          abilities: ['telemetry:read', 'location:approximate'],
          validTo,
          clients: [APP],
        },
      ],
    ]);
    expect(shared.map((s) => s.car)).toEqual([CAR, other]);
  });

  it('stops at the first failure, saying which cars it shared', async () => {
    const other = 'did:dimo:othercarothercarothercar';
    const down = new Error('org host down');
    vi.mocked(shareCar)
      .mockResolvedValueOnce({ uri: 'at://x/y/1', pending: false })
      .mockRejectedValueOnce(down);

    const failure = shareCars(USER, {
      cars: [CAR, other, 'did:dimo:thirdthirdthirdthirdthi'],
      to: APP,
      abilities: ['raw:read'],
    });

    await expect(failure).rejects.toBeInstanceOf(ShareCarsError);
    await expect(failure).rejects.toMatchObject({
      shared: [{ car: CAR, uri: 'at://x/y/1', pending: false }],
      cause: down,
    });
    expect(shareCar).toHaveBeenCalledTimes(2);
  });

  it('shares with no end date and no app when the request names neither', async () => {
    vi.mocked(shareCar).mockResolvedValue({ uri: 'at://x/y/z', pending: false });

    await shareCars(USER, { cars: [CAR], to: APP, abilities: ['raw:read'] });

    expect(vi.mocked(shareCar).mock.calls[0][1]).toEqual({
      vehicle: CAR,
      to: APP,
      abilities: ['raw:read'],
    });
  });
});

describe('carsContextFor', () => {
  const OTHER_STAMPER = { stamp: vi.fn() } as unknown as ApiKeyStamper;
  const OTHER_PERSON = 'did:dimo:otherotherotherotherot';
  const OTHER_WALLET: Hex = '0x2222222222222222222222222222222222222222';
  const otherDpop = { keyPair: { other: true } } as unknown as Session['dpopKey'];
  const other = (): OtherAccountSession => ({
    stamper: OTHER_STAMPER,
    session: {
      did: OTHER_PERSON,
      token: 'other-token',
      expiresAt: new Date(Date.now() + 900_000),
      dpopKey: otherDpop,
      scopes: ['read', 'write'],
      clockOffsetMs: 5_000,
    },
    user: { subOrganizationId: 'sub-other', walletAddress: OTHER_WALLET },
    person: OTHER_PERSON,
    expiresAt: Date.now() + 3_600_000,
  });

  it("builds the second account's context from its own stamper, without the module session", async () => {
    const ctx = await carsContextFor(other());

    expect(ctx.person).toBe(OTHER_PERSON);
    expect(made.turnkeyClients).toEqual([
      { config: { baseUrl: 'https://api.turnkey.example' }, stamper: OTHER_STAMPER },
    ]);
    expect(made.custodies).toEqual([
      { client: made.turnkeyClients[0], organizationId: 'sub-other' },
    ]);
    expect(turnkeyWalletDidKey).toHaveBeenCalledWith(
      made.turnkeyClients[0],
      'sub-other',
      OTHER_WALLET,
    );
    expect(ensureV2Session).not.toHaveBeenCalled();
  });

  it("signs the second account's org host sessions with its own DPoP key", async () => {
    await carsContextFor(other());
    await sessionsOf()('read');

    expect(signIn).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ did: OTHER_PERSON, dpopKey: otherDpop }),
    );
  });

  it("doesn't replace the signed-in account's cached context or clock", async () => {
    const first = await carsContext(USER);
    const second = await carsContextFor(other());
    const third = await carsContext(USER);

    expect(second).not.toBe(first);
    expect(third).toBe(first);
    expect(second.person).toBe(OTHER_PERSON);
    expect(first.person).toBe(PERSON);
    // The other session's clock offset is its own.
    const offset = second.now!().getTime() - Date.now();
    expect(offset).toBeGreaterThanOrEqual(4_900);
    expect(Math.abs(first.now!().getTime() - Date.now())).toBeLessThan(1_000);
  });

  it('is refused where cars are not allowed', async () => {
    delete process.env.REACT_APP_ORG_HOST_URL;
    await expect(carsContextFor(other())).rejects.toBeInstanceOf(CarsUnavailableError);
  });
});
