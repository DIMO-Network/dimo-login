import {
  getCarPlan,
  getTeslaPrice,
  startCheckout,
  waitForPlan,
} from '../teslaPlanService';

const getLoginToken = vi.fn();
vi.mock('../walletLoader', () => ({
  signInStepsWithSigner: async () => ({ getLoginToken }),
}));

const BACKEND = 'https://api.dev.dimo.co/login-with-dimo/tesla';
const PLAN = {
  live: false,
  required: true,
  countryKnown: true,
  price: 8.99,
  currency: 'usd',
  trialDays: 14,
};
const fetchMock = vi.fn();
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });
const signal = new AbortController().signal;
const headers = (call = 0) =>
  (fetchMock.mock.calls[call][1] as RequestInit).headers as Record<string, string>;

/** Runs it with the waits skipped. */
const settle = async <T>(promise: Promise<T>) => {
  const settled = promise.catch((error: unknown) => error);
  await vi.runAllTimersAsync();
  return settled;
};

beforeEach(() => {
  vi.useFakeTimers();
  getLoginToken.mockResolvedValue('login-token');
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it('shows the price without asking for a signature', async () => {
  fetchMock.mockResolvedValue(reply({ price: 8.99, currency: 'usd', trialDays: 14 }));
  expect(await getTeslaPrice()).toMatchObject({ price: 8.99 });
  expect(fetchMock.mock.calls[0][0]).toBe(`${BACKEND}/plan`);
  expect(getLoginToken).not.toHaveBeenCalled();
  expect(headers().Authorization).toBeUndefined();
});

it('uses the production backend in production', async () => {
  vi.stubEnv('REACT_APP_ENVIRONMENT', 'prod');
  fetchMock.mockResolvedValue(reply({}));
  await getTeslaPrice();
  expect(fetchMock.mock.calls[0][0]).toBe(
    'https://api.dimo.co/login-with-dimo/tesla/plan',
  );
});

it('asks for the car’s plan with the login’s own token', async () => {
  fetchMock.mockResolvedValue(reply(PLAN));
  expect(await getCarPlan(42, signal)).toEqual(PLAN);
  expect(fetchMock.mock.calls[0][0]).toBe(`${BACKEND}/42/plan`);
  expect(headers().Authorization).toBe('Bearer login-token');
});

it('waits for a car connected moments ago to show up', async () => {
  fetchMock
    .mockResolvedValueOnce(reply({ reason: 'not_connected' }, 409))
    .mockResolvedValueOnce(reply(PLAN));
  expect(await settle(getCarPlan(42, signal))).toEqual(PLAN);

  fetchMock.mockImplementation(async () => reply({ reason: 'not_connected' }, 409));
  expect(await settle(getCarPlan(42, signal))).toMatchObject({ reason: 'not_connected' });
});

it.each([
  [reply({ reason: 'not_owner' }, 403), 'not_owner'],
  // The token was just issued: signing in again wouldn't get a better one.
  [reply({ message: 'Unauthorized' }, 401), 'unknown'],
])('names a refusal', async (response, reason) => {
  fetchMock.mockResolvedValue(response);
  await expect(getCarPlan(42, signal)).rejects.toMatchObject({ reason });
});

it('reads no answer as a network failure', async () => {
  fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
  await expect(getCarPlan(42, signal)).rejects.toMatchObject({ reason: 'network' });
});

describe('checkout', () => {
  const request = {
    email: 'jun@example.com',
    countryCode: 'USA',
    returnUrl: 'https://login.example/v1?state=x',
  };

  it('returns Stripe’s page to go to', async () => {
    fetchMock.mockResolvedValue(
      reply({ live: false, checkoutUrl: 'https://checkout.stripe.com/c/pay/x' }),
    );
    expect(await startCheckout(42, request)).toBe('https://checkout.stripe.com/c/pay/x');
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`${BACKEND}/42/checkout`);
    expect(JSON.parse(init.body as string)).toEqual(request);
  });

  it('has nowhere to go when nothing is to be paid', async () => {
    fetchMock.mockResolvedValue(reply({ live: true, checkoutUrl: null }));
    expect(await startCheckout(42, request)).toBeNull();
  });

  it.each([null, 'javascript:alert(1)', 'http://checkout.example'])(
    'refuses to go to %s',
    async (checkoutUrl) => {
      fetchMock.mockResolvedValue(reply({ live: false, checkoutUrl }));
      await expect(startCheckout(42, request)).rejects.toMatchObject({
        reason: 'unknown',
      });
    },
  );

  it('never repeats the email in an error', async () => {
    fetchMock.mockResolvedValue(reply({ message: 'jun@example.com is taken' }, 400));
    const error = (await startCheckout(42, request).catch((e: unknown) => e)) as Error;
    expect(error.message).toBe('Tesla plan: unknown (400)');
  });
});

describe('after the checkout', () => {
  it('waits for the backend to hear about it, through a lost answer', async () => {
    fetchMock
      .mockResolvedValueOnce(reply(PLAN))
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(reply({ ...PLAN, live: true }));
    expect(await settle(waitForPlan(42, signal))).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('goes on where no plan is needed', async () => {
    fetchMock.mockResolvedValue(reply({ ...PLAN, required: false }));
    expect(await settle(waitForPlan(42, signal))).toBe(true);
  });

  it('gives up after half a minute, without calling it failed', async () => {
    fetchMock.mockImplementation(async () => reply(PLAN));
    const started = Date.now();
    expect(await settle(waitForPlan(42, signal))).toBe(false);
    expect(Date.now() - started).toBe(28_000);
  });
});
