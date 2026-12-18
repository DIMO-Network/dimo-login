/* eslint-disable import/first -- vi.mock calls must precede the imports they mock */
/**
 * The car move service over stand-ins for the SDK's moveCar and openRepository
 * and the two accounts' contexts (the real error classes).
 */
vi.mock('@dimo-network/transactions/accounts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@dimo-network/transactions/accounts')>()),
  moveCar: vi.fn(),
  openRepository: vi.fn(),
}));
const FROM = vi.hoisted(() => ({ person: 'did:dimo:personpersonpersonperson' }));
const TO = vi.hoisted(() => ({ person: 'did:dimo:otherotherotherotherot' }));
vi.mock('../cars', () => ({
  openContext: vi.fn(async () => FROM),
  carsContextFor: vi.fn(async () => TO),
}));
vi.mock('../accountsV2', () => ({ forgetV2Session: vi.fn() }));
vi.mock('../otherAccount', () => ({
  requestOtherAccountCode: vi.fn(),
  signInOtherAccount: vi.fn(),
}));
const STEPS = vi.hoisted(() => ({ steps: true }));
vi.mock('../../walletLoader', () => ({
  signInStepsWithSigner: vi.fn(async () => STEPS),
}));

import {
  CarMoveIncompleteError,
  ClockSkewError,
  DeactivatedError,
  DirectoryRejectedError,
  HeadMovedError,
  moveCar as sdkMoveCar,
  openRepository,
  PolicyError,
  UsageError,
} from '@dimo-network/transactions/accounts';

import { forgetV2Session } from '../accountsV2';
import { carsContextFor, openContext } from '../cars';
import {
  isSignedInAccount,
  moveCar,
  moveFailure,
  OtherAccountSignedOutError,
  signInToOtherAccount,
} from '../carMove';
import type { OtherAccountSession } from '../otherAccount';
import { signInOtherAccount } from '../otherAccount';

const USER = { subOrganizationId: 'sub-jun' };
const CAR = 'did:dimo:weekendcarweekendcarweek';
const other = (person = TO.person, expiresAt = Date.now() + 900_000) =>
  ({ person, expiresAt }) as OtherAccountSession;

beforeEach(() => {
  vi.mocked(openRepository).mockResolvedValue({ dimoOrgKey: 'did:key:zorg' });
});

describe('moveCar', () => {
  it('opens the other account’s repository, then moves the car from this account to it', async () => {
    const moved = { car: CAR, era: 1, reissued: 2, revoked: 2, dropped: [] };
    vi.mocked(sdkMoveCar).mockResolvedValue(moved);
    const session = other();

    await expect(moveCar(USER, session, CAR)).resolves.toEqual(moved);

    expect(openContext).toHaveBeenCalledWith(USER);
    expect(carsContextFor).toHaveBeenCalledWith(session);
    expect(openRepository).toHaveBeenCalledWith(TO);
    // No clockOffsetMs: the contexts' clocks are dauth's already.
    expect(sdkMoveCar).toHaveBeenCalledWith(FROM, TO, CAR);
    expect(vi.mocked(openRepository).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(sdkMoveCar).mock.invocationCallOrder[0],
    );
  });

  it('refuses a move to the signed-in account itself, before any call', async () => {
    const error = await moveCar(USER, other(FROM.person), CAR).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(UsageError);
    expect((error as UsageError).code).toBe('self_move');
    expect(moveFailure(error)).toEqual({ kind: 'self' });
    expect(openRepository).not.toHaveBeenCalled();
    expect(sdkMoveCar).not.toHaveBeenCalled();
  });

  it('asks for the other account again once its session is about to end', async () => {
    const error = await moveCar(USER, other(TO.person, Date.now() + 5_000), CAR).catch(
      (e: unknown) => e,
    );

    expect(error).toBeInstanceOf(OtherAccountSignedOutError);
    expect(moveFailure(error)).toEqual({ kind: 'signed_out' });
    expect(sdkMoveCar).not.toHaveBeenCalled();
  });

  it.each([
    [
      'a refusal',
      new DirectoryRejectedError('invalid transition: effectiveAt too far', 400),
    ],
    // An unknown 4xx: its effectiveAt may have been off too.
    ['a 408', new DirectoryRejectedError('Request Timeout', 408)],
    // Unknown, but its effectiveAt may have been off too: Try again measures afresh.
    ['a 409', new HeadMovedError()],
    ['a time refused', new ClockSkewError(90_000_000)],
  ])(
    'forgets the v2 session after %s, so the next try measures the clock again',
    async (_, error) => {
      vi.mocked(sdkMoveCar).mockRejectedValue(error);

      await expect(moveCar(USER, other(), CAR)).rejects.toBe(error);
      expect(forgetV2Session).toHaveBeenCalled();
    },
  );

  it('keeps the v2 session after an unknown outcome', async () => {
    vi.mocked(sdkMoveCar).mockRejectedValue(new Error('offline'));

    await expect(moveCar(USER, other(), CAR)).rejects.toThrow('offline');
    expect(forgetV2Session).not.toHaveBeenCalled();
  });
});

