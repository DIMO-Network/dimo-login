/* eslint-disable import/first -- vi.mock calls must precede the imports they mock */
/**
 * The sale service over stand-ins for the SDK's transfer calls and the cars
 * context (the real codes and error classes).
 */
vi.mock('@dimo-network/transactions/accounts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@dimo-network/transactions/accounts')>()),
  startTransfer: vi.fn(),
  acceptTransfer: vi.fn(),
  sellCar: vi.fn(),
  claimCar: vi.fn(),
}));
const CTX = vi.hoisted(() => ({ person: 'did:dimo:personpersonpersonperson' }));
vi.mock('../cars', () => ({ openContext: vi.fn(async () => CTX) }));
vi.mock('../accountsV2', () => ({ forgetV2Session: vi.fn() }));

import {
  acceptTransfer,
  claimCar as sdkClaimCar,
  ClockSkewError,
  DeactivatedError,
  decodeTransferStart,
  DidNotFoundError,
  DirectoryRejectedError,
  encodeTransferAcceptance,
  encodeTransferStart,
  HeadMovedError,
  PolicyError,
  sellCar as sdkSellCar,
  startTransfer,
  SummaryGrantNotRevokedError,
  UsageError,
} from '@dimo-network/transactions/accounts';

import { forgetV2Session } from '../accountsV2';
import { isExpected } from '../carChange';
import { openContext } from '../cars';
import {
  claimCar,
  forgetUnknownSale,
  forgetUnknownSales,
  hasUnknownSale,
  readAcceptance,
  readTransferStart,
  rememberUnknownSale,
  receiveCar,
  sellCar,
  startSale,
  transferFailure,
  unknownSaleChoice,
} from '../carTransfer';

const USER = { subOrganizationId: 'sub-jun' };
const CAR = 'did:dimo:weekendcarweekendcarweek';
const OTHER_CAR = 'did:dimo:othercarothercarothercar';
const ACCEPTANCE = {
  car: CAR,
  to: 'did:dimo:buyerbuyerbuyerbuyerbuye',
  era: 2,
  custodyKey: 'did:key:zQ3shVc2UkAfJCdc1TR8E66J85h48P43r93q8jGPkPpjF9Ef9',
  commitment: `sha256:${'A'.repeat(43)}`,
  proof: 'cHJvb2Y',
};

