/**
 * teslaOracleService.ts
 *
 * tesla-oracle connects a Tesla to DIMO: it trades Tesla's sign-in code for the
 * account's cars, mints the chosen one, and starts its data. Every call takes
 * the person's DIMO token.
 *
 * Errors carry a reason and a status, never a VIN, a code or the server's
 * text: those would end up in Sentry.
 */
import { fetchWithTimeout } from '../utils/withTimeout';

const baseUrl = () =>
  process.env.REACT_APP_TESLA_ORACLE_URL ||
  (process.env.REACT_APP_ENVIRONMENT === 'prod'
    ? 'https://tesla-oracle.dimo.zone'
    : 'https://tesla-oracle.dev.dimo.zone');

const TIMEOUT_MS = 30_000;
// Listing decodes each car, and finalizing waits for the new car to be indexed.
const LONG_TIMEOUT_MS = 90_000;

/** The oracle's own reasons (its README lists them). */
const ORACLE_REASONS = [
  'missing_scopes',
  'invalid_auth_code',
  'tesla_login_required',
  'tesla_login_expired',
  'tesla_unavailable',
  'tesla_region',
  'vin_not_supported',
  'vehicle_not_ready',
  'telemetry_limit',
  'not_owner',
  'vehicle_not_found',
  'vin_not_onboardable',
  'not_minted',
  'owner_not_confirmed',
] as const;

export type TeslaReason =
  | (typeof ORACLE_REASONS)[number]
  /** The DIMO token itself was refused. */
  | 'session_expired'
  /** No answer: offline, or too slow. */
  | 'network'
  | 'unknown';

export class TeslaOracleError extends Error {
  constructor(
    readonly reason: TeslaReason,
    readonly status?: number,
  ) {
    super(`tesla-oracle: ${reason}${status ? ` (${status})` : ''}`);
    this.name = 'TeslaOracleError';
  }
}

export const teslaReason = (error: unknown): TeslaReason | undefined =>
  error instanceof TeslaOracleError ? error.reason : undefined;

const reasonOf = (status: number, body: unknown): TeslaReason => {
  const named = (body as { reason?: unknown } | null)?.reason;
  const known = ORACLE_REASONS.find((reason) => reason === named);
  if (known) return known;
  if (status === 401) return 'session_expired';
  return status >= 502 && status <= 504 ? 'tesla_unavailable' : 'unknown';
};

const call = async <T>(
  jwt: string,
  path: string,
  { body, timeout = TIMEOUT_MS }: { body?: unknown; timeout?: number } = {},
): Promise<T> => {
  let response: Response;
  try {
    response = await fetchWithTimeout(
      `${baseUrl()}${path}`,
      {
        method: body === undefined ? 'GET' : 'POST',
        headers: {
          Authorization: `Bearer ${jwt}`,
          ...(body !== undefined && { 'Content-Type': 'application/json' }),
        },
        ...(body !== undefined && { body: JSON.stringify(body) }),
      },
      timeout,
    );
  } catch {
    throw new TeslaOracleError('network');
  }
  // A gateway's error page isn't JSON.
  const json: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    throw new TeslaOracleError(reasonOf(response.status, json), response.status);
  }
  if (!json) throw new TeslaOracleError('unknown', response.status);
  return json as T;
};

export interface TeslaSettings {
  authUrl: string;
  clientId: string;
  virtualKeyUrl: string;
}

export const getTeslaSettings = (jwt: string) => call<TeslaSettings>(jwt, '/v1/settings');

export interface TeslaCar {
  vin: string;
  definitionId: string;
  make: string;
  model: string;
  year: number;
}

interface CarsResponse {
  vehicles?:
    | {
        vin: string;
        definition: { id: string; make: string; model: string; year: number };
      }[]
    | null;
}

const tradeCode = async (
  path: string,
  code: string,
  redirectUri: string,
  jwt: string,
): Promise<TeslaCar[]> => {
  const { vehicles } = await call<CarsResponse>(jwt, path, {
    body: { authorizationCode: code, redirectUri },
    timeout: LONG_TIMEOUT_MS,
  });
  return (vehicles ?? []).map(({ vin, definition }) => ({
    vin,
    definitionId: definition.id,
    make: definition.make,
    model: definition.model,
    year: definition.year,
  }));
};

/** Trades Tesla's code (good once) for the account's cars, ready to connect. */
export const listTeslaCars = (code: string, redirectUri: string, jwt: string) =>
  tradeCode('/v1/vehicles', code, redirectUri, jwt);

/** The same, giving the new Tesla sign-in to cars already connected. */
export const reauthenticateTesla = (code: string, redirectUri: string, jwt: string) =>
  tradeCode('/v1/reauthenticate', code, redirectUri, jwt);

/**
 * Where a car stands with this person's DIMO account. `elsewhere`: it's known,
 * and not theirs, so another account connected it. They can connect it too.
 */
export type CarStatus =
  | { status: 'connected' | 'disconnected'; tokenId: number }
  | { status: 'new' | 'elsewhere' };

