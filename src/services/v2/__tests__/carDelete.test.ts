/* eslint-disable import/first -- vi.mock calls must precede the imports they mock */
/**
 * The car delete service over stand-ins for the SDK's delete calls and the
 * cars context (the real error classes).
 */
vi.mock('@dimo-network/transactions/accounts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@dimo-network/transactions/accounts')>()),
  deleteCar: vi.fn(),
  previewCarDelete: vi.fn(),
  resumeCarDelete: vi.fn(),
}));
const CTX = vi.hoisted(() => ({ person: 'did:dimo:personpersonpersonperson' }));
vi.mock('../cars', () => ({ openContext: vi.fn(async () => CTX) }));
vi.mock('../accountsV2', () => ({ forgetV2Session: vi.fn() }));

import {
  CarDeleteIncompleteError,
  ClockSkewError,
  DeactivatedError,
  deleteCar as sdkDeleteCar,
  type PendingCarDeletion,
  PolicyError,
  previewCarDelete,
  resumeCarDelete,
  UsageError,
} from '@dimo-network/transactions/accounts';

import { forgetV2Session } from '../accountsV2';
import { openContext } from '../cars';
import {
  deleteCar,
  deleteFailure,
  pendingDelete,
  previewDelete,
  previewFailure,
  resumeDelete,
} from '../carDelete';

const USER = { subOrganizationId: 'sub-jun' };
let n = 0;
// The pending deletions outlive a test (module memory): each test has its own car.
const nextCar = () => `did:dimo:car${String(++n).padStart(21, 'a')}`;

const pendingFor = (
  car: string,
  mode: 'soft' | 'hard' = 'hard',
  priorErasRetained: number[] | null = [],
  priorErasErased: number[] = [],
): PendingCarDeletion => ({
  car,
  mode,
  prevCid: 'bafyprev',
  signedTombstone: {
    type: 'plc_tombstone',
  } as unknown as PendingCarDeletion['signedTombstone'],
  priorErasRetained,
  priorErasErased,
});
const deletion = (car: string, mode: 'soft' | 'hard' = 'hard') => ({
  car,
  mode,
  cid: 'bafytomb',
  deletedAt: new Date('2026-12-09T12:00:00Z'),
  priorErasRetained: [],
  priorErasErased: [],
});
const incomplete = (
  car: string,
  code?: 'car_delete_stale' | 'car_delete_clock_skew',
  applied?: 'soft' | 'hard',
) =>
  new CarDeleteIncompleteError(
    pendingFor(car),
    new Error('directory down'),
    code,
    applied,
  );

beforeEach(() => {
  vi.mocked(openContext).mockImplementation(async () => CTX as never);
});

describe('previewDelete', () => {
  it('reads what the delete would do, in the open context', async () => {
    const car = nextCar();
    vi.mocked(previewCarDelete).mockResolvedValue({
      state: 'active',
      priorErasRetained: [2],
      priorErasErased: [0],
    });

    expect(await previewDelete(USER, car, 'hard')).toEqual({
      state: 'active',
      priorErasRetained: [2],
      priorErasErased: [0],
    });
    expect(openContext).toHaveBeenCalledWith(USER);
    expect(previewCarDelete).toHaveBeenCalledWith(CTX, { car, mode: 'hard' });
  });
});

