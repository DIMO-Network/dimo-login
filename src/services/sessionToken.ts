import { jwtDecode } from 'jwt-decode';

/**
 * When a Turnkey session token (the JWT STAMP_LOGIN or OTP_LOGIN_V2 answers,
 * `exp` in seconds) ends, in ms; null when it can't be read. For the wallet
 * chunk: accountStore.walletSessionEnd reads it inline, since importing this
 * there costs the first screen about 40 bytes gzipped of its 176 KiB budget.
 */
export const sessionTokenEnd = (token: string): number | null => {
  try {
    const { exp } = jwtDecode(token);
    return typeof exp === 'number' ? exp * 1000 : null;
  } catch {
    return null;
  }
};