describe('the other account', () => {
  it('signs in with the code and the loaded sign-in steps', async () => {
    const session = other();
    vi.mocked(signInOtherAccount).mockResolvedValue(session);
    const code = { otpId: 'c-1', otpCode: '123456', encryptionTarget: 't' };

    await expect(signInToOtherAccount('b@x.co', code)).resolves.toBe(session);
    expect(signInOtherAccount).toHaveBeenCalledWith('b@x.co', code, STEPS);
  });

  it('tells the signed-in account apart by its person DID', async () => {
    await expect(isSignedInAccount(USER, other(FROM.person))).resolves.toBe(true);
    await expect(isSignedInAccount(USER, other())).resolves.toBe(false);
  });
});

describe('moveFailure', () => {
  it.each([
    [new UsageError('car_not_controlled', 'sold'), 'not_controlled'],
    [new DeactivatedError(CAR), 'deleted'],
    [new UsageError('car_deleted', 'deleted'), 'deleted'],
    [new UsageError('car_unknown', 'no opening'), 'unknown_car'],
    [new PolicyError('custody_key_missing', 'no key'), 'custody_missing'],
    [new PolicyError('custody_acceptance_invalid', 'bad proof'), 'refused'],
    // The other account's DID can't take the org host or its keys: no retry helps.
    [new PolicyError('service_conflict', 'another org host'), 'account_unavailable'],
    [new PolicyError('rotation_locked', 'not a rotation key'), 'account_unavailable'],
    // Only what the SDK proves didn't land is a refusal (refusalProvesNoSale).
    [new DirectoryRejectedError('invalid signature: bad sig', 400), 'refused'],
    [
      new DirectoryRejectedError('invalid transition: effectiveAt too far', 400),
      'refused',
    ],
    [new DirectoryRejectedError('operation log is full', 422), 'refused'],
    // Everything else may have landed: unknown.
    [new DirectoryRejectedError('Request Timeout', 408), 'failed'],
    [new DirectoryRejectedError('bad request', 400), 'failed'],
    [
      new DirectoryRejectedError('invalid transition: DID has been deactivated', 400),
      'failed',
    ],
    [new DirectoryRejectedError('invalid signature: bad sig', 403), 'failed'],
    [new DirectoryRejectedError('Unprocessable', 422), 'failed'],
    // A 409 may follow an earlier attempt that landed (a lagging read): unknown.
    [new HeadMovedError(), 'failed'],
    [new ClockSkewError(90_000_000), 'clock_skew'],
    [Object.assign(new Error('closed'), { name: 'NotAllowedError' }), 'cancelled'],
    [new Error('offline'), 'failed'],
  ])('reads %s as %s', (error, kind) => {
    expect(moveFailure(error)).toEqual({ kind });
  });

  it('reads a move that landed with app access left to carry over as incomplete', () => {
    const error = new CarMoveIncompleteError(
      {
        car: CAR,
        from: FROM.person,
        to: TO.person,
        era: 1,
        reissued: 1,
        revoked: 0,
        remaining: 2,
        dropped: [],
      },
      new Error('org host down'),
    );
    expect(moveFailure(error)).toEqual({ kind: 'incomplete' });
  });
});