describe('deleteCar', () => {
  it.each(['soft', 'hard'] as const)(
    'deletes %s, with no clockOffsetMs of its own',
    async (mode) => {
      const car = nextCar();
      vi.mocked(sdkDeleteCar).mockResolvedValue(deletion(car, mode));

      expect(await deleteCar(USER, car, mode)).toEqual(deletion(car, mode));
      // The context's clock is dauth's already (cars.test, "the context's clock"),
      // and deleteCar adds clockOffsetMs to it: passing one would count it twice.
      expect(sdkDeleteCar).toHaveBeenCalledWith(CTX, { car, mode });
      expect(pendingDelete(USER, car)).toBeUndefined();
    },
  );

  it('keeps a deletion whose outcome is unknown, and resumes it without signing again', async () => {
    const car = nextCar();
    const error = incomplete(car);
    vi.mocked(sdkDeleteCar).mockRejectedValue(error);
    vi.mocked(resumeCarDelete).mockResolvedValue(deletion(car));

    await expect(deleteCar(USER, car, 'hard')).rejects.toBe(error);
    expect(pendingDelete(USER, car)?.mode).toBe('hard');
    // For this person only.
    expect(pendingDelete({ subOrganizationId: 'sub-other' }, car)).toBeUndefined();

    expect(await resumeDelete(USER, car)).toEqual(deletion(car));
    expect(resumeCarDelete).toHaveBeenCalledWith(CTX, error.pending);
    expect(sdkDeleteCar).toHaveBeenCalledTimes(1);
    expect(pendingDelete(USER, car)).toBeUndefined();
  });

  it('keeps it while resuming stays inconclusive, or the context cannot be opened', async () => {
    const car = nextCar();
    vi.mocked(sdkDeleteCar).mockRejectedValue(incomplete(car));
    await expect(deleteCar(USER, car, 'hard')).rejects.toThrow();

    vi.mocked(resumeCarDelete).mockRejectedValueOnce(incomplete(car));
    await expect(resumeDelete(USER, car)).rejects.toThrow();
    expect(pendingDelete(USER, car)?.mode).toBe('hard');

    vi.mocked(openContext).mockRejectedValueOnce(new Error('signed out'));
    await expect(resumeDelete(USER, car)).rejects.toThrow('signed out');
    expect(pendingDelete(USER, car)?.mode).toBe('hard');
  });

  it.each([
    ['stale', incomplete('', 'car_delete_stale')],
    ['applied by another tombstone', incomplete('', 'car_delete_stale', 'soft')],
    ['refused for the clock', incomplete('', 'car_delete_clock_skew')],
  ])('forgets the kept deletion once a resume is %s', async (_, failure) => {
    const car = nextCar();
    vi.mocked(sdkDeleteCar).mockRejectedValue(incomplete(car));
    await expect(deleteCar(USER, car, 'hard')).rejects.toThrow();

    vi.mocked(resumeCarDelete).mockRejectedValue(failure);
    await expect(resumeDelete(USER, car)).rejects.toBe(failure);
    expect(pendingDelete(USER, car)).toBeUndefined();
  });

  it('forgets it when a fresh delete finds the car deleted', async () => {
    const car = nextCar();
    vi.mocked(sdkDeleteCar).mockRejectedValueOnce(incomplete(car));
    await expect(deleteCar(USER, car, 'hard')).rejects.toThrow();

    vi.mocked(sdkDeleteCar).mockRejectedValueOnce(new DeactivatedError(car));
    await expect(deleteCar(USER, car, 'hard')).rejects.toBeInstanceOf(DeactivatedError);
    expect(pendingDelete(USER, car)).toBeUndefined();
  });

  it('tells what the kept deletion found of earlier ownership periods, for the resume screen', async () => {
    const car = nextCar();
    vi.mocked(sdkDeleteCar).mockRejectedValue(
      new CarDeleteIncompleteError(
        pendingFor(car, 'hard', [1, 2], [0]),
        new Error('5xx'),
      ),
    );
    await expect(deleteCar(USER, car, 'hard')).rejects.toThrow();

    expect(pendingDelete(USER, car)).toEqual({
      mode: 'hard',
      priorErasRetained: [1, 2],
      priorErasErased: [0],
    });
  });

  it('reads a kept deletion without the eras it erases as erasing none', async () => {
    const car = nextCar();
    const { priorErasErased: _, ...older } = pendingFor(car, 'hard', [1]);
    vi.mocked(sdkDeleteCar).mockRejectedValue(
      new CarDeleteIncompleteError(older, new Error('5xx')),
    );
    await expect(deleteCar(USER, car, 'hard')).rejects.toThrow();

    expect(pendingDelete(USER, car)).toEqual({
      mode: 'hard',
      priorErasRetained: [1],
      priorErasErased: [],
    });
  });

  it('resumes nothing when nothing is kept', async () => {
    await expect(resumeDelete(USER, nextCar())).rejects.toThrow(
      'No car deletion is pending',
    );
    expect(resumeCarDelete).not.toHaveBeenCalled();
  });
});

