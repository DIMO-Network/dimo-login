/**
 * carDetails.ts
 *
 * A v2 car's details, its "thing definition" (the car details contract,
 * accounts docs/superpowers/specs/2026-12-01-v2-car-details-contract.md): a
 * CloudEvent of type dimo.document.thing.definition about the car DID, whose
 * latest one is the car's name, make, model, year and VIN. The person writes
 * it to din and reads it back from dq as the car's controller, each time with
 * an access token from dauth's /exchange (no grant: the controller asks for
 * its own car) that is DPoP-bound to the v2 session's key. Off, with nothing
 * sent, until both REACT_APP_DIN_URL and REACT_APP_DQ_URL are set: cars are
 * then shown by their short DID, as before. Loaded with the v2 car screens.
 */
import {
  authedFetch,
  normalizeUrl,
  type Session,
} from '@dimo-network/transactions/accounts';
import { captureException } from '@sentry/react';

import { mapWithConcurrency } from '../../utils/mapWithConcurrency';
import { normalizeVin, validateVin } from '../../utils/vin';
import { fetchWithTimeout } from '../../utils/withTimeout';
import { v2Config, type V2User } from './accountsV2';
import { exchangeIdentity } from './cars';

export const THING_DEFINITION = 'dimo.document.thing.definition';

/** A car's name is 1–100 characters. */
export const NAME_MAX_LENGTH = 100;

/** The document's data. `definitionId` is a device-definitions-api id (ford_f-150_2021). */
export type CarDetails = {
  name: string;
  make?: string;
  model?: string;
  year?: number;
  vin?: string;
  definitionId?: string;
};

const REQUEST_TIMEOUT_MS = 20_000;
// Cars read at once.
const READ_CONCURRENCY = 4;
// A read token is used until it has this long left.
const TOKEN_MARGIN_MS = 20_000;

const dinUrl = () => normalizeUrl(process.env.REACT_APP_DIN_URL?.trim() ?? '');
const dqUrl = () => normalizeUrl(process.env.REACT_APP_DQ_URL?.trim() ?? '');

/** Whether details are written and read: din and dq are both configured. */
export const carDetailsEnabled = (): boolean => !!dinUrl() && !!dqUrl();

type Step = 'exchange' | 'din' | 'dq';

/**
 * A step of writing or reading details that failed. It names the step, the
 * HTTP status and the service's error code, never the details themselves, so
 * it goes to Sentry as it is.
 */
export class CarDetailsError extends Error {
  readonly step: Step;
  readonly status?: number;
  readonly code?: string;
  constructor(
    step: Step,
    { status, code, cause }: { status?: number; code?: string; cause?: unknown } = {},
  ) {
    const why = [status, code].filter((part) => part !== undefined).join(' ');
    super(`Car details: ${step} failed${why ? ` (${why})` : ''}`, { cause });
    this.name = 'CarDetailsError';
    this.step = step;
    this.status = status;
    this.code = code;
  }
}

const fetchCfg = {
  fetchImpl: ((input, init) =>
    fetchWithTimeout(input, init, REQUEST_TIMEOUT_MS)) as typeof fetch,
};

