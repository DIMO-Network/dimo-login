/**
 * teslaPlanService.ts
 *
 * The DIMO plan a Tesla's data needs, from dimo-app-backend: the plan and trial
 * the DIMO app offers, paid on Stripe's page. The backend takes only the
 * login's own token here (getLoginToken), never the app's.
 */
import { wait } from '../utils/wait';
import { fetchWithTimeout } from '../utils/withTimeout';
import { signInStepsWithSigner } from './walletLoader';

const baseUrl = () =>
  process.env.REACT_APP_APP_BACKEND_URL ||
  (process.env.REACT_APP_ENVIRONMENT === 'prod'
    ? 'https://api.dimo.co'
    : 'https://api.dev.dimo.co');

const REASONS = ['not_owner', 'not_connected'] as const;

/**
 * A refused token is `unknown`: it was just issued, so signing in again
 * wouldn't get a better one.
 */
export type PlanReason = (typeof REASONS)[number] | 'network' | 'unknown';

/** Carries a reason and a status only: a message could quote the email. */
export class TeslaPlanError extends Error {
  constructor(
    readonly reason: PlanReason,
    readonly status?: number,
  ) {
    super(`Tesla plan: ${reason}${status ? ` (${status})` : ''}`);
    this.name = 'TeslaPlanError';
  }
}

const call = async <T>(path: string, body?: unknown, open = false): Promise<T> => {
  const token = open ? null : await (await signInStepsWithSigner()).getLoginToken();
  let response: Response;
  try {
    response = await fetchWithTimeout(`${baseUrl()}/login-with-dimo/tesla${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: {
        ...(token && { Authorization: `Bearer ${token}` }),
        ...(body !== undefined && { 'Content-Type': 'application/json' }),
      },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });
  } catch {
    throw new TeslaPlanError('network');
  }
  const json: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const named = (json as { reason?: unknown } | null)?.reason;
    throw new TeslaPlanError(
      REASONS.find((reason) => reason === named) ?? 'unknown',
      response.status,
    );
  }
  if (!json) throw new TeslaPlanError('unknown', response.status);
  return json as T;
};

/** `price` a month, after `trialDays` free. */
export interface TeslaPrice {
  price: number;
  currency: string;
  trialDays: number;
}

export interface CarPlan extends TeslaPrice {
  /** The car has a plan already. */
  live: boolean;
  /** False where DIMO has no plans (Chile, Japan). */
  required: boolean;
  countryKnown: boolean;
}

/** The usual price, to show before anything is signed. */
export const getTeslaPrice = () => call<TeslaPrice>('/plan', undefined, true);

/** The car's plan. A car connected moments ago can take a little to show up. */
export const getCarPlan = async (
  tokenId: number,
  signal: AbortSignal,
): Promise<CarPlan> => {
  for (let attempt = 1; ; attempt++) {
    try {
      return await call<CarPlan>(`/${tokenId}/plan`);
    } catch (error) {
      const early = error instanceof TeslaPlanError && error.reason === 'not_connected';
      if (!early || attempt === 5) throw error;
      await wait(3_000, signal);
    }
  }
};

/** Stripe's page to send the person to, or null when no payment is needed. */
export const startCheckout = async (
  tokenId: number,
  request: { email: string; countryCode?: string; returnUrl: string },
): Promise<string | null> => {
  const { live, checkoutUrl } = await call<{ live: boolean; checkoutUrl: string | null }>(
    `/${tokenId}/checkout`,
    request,
  );
  if (live) return null;
  if (!checkoutUrl?.startsWith('https://')) throw new TeslaPlanError('unknown');
  return checkoutUrl;
};

/**
 * After the checkout: whether the plan is live. Coming back proves nothing by
 * itself, so this waits up to half a minute for Stripe to tell the backend.
 */
export const waitForPlan = async (
  tokenId: number,
  signal: AbortSignal,
): Promise<boolean> => {
  for (let poll = 0; poll < 15; poll++) {
    if (poll) await wait(2_000, signal);
    try {
      const { live, required } = await getCarPlan(tokenId, signal);
      if (live || !required) return true;
    } catch (error) {
      if (!(error instanceof TeslaPlanError && error.reason === 'network')) throw error;
    }
  }
  return false;
};
