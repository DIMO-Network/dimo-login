/**
 * nodeBook.ts
 *
 * What this browser remembers of the person's cars for /connect-node, one
 * localStorage entry each, so tabs don't write over each other's. The relay
 * knows a car's DID only while it's linked, and nothing else ties an NFT to it.
 * DIDs and hostnames only: no code, no key, nothing that signs. They go when the
 * account is removed from this device (accountStore's forgetAccount), since a
 * token id beside its DID is the person's own business.
 */
import { nodeCarsKey } from '../../utils/connectNodePage';
import type { V2User } from './accountsV2';

/**
 * A car's DID, and, while something is half done or left over, which address. Kept after a stop too: the next connection uses the same DID.
 */
export type Remembered = {
  did: string;
  /** The relay it was last connected through, once it was: whose grant to take back. */
  relay?: string;
  open?: { address: string | null; step: 'connecting' | 'stopping' };
};

/** By token id, and the DIDs that belong to no token any more but may have something left. */
export type Book = { cars: Record<string, Remembered>; aside: Remembered[] };

const DID = /^did:dimo:[a-z2-7]{24}$/;

const keyOf = (user: V2User, rest: string) => nodeCarsKey(user.subOrganizationId) + rest;

const read = (key: string): Remembered | null => {
  try {
    const entry = JSON.parse(localStorage.getItem(key) ?? 'null') as Remembered | null;
    if (!entry || typeof entry.did !== 'string' || !DID.test(entry.did)) return null;
    const { did, relay, open } = entry;
    const sound: Remembered = { did };
    if (typeof relay !== 'string' || !DID.test(relay)) return sound;
    sound.relay = relay;
    if (
      open &&
      (open.address === null || typeof open.address === 'string') &&
      (open.step === 'connecting' || open.step === 'stopping')
    ) {
      sound.open = { address: open.address, step: open.step };
    }
    return sound;
  } catch {
    return null;
  }
};

const write = (key: string, value: string | null): void => {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Kept nowhere. The relay still knows a linked car, and connecting looks for
    // one that was begun among the person's own (nodeCars.ts).
  }
};

export const readBook = (user: V2User): Book => {
  const book: Book = { cars: {}, aside: [] };
  let keys: string[] = [];
  try {
    keys = Object.keys(localStorage);
  } catch {
    return book;
  }
  const start = keyOf(user, '');
  for (const key of keys.filter((k) => k.startsWith(start)).sort()) {
    const rest = key.slice(start.length);
    const entry = read(key);
    if (!entry) continue;
    if (/^\d+$/.test(rest)) book.cars[rest] = entry;
    else if (rest === entry.did) book.aside.push(entry);
  }
  return book;
};

export const rememberCar = (
  user: V2User,
  tokenId: number,
  entry: Remembered | null,
): void => write(keyOf(user, String(tokenId)), entry && JSON.stringify(entry));

/** Keeps a DID that is no longer its token's, so that what it left is still shown. */
export const setAside = (
  user: V2User,
  did: string,
  relay: string,
  address: string | null,
): void =>
  write(
    keyOf(user, did),
    JSON.stringify({ did, relay, open: { address, step: 'stopping' } }),
  );

export const forgetAside = (user: V2User, did: string): void =>
  write(keyOf(user, did), null);

const stopKey = (user: V2User, tokenId: number) => keyOf(user, `stop-${tokenId}`);

/** Tells every tab at once that the person said stop, whoever holds the car's lock. */
export const markStopped = (user: V2User, tokenId: number): void =>
  write(stopKey(user, tokenId), String(Date.now()));

/** Whether the person said stop, in any tab, since `begun`. */
export const stoppedSince = (user: V2User, tokenId: number, begun: number): boolean => {
  try {
    return Number(localStorage.getItem(stopKey(user, tokenId)) ?? 0) >= begun;
  } catch {
    return false;
  }
};
