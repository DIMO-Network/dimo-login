/** "+12125550123" as people here write it: "(212) 555-0123". */
export const formatUsPhone = (phone: string): string =>
  phone.replace(/^\+1(\d{3})(\d{3})(\d{4})$/, '($1) $2-$3');
