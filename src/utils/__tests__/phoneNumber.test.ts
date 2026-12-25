import { formatUsPhone, typedUsPhone } from '../phoneNumber';

describe('a number on screen', () => {
  it('can’t break across lines', () => {
    // No-break space and non-breaking hyphen.
    expect(formatUsPhone('+12125550123')).toBe('(212)\u00a0555\u20110123');
  });

  it('in a field is plain, as people type it', () => {
    expect(typedUsPhone('+12125550123')).toBe('(212) 555-0123');
  });

  it('anything else is left as it is', () => {
    expect(formatUsPhone('+525512345678')).toBe('+525512345678');
  });
});
