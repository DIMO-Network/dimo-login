/* eslint-disable import/first -- vi.mock calls must precede the imports they mock */
const getLoginToken = vi.fn();
vi.mock('../walletLoader', () => ({
  signInStepsWithSigner: async () => ({ getLoginToken }),
}));
const reportOnce = vi.fn();
vi.mock('../../utils/reportOnce', () => ({
  reportOnce: (...args: unknown[]) => reportOnce(...args),
}));

import { i18n } from '../../i18n/instance';
import { changeLanguage } from '../../i18n';
import { setSmsConsent, smsConsent } from '../smsConsentService';

const URL = 'https://api.dev.dimo.co/sms-consent';
const fetchMock = vi.fn();
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });
const request = () => {
  const [url, init] = fetchMock.mock.lastCall as [string, RequestInit];
  return { url, method: init.method, headers: init.headers, body: init.body };
};

beforeEach(() => {
  getLoginToken.mockResolvedValue('login-token');
  vi.stubGlobal('fetch', fetchMock);
});
/** Headers arrive; the body never ends. */
const endless = () => new Response(new ReadableStream({ start() {} }));

afterEach(async () => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  await i18n.changeLanguage('en');
});

describe('smsConsent', () => {
  it('reads the choice with the login’s own token', async () => {
    fetchMock.mockResolvedValue(reply({ state: 'off', canAsk: true }));
    await expect(smsConsent()).resolves.toEqual({ state: 'off', canAsk: true });
    expect(request()).toMatchObject({
      url: URL,
      method: 'GET',
      headers: { Authorization: 'Bearer login-token' },
    });
  });

  it('asks the production backend in production', async () => {
    vi.stubEnv('REACT_APP_ENVIRONMENT', 'prod');
    fetchMock.mockResolvedValue(reply({ state: 'on', canAsk: true }));
    await smsConsent();
    expect(request().url).toBe('https://api.dimo.co/sms-consent');
  });

  it.each([
    ['accounts is down behind it', () => fetchMock.mockResolvedValue(reply({}, 503))],
    ['nothing answers', () => fetchMock.mockRejectedValue(new TypeError('network'))],
    [
      'it answers something else',
      () => fetchMock.mockResolvedValue(reply({ state: 'maybe', canAsk: true })),
    ],
    ['there is no token', () => getLoginToken.mockRejectedValue(new Error('no session'))],
  ])('is null, unknown, when %s', async (_, fail) => {
    fail();
    await expect(smsConsent()).resolves.toBeNull();
  });
});

describe('setSmsConsent', () => {
  it('sends the choice, the wording’s version and the language it was read in', async () => {
    fetchMock.mockImplementation(async () => reply({ state: 'on', canAsk: true }));
    await expect(setSmsConsent(true)).resolves.toEqual({ state: 'on', canAsk: true });
    expect(request()).toMatchObject({ url: URL, method: 'PUT' });
    expect(JSON.parse(String(request().body))).toEqual({
      on: true,
      wordingVersion: '2026-09',
      language: 'en',
    });

    await changeLanguage('zh-Hant');
    await setSmsConsent(false);
    expect(JSON.parse(String(request().body))).toMatchObject({
      on: false,
      language: 'zh-Hant',
    });
  });

  it('answers the state, which may not be the one asked for: 200 with no number', async () => {
    fetchMock.mockResolvedValue(reply({ state: 'no_number', canAsk: true }));
    await expect(setSmsConsent(true)).resolves.toMatchObject({ state: 'no_number' });
  });

  it('a 409 is a number that replied STOP', async () => {
    fetchMock.mockResolvedValue(reply({ message: 'This number replied STOP' }, 409));
    await expect(setSmsConsent(true)).resolves.toMatchObject({ state: 'stopped' });
    expect(reportOnce).not.toHaveBeenCalled();
  });

  it.each([403, 503])('a %s rejects, reported with the status only', async (status) => {
    fetchMock.mockResolvedValue(reply({ message: 'x' }, status));
    await expect(setSmsConsent(true)).rejects.toThrow();
    expect(reportOnce).toHaveBeenCalledWith('Text consent not saved', status);
  });
});

describe('an answer whose body never ends', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    fetchMock.mockImplementation(async () => endless());
  });

  it('is an unsaved choice, and its request is ended', async () => {
    const saving = setSmsConsent(true).catch((error: Error) => error);
    await vi.advanceTimersByTimeAsync(15_000);
    await expect(saving).resolves.toBeInstanceOf(Error);
    const [, init] = fetchMock.mock.lastCall as [string, RequestInit];
    expect(init.signal!.aborted).toBe(true);
  });

  it('is nobody knowing, when read', async () => {
    const reading = smsConsent();
    await vi.advanceTimersByTimeAsync(15_000);
    await expect(reading).resolves.toBeNull();
  });
});
