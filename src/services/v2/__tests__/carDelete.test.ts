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

import {
  CarDeleteIncompleteError,
  DeactivatedError,
  deleteCar as sdkDeleteCar,
  type PendingCarDeletion,
  previewCarDelete,
  resumeCarDelete,
  UsageError,
} from '@dimo-network/transactions/accounts';

import { openContext } from '../cars';
import {
  deleteCar,
  deleteFailure,
  pendingDeleteMode,
  previewDelete,
  previewFailure,
  resumeDelete,
} from '../carDelete';

const USER = { subOrganizationId: 'sub-jun' };
let n = 0;
// The pending deletions outlive a test (module memory): each test has its own car.
const nextCar = () => `did:dimo:car${String(++n).padStart(21, 'a')}`;

const pendingFor = (car: string, mode: 'soft' | 'hard' = 'hard'): PendingCarDeletion => ({
  car,
  mode,
  prevCid: 'bafyprev',
  signedTombstone: {
    type: 'plc_tombstone',
  } as unknown as PendingCarDeletion['signedTombstone'],
  priorErasRetained: [],
});
const deletion = (car: string, mode: 'soft' | 'hard' = 'hard') => ({
  car,
  mode,
  cid: 'bafytomb',
  deletedAt: new Date('2026-12-09T12:00:00Z'),
  priorErasRetained: [],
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
    });

    expect(await previewDelete(USER, car, 'hard')).toEqual({
      state: 'active',
      priorErasRetained: [2],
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
      expect(pendingDeleteMode(USER, car)).toBeUndefined();
    },
  );

  it('keeps a deletion whose outcome is unknown, and resumes it without signing again', async () => {
    const car = nextCar();
    const error = incomplete(car);
    vi.mocked(sdkDeleteCar).mockRejectedValue(error);
    vi.mocked(resumeCarDelete).mockResolvedValue(deletion(car));

    await expect(deleteCar(USER, car, 'hard')).rejects.toBe(error);
    expect(pendingDeleteMode(USER, car)).toBe('hard');
    // For this person only.
    expect(pendingDeleteMode({ subOrganizationId: 'sub-other' }, car)).toBeUndefined();

    expect(await resumeDelete(USER, car)).toEqual(deletion(car));
    expect(resumeCarDelete).toHaveBeenCalledWith(CTX, error.pending);
    expect(sdkDeleteCar).toHaveBeenCalledTimes(1);
    expect(pendingDeleteMode(USER, car)).toBeUndefined();
  });

  it('keeps it while resuming stays inconclusive, or the context cannot be opened', async () => {
    const car = nextCar();
    vi.mocked(sdkDeleteCar).mockRejectedValue(incomplete(car));
    await expect(deleteCar(USER, car, 'hard')).rejects.toThrow();

    vi.mocked(resumeCarDelete).mockRejectedValueOnce(incomplete(car));
    await expect(resumeDelete(USER, car)).rejects.toThrow();
    expect(pendingDeleteMode(USER, car)).toBe('hard');

    vi.mocked(openContext).mockRejectedValueOnce(new Error('signed out'));
    await expect(resumeDelete(USER, car)).rejects.toThrow('signed out');
    expect(pendingDeleteMode(USER, car)).toBe('hard');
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
    expect(pendingDeleteMode(USER, car)).toBeUndefined();
  });

  it('forgets it when a fresh delete finds the car deleted', async () => {
    const car = nextCar();
    vi.mocked(sdkDeleteCar).mockRejectedValueOnce(incomplete(car));
    await expect(deleteCar(USER, car, 'hard')).rejects.toThrow();

    vi.mocked(sdkDeleteCar).mockRejectedValueOnce(new DeactivatedError(car));
    await expect(deleteCar(USER, car, 'hard')).rejects.toBeInstanceOf(DeactivatedError);
    expect(pendingDeleteMode(USER, car)).toBeUndefined();
  });

  it('resumes nothing when nothing is kept', async () => {
    await expect(resumeDelete(USER, nextCar())).rejects.toThrow(
      'No car deletion is pending',
    );
    expect(resumeCarDelete).not.toHaveBeenCalled();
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
    [new UsageError('car_unknown', 'no opening'), { kind: 'failed' }],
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
    ['unfinished', { kind: 'failed' }],
  ] as const)('reads a %s car', (state, failure) => {
    expect(previewFailure({ state, priorErasRetained: [] })).toEqual(failure);
  });
});
