import { normalizeVin, validateVin, vinCheckDigit } from '../vin';

describe('validateVin', () => {
  it('takes a 17-character VIN whose check digit is right', () => {
    expect(validateVin('1N6AD0EVXCC459517')).toBe(true);
    expect(validateVin('1M8GDM9AXKP042788')).toBe(true);
    expect(validateVin('JHMCM56557C404453')).toBe(true);
  });

  it('refuses a North American VIN whose check digit is wrong', () => {
    expect(vinCheckDigit('4Y1SL65848Z411439')).toBe('X');
    expect(validateVin('4Y1SL65848Z411439')).toBe(false);
    expect(validateVin('1N6AD0EV1CC459517')).toBe(false);
  });

  it('checks the digit only where it is mandatory: North America (WMI 1–5)', () => {
    // A European VIN has no check digit in position 9.
    expect(validateVin('WVWZZZ1JZXW000001')).toBe(true);
  });

  it('refuses any length but 17', () => {
    expect(validateVin('')).toBe(false);
    expect(validateVin('1N6AD0EVXCC45951')).toBe(false);
    expect(validateVin('1N6AD0EVXCC4595170')).toBe(false);
    // A Japanese chassis number is not a VIN.
    expect(validateVin('ABCDE-123456')).toBe(false);
  });

  it('refuses I, O and Q, which VINs never use', () => {
    expect(validateVin('1N6AD0EVXCC45951I')).toBe(false);
    expect(validateVin('1N6AD0EVXCC45951O')).toBe(false);
    expect(validateVin('1N6AD0EVXCC45951Q')).toBe(false);
    expect(validateVin('WVWZZZ1JZXW00000O')).toBe(false);
  });

  it('refuses all zeros, and anything but letters and digits', () => {
    expect(validateVin('00000000000000000')).toBe(false);
    expect(validateVin('1N6AD0EVXCC45951-')).toBe(false);
  });

  it('reads a VIN typed with spaces, in lower case or full-width', () => {
    expect(normalizeVin(' 1n6ad0evxcc459517 ')).toBe('1N6AD0EVXCC459517');
    expect(normalizeVin('１Ｎ６ＡＤ０ＥＶＸＣＣ４５９５１７')).toBe('1N6AD0EVXCC459517');
    expect(validateVin(' 1n6ad0evxcc459517 ')).toBe(true);
  });
});
