import type { PhoneCodeStatus } from '@dimo-network/transactions/accounts';

import { json } from './codeFixtures';

const fetchMock = vi.fn();
beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  localStorage.clear();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  window.history.replaceState(null, '', '/');
});

/** The module as a page load at `address` finds it. */
const load = (address = '/') => {
  window.history.replaceState(null, '', address);
  vi.resetModules();
  return import('../phoneStatus');
};

const status = (
  signIn: PhoneCodeStatus['signIn'],
  country: string | null,
): PhoneCodeStatus => ({ signIn, offers: false, country });

describe('phoneStatus', () => {
  it('asks accounts v2 once per page load, with no session', async () => {
    fetchMock.mockResolvedValue(json(200, status('on', 'US')));
    const { phoneStatus } = await load();

    await expect(phoneStatus()).resolves.toEqual(status('on', 'US'));
    await expect(phoneStatus()).resolves.toEqual(status('on', 'US'));

    expect(fetchMock.mock.calls).toEqual([
      ['https://accounts.dev.dimo.org/api/v2/phone-codes'],
    ]);
  });

  it.each([
    ['an accounts without the route', async () => json(404, { error: {} })],
    ['an outage', async () => json(503, { error: {} })],
    ['an answer that isn’t JSON', async () => new Response('<html>', { status: 200 })],
    [
      'no answer',
      async () => {
        throw new TypeError('Failed to fetch');
      },
    ],
  ])('reads %s as off', async (_, answer) => {
    fetchMock.mockImplementation(answer);
    const { phoneStatus, phoneOffered } = await load();
    const read = await phoneStatus();
    expect(read.signIn).toBe('off');
    expect(phoneOffered(read)).toBe(false);

    // Not kept: whoever asks next asks accounts again, and nobody does by itself.
    expect(fetchMock).toHaveBeenCalledTimes(1);
    fetchMock.mockImplementation(async () => json(200, status('on', 'US')));
    await expect(phoneStatus()).resolves.toEqual(status('on', 'US'));
    await phoneStatus();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

it('asks once for all who wait on the same answer, a failed one too', async () => {
  fetchMock.mockImplementation(async () => json(503, {}));
  const { phoneStatus } = await load();
  await Promise.all([phoneStatus(), phoneStatus()]);
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

describe('phoneOffered', () => {
  it.each([
    ['on', 'US', true],
    ['on', 'CA', true],
    ['on', 'MX', false],
    ['on', null, false],
    ['staff', 'US', false],
    ['off', 'US', false],
  ] as const)('signIn %s in %s shows the link: %s', async (signIn, country, shown) => {
    const { phoneOffered } = await load();
    expect(phoneOffered(status(signIn, country))).toBe(shown);
  });

  it('shows staff the link once this browser opened the login with ?phonePreview=1', async () => {
    await load('/?phonePreview=1');
    // Any later page, without it.
    const { phoneOffered } = await load('/?clientId=0xc');
    expect(phoneOffered(status('staff', 'US'))).toBe(true);
    expect(phoneOffered(status('staff', 'MX'))).toBe(false);
    expect(phoneOffered(status('off', 'US'))).toBe(false);
  });

  it.each(['/?phonePreview=0', '/?phonePreview'])(
    '%s previews nothing',
    async (address) => {
      const { phoneOffered } = await load(address);
      expect(phoneOffered(status('staff', 'US'))).toBe(false);
    },
  );

  it('works where storage is blocked, without the preview', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const { phoneOffered } = await load('/?phonePreview=1');
    expect(phoneOffered(status('staff', 'US'))).toBe(false);
    expect(phoneOffered(status('on', 'US'))).toBe(true);
  });
});
