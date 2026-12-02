/**
 * VINs, as a v2 car's details take them (the car details contract): 17
 * characters of ISO 3779, which never uses I, O or Q, and a valid check digit
 * (position 9) where one is mandatory, on North American VINs (the WMI starts
 * with 1–5). A VIN from elsewhere may use position 9 for anything. Ported from
 * DIMO Driver's vin-validation, which also takes 16-character VINs and
 * Japanese chassis numbers: a v2 car's VIN is 17 characters.
 */

const VIN = /^[A-HJ-NPR-Z0-9]{17}$/;
const NORTH_AMERICAN = /^[1-5]/;

// 49 CFR 565.15: each letter's value and each position's weight.
const VALUES: Record<string, number> = {
  A: 1,
  B: 2,
  C: 3,
  D: 4,
  E: 5,
  F: 6,
  G: 7,
  H: 8,
  J: 1,
  K: 2,
  L: 3,
  M: 4,
  N: 5,
  P: 7,
  R: 9,
  S: 2,
  T: 3,
  U: 4,
  V: 5,
  W: 6,
  X: 7,
  Y: 8,
  Z: 9,
};
const WEIGHTS = [8, 7, 6, 5, 4, 3, 2, 10, 0, 9, 8, 7, 6, 5, 4, 3, 2];

/** A VIN as typed, read as one: no surrounding space, upper case, full-width folded. */
export const normalizeVin = (vin: string): string =>
  vin.normalize('NFKC').trim().toUpperCase();

/** The check digit a 17-character VIN should carry in position 9: 0–9, or X for 10. */
export const vinCheckDigit = (vin: string): string => {
  const sum = [...vin].reduce(
    (total, char, i) => total + (VALUES[char] ?? Number(char)) * WEIGHTS[i],
    0,
  );
  const digit = sum % 11;
  return digit === 10 ? 'X' : String(digit);
};

/** Whether `vin` (as typed) is a VIN a v2 car's details take. */
export const validateVin = (vin: string): boolean => {
  const value = normalizeVin(vin);
  if (!VIN.test(value) || /^0+$/.test(value)) return false;
  return !NORTH_AMERICAN.test(value) || value[8] === vinCheckDigit(value);
};
