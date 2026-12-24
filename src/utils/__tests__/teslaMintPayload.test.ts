import { hashTypedData, type TypedDataDefinition } from 'viem';

import {
  DEVICE_MINT,
  DEVICE_MINT_HASH,
  VEHICLE_MINT,
  VEHICLE_MINT_HASH,
} from '../../services/__tests__/fixtures/teslaMintPayloads';
import type { assertMintPayload as Assert } from '../teslaMintPayload';

const OWNER = '0x1234567890AbcdEF1234567890aBcdef12345678';
let assertMintPayload: typeof Assert;

// The registry is chosen by the environment when the module loads.
beforeAll(async () => {
  vi.stubEnv('REACT_APP_ENVIRONMENT', 'prod');
  vi.resetModules();
  ({ assertMintPayload } = await import('../teslaMintPayload'));
});
afterAll(() => {
  vi.unstubAllEnvs();
});

const change = <T extends object>(payload: T, edit: (copy: any) => void): T => {
  const copy = structuredClone(payload);
  edit(copy);
  return copy;
};

it('signs the hash go-ethereum computes for the same payload', () => {
  expect(hashTypedData(VEHICLE_MINT as unknown as TypedDataDefinition)).toBe(
    VEHICLE_MINT_HASH,
  );
  expect(hashTypedData(DEVICE_MINT as unknown as TypedDataDefinition)).toBe(
    DEVICE_MINT_HASH,
  );
});

it('accepts a new car for this owner, whatever the address’s case', () => {
  expect(() => assertMintPayload(VEHICLE_MINT, { owner: OWNER })).not.toThrow();
  expect(() =>
    assertMintPayload(VEHICLE_MINT, { owner: OWNER.toLowerCase() }),
  ).not.toThrow();
});

it('accepts reconnecting the car that was chosen', () => {
  expect(() =>
    assertMintPayload(DEVICE_MINT, { owner: OWNER, vehicleTokenId: 500003 }),
  ).not.toThrow();
});

it.each<[string, unknown, { owner: string; vehicleTokenId?: number }]>([
  ['nothing', null, { owner: OWNER }],
  [
    'another owner',
    VEHICLE_MINT,
    { owner: '0x0000000000000000000000000000000000000001' },
  ],
  ['another car', DEVICE_MINT, { owner: OWNER, vehicleTokenId: 500004 }],
  ['a new car when reconnecting', VEHICLE_MINT, { owner: OWNER, vehicleTokenId: 500003 }],
  ['a car nobody chose', DEVICE_MINT, { owner: OWNER }],
  [
    'another contract',
    change(VEHICLE_MINT, (p) => {
      p.domain.verifyingContract = '0x3c152B5d96769661008Ff404224d6530FCAC766d';
    }),
    { owner: OWNER },
  ],
  [
    'another chain',
    change(VEHICLE_MINT, (p) => {
      p.domain.chainId = '0x1';
    }),
    { owner: OWNER },
  ],
  [
    'a number that isn’t one',
    change(VEHICLE_MINT, (p) => {
      p.domain.chainId = 'abc';
    }),
    { owner: OWNER },
  ],
  [
    'another action',
    change(VEHICLE_MINT, (p) => {
      p.primaryType = 'BurnVehicleSign';
      p.types = { EIP712Domain: p.types.EIP712Domain, BurnVehicleSign: [] };
    }),
    { owner: OWNER },
  ],
  [
    'an extra type',
    change(VEHICLE_MINT, (p) => {
      p.types.Extra = [];
    }),
    { owner: OWNER },
  ],
  [
    'an extra field',
    change(VEHICLE_MINT, (p) => {
      p.types.MintVehicleWithDeviceDefinitionSign.push({
        name: 'spender',
        type: 'address',
      });
    }),
    { owner: OWNER },
  ],
  [
    'a domain missing its contract',
    change(VEHICLE_MINT, (p) => {
      p.types.EIP712Domain.pop();
    }),
    { owner: OWNER },
  ],
])('refuses %s', (_what, payload, expected) => {
  expect(() => assertMintPayload(payload, expected)).toThrow(
    'tesla-oracle asked to sign something else',
  );
});
