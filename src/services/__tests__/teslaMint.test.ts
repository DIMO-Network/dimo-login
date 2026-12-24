import { createCar, type MintPhase } from '../teslaMint';
import * as oracle from '../teslaOracleService';
import { TeslaOracleError, type TeslaReason } from '../teslaOracleService';
import { assertMintPayload } from '../../utils/teslaMintPayload';

vi.mock('../teslaOracleService', async (original) => ({
  ...(await original<typeof import('../teslaOracleService')>()),
  verifyCar: vi.fn(),
  getMintPayload: vi.fn(),
  submitMint: vi.fn(),
  getMintStatus: vi.fn(),
  finalizeCar: vi.fn(),
  getCarStatuses: vi.fn(),
}));
vi.mock('../../utils/teslaMintPayload', () => ({ assertMintPayload: vi.fn() }));

const VIN = '7SAYGDEE1SA000001';
const api = vi.mocked(oracle);
const refuse = (reason: TeslaReason) => new TeslaOracleError(reason);
const sign = vi.fn();
let phases: MintPhase[];
let controller: AbortController;

const run = (vehicleTokenId?: number) =>
  createCar({
    vin: VIN,
    vehicleTokenId,
    owner: '0xowner',
    jwt: 'jwt',
    sign,
    signal: controller.signal,
    onPhase: (phase) => phases.push(phase),
  });

/** Runs it with the waits skipped, and returns the result or the error. */
const settle = async (promise: Promise<number>) => {
  const settled = promise.catch((error: unknown) => error);
  await vi.runAllTimersAsync();
  return settled;
};

beforeEach(() => {
  vi.useFakeTimers();
  phases = [];
  controller = new AbortController();
  api.verifyCar.mockResolvedValue('mint');
  api.getMintPayload.mockResolvedValue({ primaryType: 'X' });
  api.submitMint.mockResolvedValue();
  api.getMintStatus.mockResolvedValue('success');
  api.finalizeCar.mockResolvedValue(42);
  api.getCarStatuses.mockResolvedValue({ [VIN]: { status: 'new' } });
  sign.mockResolvedValue('0xsig');
});
afterEach(() => {
  vi.useRealTimers();
});

it('verifies, signs, sends, waits and finalizes', async () => {
  api.getMintStatus.mockResolvedValueOnce('pending');
  expect(await settle(run())).toBe(42);
  expect(phases).toEqual(['preparing', 'signing', 'creating', 'finishing']);
  expect(assertMintPayload).toHaveBeenCalledWith(
    { primaryType: 'X' },
    { owner: '0xowner', vehicleTokenId: undefined },
  );
  expect(api.submitMint).toHaveBeenCalledWith(VIN, { primaryType: 'X' }, '0xsig', 'jwt');
  expect(api.getMintStatus).toHaveBeenCalledTimes(2);
});

it('reconnects the car it was given', async () => {
  expect(await settle(run(500003))).toBe(42);
  expect(api.verifyCar).toHaveBeenCalledWith(VIN, 500003, 'jwt');
});

it('signs nothing the check refuses', async () => {
  vi.mocked(assertMintPayload).mockImplementation(() => {
    throw new Error('something else');
  });
  expect(await settle(run())).toEqual(new Error('something else'));
  expect(sign).not.toHaveBeenCalled();
});

it('only finalizes a car whose mint already went through', async () => {
  api.verifyCar.mockResolvedValue('finalize');
  expect(await settle(run())).toBe(42);
  expect(sign).not.toHaveBeenCalled();
  expect(api.submitMint).not.toHaveBeenCalled();
});

it('returns a car that got connected in the meantime', async () => {
  api.verifyCar.mockRejectedValue(refuse('vin_not_onboardable'));
  api.getCarStatuses.mockResolvedValue({ [VIN]: { status: 'connected', tokenId: 7 } });
  expect(await settle(run())).toBe(7);
  expect(sign).not.toHaveBeenCalled();
});

it.each<TeslaReason>(['network', 'tesla_unavailable'])(
  'asks what happened when the answer to a sent mint is lost (%s), and sends no other',
  async (reason) => {
    api.submitMint.mockRejectedValue(refuse(reason));
    expect(await settle(run())).toBe(42);
    expect(api.submitMint).toHaveBeenCalledTimes(1);
    expect(sign).toHaveBeenCalledTimes(1);
  },
);

it('stops when the mint is refused outright', async () => {
  api.submitMint.mockRejectedValue(refuse('tesla_login_required'));
  expect(await settle(run())).toMatchObject({ reason: 'tesla_login_required' });
  expect(api.getMintStatus).not.toHaveBeenCalled();
});

it('keeps waiting through a poll that gets no answer', async () => {
  api.getMintStatus.mockRejectedValueOnce(refuse('network'));
  expect(await settle(run())).toBe(42);
});

it('does not take the last mint’s failure for this one’s', async () => {
  api.getMintStatus.mockResolvedValueOnce('failure').mockResolvedValueOnce('pending');
  expect(await settle(run())).toBe(42);
});

it('says when the mint failed', async () => {
  api.getMintStatus.mockResolvedValue('failure');
  expect(await settle(run())).toMatchObject({ name: 'MintFailedError' });
  expect(api.finalizeCar).not.toHaveBeenCalled();
});

it('gives up after six minutes without calling it failed', async () => {
  api.getMintStatus.mockResolvedValue('pending');
  expect(await settle(run())).toMatchObject({ name: 'MintSlowError' });
  expect(api.getMintStatus).toHaveBeenCalledTimes(72);
});

it('reports the car connected when the answer to finalize is lost', async () => {
  api.finalizeCar
    .mockRejectedValueOnce(refuse('network'))
    .mockRejectedValue(refuse('tesla_login_required'));
  api.getCarStatuses.mockResolvedValue({ [VIN]: { status: 'connected', tokenId: 9 } });
  expect(await settle(run())).toBe(9);
});

it('tries again while the new car is still being indexed', async () => {
  api.finalizeCar.mockRejectedValueOnce(refuse('owner_not_confirmed'));
  expect(await settle(run())).toBe(42);
});

it('passes on why finalizing failed', async () => {
  api.finalizeCar.mockRejectedValue(refuse('tesla_login_required'));
  expect(await settle(run())).toMatchObject({ reason: 'tesla_login_required' });
  expect(api.finalizeCar).toHaveBeenCalledTimes(1);
});

it('stops asking once the screen is gone', async () => {
  api.getMintStatus.mockResolvedValue('pending');
  const result = run().catch((error: unknown) => error);
  await vi.advanceTimersByTimeAsync(11_000);
  controller.abort();
  expect(await result).toMatchObject({ name: 'AbortError' });
  await vi.runAllTimersAsync();
  expect(api.getMintStatus).toHaveBeenCalledTimes(2);
});