describe('the seller', () => {
  it('starts a sale and gives its transfer code', async () => {
    vi.mocked(startTransfer).mockResolvedValue({ car: CAR, era: 1 });

    const code = await startSale(USER, CAR);

    expect(startTransfer).toHaveBeenCalledWith(CTX, CAR);
    expect(decodeTransferStart(code)).toEqual({ car: CAR, era: 1 });
  });

  it('reads the buyer’s acceptance code, trimmed', () => {
    const code = encodeTransferAcceptance(ACCEPTANCE);
    expect(readAcceptance(CAR, `  ${code}\n`)).toEqual(ACCEPTANCE);
  });

  it('reads one pasted with a line break in it', () => {
    const code = encodeTransferAcceptance(ACCEPTANCE);
    const wrapped = `${code.slice(0, 40)}\n${code.slice(40, 90)} ${code.slice(90)}`;
    expect(readAcceptance(CAR, wrapped)).toEqual(ACCEPTANCE);
  });

  it('refuses an acceptance code that isn’t one', () => {
    let error: unknown;
    try {
      readAcceptance(CAR, 'not a code');
    } catch (e) {
      error = e;
    }
    expect(transferFailure(error)).toEqual({ kind: 'code_invalid' });
  });

  it('refuses an acceptance code for another car', () => {
    const code = encodeTransferAcceptance({ ...ACCEPTANCE, car: OTHER_CAR });
    let error: unknown;
    try {
      readAcceptance(CAR, code);
    } catch (e) {
      error = e;
    }
    expect(transferFailure(error)).toEqual({ kind: 'wrong_car' });
  });

  it.each([false, true])(
    'sells with the seller’s choice (erasable: %s)',
    async (erasable) => {
      const sale = {
        car: CAR,
        era: 2,
        summaryGrant: 'at://p/network.dimo.delegation/1',
        priorEra: erasable ? ('erasable' as const) : ('protected' as const),
      };
      vi.mocked(sdkSellCar).mockResolvedValue(sale);

      await expect(sellCar(USER, CAR, ACCEPTANCE, erasable)).resolves.toEqual(sale);
      // No clockOffsetMs: the context's clock is dauth's already.
      expect(sdkSellCar).toHaveBeenCalledWith(CTX, CAR, ACCEPTANCE, { erasable });
    },
  );

  it.each([
    [
      'a refused transfer',
      new DirectoryRejectedError('invalid transition: stale effectiveAt', 400),
    ],
    [
      'a refused transfer whose grant stayed',
      new SummaryGrantNotRevokedError(
        'at://p/network.dimo.delegation/1',
        new DirectoryRejectedError('invalid transition: stale effectiveAt', 400),
        new Error('org host down'),
      ),
    ],
    // Unknown, but its effectiveAt may have been off too: Try again measures afresh.
    ['a 409', new HeadMovedError()],
    ['a 408', new DirectoryRejectedError('Request Timeout', 408)],
  ])('forgets the v2 session after %s', async (_, error) => {
    vi.mocked(sdkSellCar).mockRejectedValue(error);

    await expect(sellCar(USER, CAR, ACCEPTANCE, false)).rejects.toBe(error);
    expect(forgetV2Session).toHaveBeenCalled();
  });
});

describe('the buyer', () => {
  it('reads the transfer code, trimmed, without a call', () => {
    expect(readTransferStart(` ${encodeTransferStart({ car: CAR, era: 1 })}\n`)).toEqual({
      car: CAR,
      era: 1,
    });
    expect(openContext).not.toHaveBeenCalled();
  });

  it('refuses a transfer code that isn’t one', () => {
    let error: unknown;
    try {
      readTransferStart('nope');
    } catch (e) {
      error = e;
    }
    expect(transferFailure(error)).toEqual({ kind: 'code_invalid' });
  });

  it('accepts the transfer and gives the acceptance code', async () => {
    vi.mocked(acceptTransfer).mockResolvedValue(ACCEPTANCE);

    const received = await receiveCar(USER, { car: CAR, era: 1 });

    expect(acceptTransfer).toHaveBeenCalledWith(CTX, { car: CAR, era: 1 });
    // With the buyer's own DID, for the two to compare with the seller's screen.
    expect(received).toEqual({
      car: CAR,
      to: ACCEPTANCE.to,
      code: encodeTransferAcceptance(ACCEPTANCE),
    });
  });

  it('claims the car', async () => {
    vi.mocked(sdkClaimCar).mockResolvedValue({
      did: CAR,
      finished: true,
      state: 'active',
    });

    await expect(claimCar(USER, CAR)).resolves.toEqual({
      did: CAR,
      finished: true,
      state: 'active',
    });
    expect(sdkClaimCar).toHaveBeenCalledWith(CTX, CAR);
  });
});