/** POSTs `body` as JSON with the token and a DPoP proof from its key. */
const post = async (
  step: Step,
  token: Session,
  url: string,
  body: unknown,
): Promise<Response> => {
  try {
    return await authedFetch(
      fetchCfg,
      token,
      'dauth',
    )(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch (cause) {
    throw new CarDetailsError(step, { cause });
  }
};

/** A service's error code (`{"error": "not_covered"}`), only when it is a code. */
const errorCode = async (response: Response): Promise<string | undefined> => {
  try {
    const { error } = (await response.json()) as { error?: unknown };
    return typeof error === 'string' && /^[\w.:-]{1,64}$/.test(error) ? error : undefined;
  } catch {
    return undefined;
  }
};

/**
 * An access token for `ability` on `car`, addressed to `audience`, from
 * dauth's /exchange with the person's exchange identity (cars.ts). It's
 * bound to the identity's DPoP key, so it's sent as a Session with that key.
 * An identity dauth refuses (401) is signed in again once.
 */
const exchange = async (
  user: V2User,
  car: string,
  ability: 'documents:write' | 'documents:read',
  audience: 'din' | 'dq',
  signedIn?: Session,
): Promise<Session> => {
  const url = `${normalizeUrl(v2Config().dauthUrl)}/exchange`;
  const body = { vehicle: car, abilities: [ability], audience: [audience] };
  let identity = signedIn ?? (await exchangeIdentity(user));
  let response = await post('exchange', identity, url, body);
  if (response.status === 401) {
    identity = await exchangeIdentity(user, { fresh: true });
    response = await post('exchange', identity, url, body);
  }
  if (!response.ok) {
    throw new CarDetailsError('exchange', {
      status: response.status,
      code: await errorCode(response),
    });
  }
  const answer = (await response.json().catch(() => null)) as {
    token?: unknown;
    expires_in?: unknown;
    expires_at?: unknown;
  } | null;
  if (typeof answer?.token !== 'string' || !answer.token) {
    throw new CarDetailsError('exchange', { status: response.status, code: 'no_token' });
  }
  // By the device clock, as the SDK keeps sessions: expires_in when given.
  const expiresIn = Number(answer.expires_in);
  const expiresAt =
    expiresIn > 0
      ? new Date(Date.now() + expiresIn * 1000)
      : new Date(String(answer.expires_at));
  return {
    did: identity.did,
    token: answer.token,
    expiresAt,
    dpopKey: identity.dpopKey,
    scopes: [ability],
    ...(identity.clockOffsetMs !== undefined && {
      clockOffsetMs: identity.clockOffsetMs,
    }),
  };
};

/**
 * The document's data: only the members din takes (name, make, model, year,
 * vin, definitionId; din #25 refuses any other), the name trimmed and empty
 * or null ones left out. The name is counted in characters, as din counts
 * runes. Throws RangeError for a bad name or VIN; a year din wouldn't take
 * is left out.
 */
const documentData = (details: CarDetails): CarDetails => {
  const name = details.name.trim();
  const length = [...name].length;
  if (length < 1 || length > NAME_MAX_LENGTH) {
    throw new RangeError(`A car's name is 1–${NAME_MAX_LENGTH} characters`);
  }
  const data: CarDetails = { name };
  const make = details.make?.trim();
  if (make) data.make = make;
  const model = details.model?.trim();
  if (model) data.model = model;
  // The year comes from the picked definition: one din wouldn't take (not a
  // whole 1900–2100) is left out rather than failing every save of the car.
  const { year } = details;
  if (
    typeof year === 'number' &&
    Number.isInteger(year) &&
    year >= 1900 &&
    year <= 2100
  ) {
    data.year = year;
  }
  if (details.vin?.trim()) {
    if (!validateVin(details.vin)) throw new RangeError("A car's VIN must be valid");
    data.vin = normalizeVin(details.vin);
  }
  const definitionId = details.definitionId?.trim();
  if (definitionId) data.definitionId = definitionId;
  return data;
};

/**
 * Writes the car's details through din, as its controller: a documents:write
 * token for din from dauth's /exchange, then the thing definition to
 * `POST {din}/v2/documents`. True once din has it; false, with nothing sent,
 * when details aren't configured. Throws RangeError for details the contract
 * refuses (before anything is sent), CarDetailsError when a step fails, and
 * what exchangeIdentity throws. The car stays as it is either way.
 */
export const saveCarDetails = async (
  user: V2User,
  car: string,
  details: CarDetails,
): Promise<boolean> => {
  if (!carDetailsEnabled()) return false;
  const data = documentData(details);
  const token = await exchange(user, car, 'documents:write', 'din');
  const event = {
    specversion: '1.0',
    id: crypto.randomUUID(),
    subject: car,
    type: THING_DEFINITION,
    // dauth's clock, as the token's DPoP proofs use.
    time: new Date(Date.now() + (token.clockOffsetMs ?? 0)).toISOString(),
    datacontenttype: 'application/json',
    data,
  };
  const response = await post('din', token, `${dinUrl()}/v2/documents`, event);
  if (!response.ok) {
    throw new CarDetailsError('din', {
      status: response.status,
      code: await errorCode(response),
    });
  }
  return true;
};

/**
 * dq's read of the latest document of `type` (dq #76): its latestCloudEvent
 * query, with the type in the filter. For the thing definition it is, exactly:
 * `query LatestThingDefinition($subject: String!) { latestCloudEvent(subject:
 * $subject, filter: {type: "dimo.document.thing.definition"}) { header { id
 * type subject source producer time } data } }`.
 */
const latestDocumentQuery = (type: string) =>
  `query LatestThingDefinition($subject: String!) { latestCloudEvent(subject: $subject, filter: {type: ${JSON.stringify(type)}}) { header { id type subject source producer time } data } }`;

/** A GraphQL error's code (`extensions.code`, such as UNAUTHORIZED), only when it is a code. */
const graphqlCode = (errors: { extensions?: { code?: unknown } }[]): string => {
  const code = errors[0]?.extensions?.code;
  return typeof code === 'string' && /^[\w.:-]{1,64}$/.test(code)
    ? code
    : 'graphql_error';
};

/**
 * The `data` of the latest document of `type` about `car` from dq, or null
 * when there is none. `token` is a documents:read access token for dq on
 * that car, sent with a fresh DPoP proof from its key (htu `{dq}/query`).
 * This is the one place that knows dq's read request: POST `{dq}/query`,
 * GraphQL latestCloudEvent (dq #76). dq answers `latestCloudEvent: null`
 * for none, and a refusal as null with errors[0].extensions.code
 * UNAUTHORIZED (HTTP 200); a bad token or proof is 401. Throws
 * CarDetailsError for a refusal or any error, with dq's code but never its
 * message, which could quote the document.
 */
export const fetchLatestDocument = async (
  token: Session,
  car: string,
  type: string,
): Promise<unknown> => {
  const response = await post('dq', token, `${dqUrl()}/query`, {
    query: latestDocumentQuery(type),
    variables: { subject: car },
  });
  if (!response.ok) throw new CarDetailsError('dq', { status: response.status });
  const body = (await response.json().catch(() => null)) as {
    data?: { latestCloudEvent?: { data?: unknown } | null } | null;
    errors?: { extensions?: { code?: unknown } }[];
  } | null;
  if (!body) {
    throw new CarDetailsError('dq', { status: response.status, code: 'no_body' });
  }
  if (body.errors?.length) {
    throw new CarDetailsError('dq', {
      status: response.status,
      code: graphqlCode(body.errors),
    });
  }
  return body.data?.latestCloudEvent?.data ?? null;
};

/** The details in a document's data, or null without a name. Other fields of the wrong type are left out. */
const parseDetails = (data: unknown): CarDetails | null => {
  if (!data || typeof data !== 'object') return null;
  const fields = data as Record<string, unknown>;
  const name = typeof fields.name === 'string' ? fields.name.trim() : '';
  if (!name) return null;
  const details: CarDetails = { name };
  for (const key of ['make', 'model', 'vin', 'definitionId'] as const) {
    const value = fields[key];
    if (typeof value === 'string' && value.trim()) details[key] = value.trim();
  }
  if (typeof fields.year === 'number' && Number.isInteger(fields.year)) {
    details.year = fields.year;
  }
  return details;
};

// Each exchange identity's read tokens, by car: used until they end soon.
const readTokens = new WeakMap<Session, Map<string, Promise<Session>>>();

const readToken = async (
  user: V2User,
  identity: Session,
  car: string,
): Promise<Session> => {
  let tokens = readTokens.get(identity);
  if (!tokens) {
    tokens = new Map();
    readTokens.set(identity, tokens);
  }
  const cached = tokens.get(car);
  if (cached) {
    const token = await cached.catch(() => undefined);
    if (token && token.expiresAt.getTime() - TOKEN_MARGIN_MS > Date.now()) return token;
  }
  const minting = exchange(user, car, 'documents:read', 'dq', identity);
  tokens.set(car, minting);
  const kept = tokens;
  minting.catch(() => {
    if (kept.get(car) === minting) kept.delete(car);
  });
  return minting;
};

/**
 * The details of each car that has them, read from dq as its controller (a
 * documents:read token for dq from dauth's /exchange, per car). A car with
 * none, or whose details can't be read, is left out and shown by its short
 * DID; a read that failed goes to Sentry as a CarDetailsError (step and
 * status, never the details). Nothing is read when details aren't
 * configured. Never rejects.
 */
export const loadCarDetails = async (
  user: V2User,
  cars: string[],
): Promise<Record<string, CarDetails>> => {
  if (!carDetailsEnabled() || !cars.length) return {};
  let identity: Session;
  try {
    identity = await exchangeIdentity(user);
  } catch (error) {
    captureException(error);
    return {};
  }
  const found: Record<string, CarDetails> = {};
  await mapWithConcurrency(cars, READ_CONCURRENCY, async (car) => {
    try {
      const token = await readToken(user, identity, car);
      const details = parseDetails(
        await fetchLatestDocument(token, car, THING_DEFINITION),
      );
      if (details) found[car] = details;
    } catch (error) {
      captureException(error);
    }
  });
  return found;
};
