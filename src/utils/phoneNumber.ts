/** "+12125550123" as people here type it: "(212) 555-0123". For a field. */
export const typedUsPhone = (phone: string): string =>
  phone.replace(/^\+1(\d{3})(\d{3})(\d{4})$/, '($1) $2-$3');

/**
 * The same to read on screen, kept on one line: a no-break space and a
 * non-breaking hyphen.
 */
export const formatUsPhone = (phone: string): string =>
  typedUsPhone(phone).replace(' ', '\u00a0').replace('-', '\u2011');