describe('transferFailure', () => {
  it.each([
    [new UsageError('transfer_code_invalid', 'bad'), 'code_invalid'],
    [new UsageError('transfer_car_mismatch', 'other car'), 'wrong_car'],
    [new UsageError('transfer_stale', 'old era'), 'stale'],
    [new UsageError('self_transfer', 'own car'), 'self'],
    [new UsageError('buyer_unavailable', 'deleted account'), 'buyer_unavailable'],
    [new UsageError('not_yet', 'not landed'), 'not_yet'],
    [new PolicyError('custody_acceptance_invalid', 'bad proof'), 'acceptance_invalid'],
    [
      new SummaryGrantNotRevokedError('at://g', new HeadMovedError(), new Error('down')),
      'grant_kept',
    ],
    [new UsageError('car_not_controlled', 'sold'), 'not_controlled'],
    [new DeactivatedError(CAR), 'deleted'],
    [new UsageError('car_unknown', 'no opening'), 'unknown_car'],
    [new DidNotFoundError(CAR), 'unknown_car'],
    [new PolicyError('custody_key_missing', 'no key'), 'custody_missing'],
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
    // sellCar rethrows a lagging-read 409 with the grant kept: unknown.
    [new HeadMovedError(), 'failed'],
    [new ClockSkewError(90_000_000), 'clock_skew'],
    [Object.assign(new Error('closed'), { name: 'AbortError' }), 'cancelled'],
    [new Error('offline'), 'failed'],
  ])('reads %s as %s', (error, kind) => {
    expect(transferFailure(error)).toEqual({ kind });
  });
});

describe('isExpected', () => {
  it.each([
    'cancelled',
    'refused',
    'code_invalid',
    'wrong_car',
    'stale',
    'self',
    'acceptance_invalid',
    'buyer_unavailable',
    'not_yet',
    'signed_out',
  ])('keeps %s, the person’s outcome, from Sentry', (kind) => {
    expect(isExpected({ kind })).toBe(true);
  });

  it.each([
    'failed',
    'grant_kept',
    'clock_skew',
    'custody_missing',
    'not_controlled',
    'incomplete',
  ])('reports %s', (kind) => {
    expect(isExpected({ kind })).toBe(false);
  });
});

describe('a sale whose outcome is unknown', () => {
  afterEach(() => forgetUnknownSale(CAR, ACCEPTANCE));

  it('keeps the choice it was sent with, by car and acceptance', () => {
    expect(unknownSaleChoice(CAR, ACCEPTANCE)).toBeUndefined();
    expect(hasUnknownSale(CAR)).toBe(false);

    rememberUnknownSale(CAR, ACCEPTANCE, true);

    // Any of this car's: the screen skips the sweep while one is kept.
    expect(hasUnknownSale(CAR)).toBe(true);
    expect(hasUnknownSale(OTHER_CAR)).toBe(false);

    expect(unknownSaleChoice(CAR, ACCEPTANCE)).toBe(true);
    // The same buyer's opening, whatever its custody key: the same sale.
    expect(
      unknownSaleChoice(CAR, {
        ...ACCEPTANCE,
        custodyKey: 'did:key:zother',
        proof: 'b3RoZXI',
      }),
    ).toBe(true);
    expect(
      unknownSaleChoice(CAR, { ...ACCEPTANCE, commitment: `sha256:${'B'.repeat(43)}` }),
    ).toBeUndefined();
    expect(
      unknownSaleChoice(OTHER_CAR, { ...ACCEPTANCE, car: OTHER_CAR }),
    ).toBeUndefined();
  });

  it('forgets every kept sale of a car when a new one starts', () => {
    rememberUnknownSale(CAR, ACCEPTANCE, true);
    rememberUnknownSale(
      CAR,
      { ...ACCEPTANCE, commitment: `sha256:${'Q'.repeat(43)}` },
      false,
    );
    rememberUnknownSale(OTHER_CAR, { ...ACCEPTANCE, car: OTHER_CAR }, false);

    forgetUnknownSales(CAR);

    expect(hasUnknownSale(CAR)).toBe(false);
    expect(hasUnknownSale(OTHER_CAR)).toBe(true);
    forgetUnknownSales(OTHER_CAR);
  });

  it('forgets it', () => {
    rememberUnknownSale(CAR, ACCEPTANCE, false);
    forgetUnknownSale(CAR, ACCEPTANCE);
    expect(unknownSaleChoice(CAR, ACCEPTANCE)).toBeUndefined();
    expect(hasUnknownSale(CAR)).toBe(false);
  });
});