export const getCarStatuses = async (
  vins: string[],
  jwt: string,
): Promise<Record<string, CarStatus>> => {
  type Known = { vin: string; vehicleTokenId: number }[] | null;
  const res = await call<{
    active?: Known;
    disconnected?: Known;
    new?: string[] | null;
  }>(jwt, '/v1/disconnected', { body: { vins } });
  const statuses: Record<string, CarStatus> = {};
  for (const vin of vins) {
    const connected = res.active?.find((car) => car.vin === vin);
    const disconnected = res.disconnected?.find((car) => car.vin === vin);
    if (connected) {
      statuses[vin] = { status: 'connected', tokenId: connected.vehicleTokenId };
    } else if (disconnected) {
      statuses[vin] = { status: 'disconnected', tokenId: disconnected.vehicleTokenId };
    } else {
      statuses[vin] = { status: res.new?.includes(vin) ? 'new' : 'elsewhere' };
    }
  }
  return statuses;
};

const query = (name: string, value: string) =>
  `?${new URLSearchParams({ [name]: value })}`;

/**
 * What a car needs from the person before it can send data. Undefined: nothing,
 * or the oracle can't tell.
 */
export type CarNeed = 'key' | 'toggle' | 'firmware' | 'login' | 'scopes';

const NEEDS: Record<string, CarNeed> = {
  open_tesla_deeplink: 'key',
  prompt_toggle: 'toggle',
  update_firmware: 'firmware',
  login_required: 'login',
  missing_scopes: 'scopes',
};

/** What a car needs, before it's connected (it needs a current Tesla sign-in). */
export const getNeedBeforeConnecting = async (
  vin: string,
  jwt: string,
): Promise<CarNeed | undefined> => {
  const { action } = await call<{ action?: string }>(
    jwt,
    `/v1/virtual-key${query('vin', vin)}`,
  );
  return NEEDS[action ?? ''];
};

/** What a connected car needs. */
export const getCarNeed = async (
  tokenId: number,
  jwt: string,
): Promise<CarNeed | undefined> => {
  const { action } = await call<{ action?: string }>(jwt, `/v1/${tokenId}/status`);
  // Tesla didn't renew the car's sign-in this time; it may the next.
  if (action === 'retry_refresh') throw new TeslaOracleError('tesla_unavailable');
  return NEEDS[action ?? ''];
};

interface Statuses {
  statuses?: { vin: string; status: string; details: string }[] | null;
}

/**
 * Checks the car can be connected, and what's left to do: sign and mint, or
 * only finalize a mint that already succeeded. `vehicleTokenId` reconnects a
 * disconnected car instead of making it again.
 */
export const verifyCar = async (
  vin: string,
  vehicleTokenId: number | undefined,
  jwt: string,
): Promise<'mint' | 'finalize'> => {
  const { statuses } = await call<Statuses>(jwt, '/v1/vehicle/verify', {
    body: { vins: [{ vin, ...(vehicleTokenId && { vehicleTokenId }) }] },
    timeout: LONG_TIMEOUT_MS,
  });
  const [car] = statuses ?? [];
  if (car?.status !== 'Success') throw new TeslaOracleError('vin_not_onboardable');
  return car.details === 'Ready to finalize' ? 'finalize' : 'mint';
};

/** The EIP-712 data to sign, unchecked: see assertMintPayload. */
export const getMintPayload = async (vin: string, jwt: string): Promise<unknown> => {
  const { vinMintingData } = await call<{
    vinMintingData?: { vin: string; typedData?: unknown }[] | null;
  }>(jwt, `/v1/vehicle/mint${query('vins', vin)}`);
  const payload = vinMintingData?.find((car) => car.vin === vin)?.typedData;
  if (!payload) throw new TeslaOracleError('unknown');
  return payload;
};

/** Sends the signed mint. No sharing with it: that is the person's next choice. */
export const submitMint = async (
  vin: string,
  typedData: unknown,
  signature: string,
  jwt: string,
): Promise<void> => {
  const { statuses } = await call<Statuses>(jwt, '/v1/vehicle/mint', {
    body: { vinMintingData: [{ vin, typedData, signature }] },
  });
  if (statuses?.[0]?.details === 'MintSubmitFailure') {
    throw new TeslaOracleError('unknown');
  }
};

export const getMintStatus = async (
  vin: string,
  jwt: string,
): Promise<'success' | 'failure' | 'pending'> => {
  const { statuses } = await call<Statuses>(
    jwt,
    `/v1/vehicle/mint/status${query('vins', vin)}`,
  );
  const status = statuses?.find((car) => car.vin === vin)?.status;
  if (status === 'Success') return 'success';
  return status === 'Failure' ? 'failure' : 'pending';
};

/** Ends the connecting and returns the car's vehicle token ID. */
export const finalizeCar = async (vin: string, jwt: string): Promise<number> => {
  const { vehicles } = await call<{
    vehicles?: { vin: string; vehicleTokenId?: number }[] | null;
  }>(jwt, '/v1/vehicle/finalize', { body: { vins: [vin] }, timeout: LONG_TIMEOUT_MS });
  const tokenId = vehicles?.find((car) => car.vin === vin)?.vehicleTokenId;
  if (!tokenId) throw new TeslaOracleError('unknown');
  return tokenId;
};

/**
 * Starts the car's data. Safe to call again. Always call it for a new car: the
 * status of an older one, which the oracle polls, says it's set up before it is.
 */
export const startCarData = async (tokenId: number, jwt: string): Promise<void> => {
  await call(jwt, `/v1/telemetry/${tokenId}/start`, { body: {} });
};