describe('a time refused', () => {
  it('forgets the v2 session when the directory refuses the time, so the next try measures the clock again', async () => {
    const car = nextCar();
    vi.mocked(sdkDeleteCar).mockRejectedValue(incomplete(car, 'car_delete_clock_skew'));

    await expect(deleteCar(USER, car, 'soft')).rejects.toThrow();
    expect(forgetV2Session).toHaveBeenCalledTimes(1);
  });

  it('forgets it when a resume comes too late', async () => {
    const car = nextCar();
    vi.mocked(sdkDeleteCar).mockRejectedValue(incomplete(car));
    await expect(deleteCar(USER, car, 'hard')).rejects.toThrow();
    vi.mocked(resumeCarDelete).mockRejectedValue(
      incomplete(car, 'car_delete_clock_skew'),
    );

    await expect(resumeDelete(USER, car)).rejects.toThrow();
    expect(forgetV2Session).toHaveBeenCalledTimes(1);
  });

  it('forgets it when a sign-in finds the clock too far off, in the preview too', async () => {
    vi.mocked(previewCarDelete).mockRejectedValue(new ClockSkewError(90_000_000));

    await expect(previewDelete(USER, nextCar(), 'hard')).rejects.toBeInstanceOf(
      ClockSkewError,
    );
    expect(forgetV2Session).toHaveBeenCalledTimes(1);
  });

  it('keeps it for any other failure', async () => {
    const car = nextCar();
    vi.mocked(sdkDeleteCar).mockRejectedValue(incomplete(car, 'car_delete_stale'));
    await expect(deleteCar(USER, car, 'hard')).rejects.toThrow();
    vi.mocked(previewCarDelete).mockRejectedValue(new Error('offline'));
    await expect(previewDelete(USER, car, 'hard')).rejects.toThrow();

    expect(forgetV2Session).not.toHaveBeenCalled();
  });
});

describe('deleteFailure', () => {
  it.each([
    [incomplete('x'), { kind: 'incomplete' }],
    [incomplete('x', 'car_delete_stale'), { kind: 'stale' }],
    [incomplete('x', 'car_delete_stale', 'soft'), { kind: 'already', mode: 'soft' }],
    [incomplete('x', 'car_delete_stale', 'hard'), { kind: 'already', mode: 'hard' }],
    [incomplete('x', 'car_delete_clock_skew'), { kind: 'clock_skew' }],
    [new DeactivatedError('x'), { kind: 'already' }],
    [new UsageError('car_deleted', 'deleted'), { kind: 'already' }],
    [new UsageError('car_not_controlled', 'sold'), { kind: 'not_controlled' }],
    [new UsageError('car_unknown', 'no opening'), { kind: 'unknown_car' }],
    [new PolicyError('custody_key_missing', 'no key'), { kind: 'custody_missing' }],
    [new ClockSkewError(90_000_000), { kind: 'clock_skew' }],
    [
      new DOMException('The prompt was dismissed', 'NotAllowedError'),
      { kind: 'cancelled' },
    ],
    [new DOMException('The prompt was closed', 'AbortError'), { kind: 'cancelled' }],
    [new PolicyError('rotation_locked', 'locked'), { kind: 'failed' }],
    [new UsageError('did_invalid', 'bad DID'), { kind: 'failed' }],
    [new Error('offline'), { kind: 'failed' }],
  ])('reads %s', (error, failure) => {
    expect(deleteFailure(error)).toEqual(failure);
  });
});

describe('previewFailure', () => {
  it.each([
    ['active', null],
    ['deleted-soft', { kind: 'already', mode: 'soft' }],
    ['deleted-hard', { kind: 'already', mode: 'hard' }],
    ['sold', { kind: 'not_controlled' }],
    ['moved', { kind: 'not_controlled' }],
    ['incoming', { kind: 'not_controlled' }],
    ['unfinished', { kind: 'failed' }],
  ] as const)('reads a %s car', (state, failure) => {
    expect(previewFailure({ state, priorErasRetained: [], priorErasErased: [] })).toEqual(
      failure,
    );
  });
});
