/**
 * reportScrub.ts
 *
 * What Sentry must never get. It records every request's address, each click and
 * the console by itself, and sends the last hundred with an error. A car's DID
 * beside a person's, or beside the car's token id, is a link the login promises
 * to keep private, and the relay's, the org host's and the directory's paths are
 * made of them. So those services go by their origin alone, and DIDs and token
 * ids are taken out wherever they stand, and so is the code of a connect link.
 */

const HIDDEN = '[hidden]';

// Any DID, also percent-encoded; with a fragment or path it goes whole.
const DID = /\bdid(?::|%3A)[a-z0-9]+(?::|%3A)(?:[\w.:-]|%[0-9A-F]{2})+/gi;
// The key of a relay's grant is two DIDs without their prefix (relayGrantKey).
const GRANT_KEY = /\brelay-[a-z2-7]{24}-[a-z2-7]{24}\b/g;
// A car's page or route: by "vehicles", or a bare number in any service's path.
const ADDRESS = /https?:\/\/[^\s"'<>)\\]+/g;
const NUMBER_IN_PATH = /\/\d+(?=[/?#,]|$)/g;
const VEHICLE_PATH = /(\/vehicles?\/)\d+/g;
// As the JSON of a request or an answer has it, quoted once more or not.
const TOKEN_ID = /((?:\\?["'])?\btoken_?id(?:\\?["'])?\s*[:=]\s*(?:\\?["'])?)\d+/gi;
// The code of a node's connect link, `/connect-node#code=…`, in any address that
// is noted or quoted: once it's in the page's own, Sentry notes that navigation
// before the page can take it out. Also percent-encoded.
const ADDRESS_CODE = /((?:[?#&;]|%(?:25)*(?:3F|23|26))code(?:=|%(?:25)*3D))[\w.~%-]+/gi;
const TOKEN_KEY = /token_?ids?$/i;
const ORIGIN = /^https?:\/\/[^/?#]+/;

/** The origins of the services whose paths name people and cars. */
const privateOrigins = (): string[] =>
  [
    process.env.REACT_APP_NODE_RELAY_URL,
    process.env.REACT_APP_ORG_HOST_URL,
    process.env.REACT_APP_DID_DIRECTORY_URL,
  ].flatMap((url) => ORIGIN.exec(url?.trim() ?? '')?.[0] ?? []);

const scrubText = (text: string, origins: string[]): string => {
  let clean = text;
  for (const origin of origins) {
    // Everything up to where an address ends. Twice over gives the same.
    clean = clean
      .split(origin)
      .map((part, i) => (i ? part.replace(/^[/?#][^\s"'<>)\\]*/, `/${HIDDEN}`) : part))
      .join(origin);
  }
  return clean
    .replace(DID, HIDDEN)
    .replace(GRANT_KEY, HIDDEN)
    .replace(ADDRESS, (address) => address.replace(NUMBER_IN_PATH, `/${HIDDEN}`))
    .replace(VEHICLE_PATH, `$1${HIDDEN}`)
    .replace(TOKEN_ID, `$1${HIDDEN}`)
    .replace(ADDRESS_CODE, `$1${HIDDEN}`);
};

// Deeper than anything Sentry sends (it cuts at 3 levels itself).
const MAX_DEPTH = 12;

const scrubField = (
  key: string,
  item: unknown,
  origins: string[],
  depth: number,
): unknown => {
  // An app is told apart by its DID (reportRefusal's tag); it's no person's or car's.
  if (key === 'clientId') return item;
  if (TOKEN_KEY.test(key) && item !== null && item !== undefined) return HIDDEN;
  return scrub(item, origins, depth + 1);
};

const scrub = (value: unknown, origins: string[], depth: number): unknown => {
  if (typeof value === 'string') return scrubText(value, origins);
  if (!value || typeof value !== 'object') return value;
  if (depth > MAX_DEPTH) return HIDDEN;
  if (Array.isArray(value)) return value.map((item) => scrub(item, origins, depth + 1));
  // Errors, elements and the like: Sentry makes text of them before it sends.
  const proto: unknown = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [
      scrubText(key, origins),
      scrubField(key, item, origins, depth),
    ]),
  );
};

/** A copy without what Sentry must never get, for events, breadcrumbs and all in them. */
export const scrubReport = <T>(report: T): T => scrub(report, privateOrigins(), 0) as T;
