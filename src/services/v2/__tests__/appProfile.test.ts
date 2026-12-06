/**
 * The check an app DID's request passes before any screen: its published
 * profile, read with the real SDK (appProfile, DirectoryClient) from a fake
 * directory.
 */
import { DirectoryUnavailableError } from '@dimo-network/transactions/accounts';

import { checkAppDid } from '../appProfile';

const DIRECTORY = 'https://did.example';
const APP = 'did:dimo:appappappappappappappapp';
const REDIRECT = 'https://fleet.example/cb';
const LOCAL = 'http://localhost:8787/cb';
const JKT = 'NzbLsXh8uDCcd-6MNwXF4W_7noWXFZAfHkxZsRGC9Xs';

const service = (id: string, type: string, serviceEndpoint: string) => ({
  id: `#${id}`,
  type,
  serviceEndpoint,
});
const documentWith = (services: ReturnType<typeof service>[]) => ({
  '@context': ['https://www.w3.org/ns/did/v1'],
  'id': APP,
  'alsoKnownAs': [],
  'verificationMethod': [],
  'service': services,
});
const PUBLISHED = documentWith([
  service('dimo_app', 'DimoApp', 'Fleet Example'),
  service('dimo_redirect_1', 'DimoRedirectUri', REDIRECT),
  service('dimo_redirect_2', 'DimoRedirectUri', LOCAL),
]);

let answer: () => Response;
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });

const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
  void input;
  return answer();
});

beforeEach(() => {
  process.env.REACT_APP_DID_DIRECTORY_URL = `${DIRECTORY}/`;
  answer = () => json(200, PUBLISHED);
  fetchMock.mockClear();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.REACT_APP_DID_DIRECTORY_URL;
});

const check = (redirectUri: string, more: { jkt?: string; jktRequired?: boolean } = {}) =>
  checkAppDid({ app: APP, redirectUri, jkt: JKT, jktRequired: true, ...more });

describe('the redirect URI', () => {
  it.each([REDIRECT, LOCAL])(
    'passes when it is exactly one the app published (%s), with its name',
    async (uri) => {
      expect(await check(uri)).toEqual({ ok: true, name: 'Fleet Example' });
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(String(fetchMock.mock.calls[0][0])).toBe(`${DIRECTORY}/${APP}`);
    },
  );

  // A raw string compare: nothing is normalized.
  it.each([
    'https://fleet.example/cb/',
    'https://fleet.example/cb?x=1',
    'https://FLEET.example/cb',
    'https://fleet.example:443/cb',
    'https://fleet.example/CB',
    'https://fleet.example/cb#frag',
    'https://evil.example/cb',
    'http://fleet.example/cb',
    'http://127.0.0.1:8787/cb',
    // eslint-disable-next-line no-script-url -- the scheme under test
    'javascript:alert(document.domain)',
    'data:text/html,<script>alert(1)</script>',
    '',
  ])('is refused when the app did not publish it (%j)', async (uri) => {
    expect(await check(uri)).toEqual({ ok: false, reason: 'redirect_unlisted' });
  });
});

describe('the profile', () => {
  it('is refused when the document has none', async () => {
    answer = () => json(200, documentWith([]));
    expect(await check(REDIRECT)).toEqual({ ok: false, reason: 'no_profile' });
  });

  it('is refused when the directory has no such DID', async () => {
    answer = () => json(404, { error: 'not found' });
    expect(await check(REDIRECT)).toEqual({ ok: false, reason: 'no_profile' });
  });

  it('is refused when the DID is deactivated', async () => {
    answer = () => json(410, { error: 'gone' });
    expect(await check(REDIRECT)).toEqual({ ok: false, reason: 'no_profile' });
  });

  it('is refused, with no request, for a DID that is not a did:dimo one', async () => {
    expect(
      await checkAppDid({
        app: 'did:web:fleet.example',
        redirectUri: REDIRECT,
        jkt: JKT,
      }),
    ).toEqual({ ok: false, reason: 'no_profile' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    [
      'a bidi override in the name',
      [
        service('dimo_app', 'DimoApp', 'Fleet\u202eExample'),
        service('dimo_redirect_1', 'DimoRedirectUri', REDIRECT),
      ],
    ],
    [
      'a name of punctuation only',
      [
        service('dimo_app', 'DimoApp', '...'),
        service('dimo_redirect_1', 'DimoRedirectUri', REDIRECT),
      ],
    ],
    [
      'a name that starts with a combining mark',
      [
        service('dimo_app', 'DimoApp', '\u0301Fleet'),
        service('dimo_redirect_1', 'DimoRedirectUri', REDIRECT),
      ],
    ],
    [
      'http on a host that is not loopback',
      [
        service('dimo_app', 'DimoApp', 'Fleet Example'),
        service('dimo_redirect_1', 'DimoRedirectUri', 'http://fleet.example/cb'),
      ],
    ],
    [
      'a redirect URI with a fragment',
      [
        service('dimo_app', 'DimoApp', 'Fleet Example'),
        service('dimo_redirect_1', 'DimoRedirectUri', `${REDIRECT}#x`),
      ],
    ],
    [
      'a redirect URI listed twice',
      [
        service('dimo_app', 'DimoApp', 'Fleet Example'),
        service('dimo_redirect_1', 'DimoRedirectUri', REDIRECT),
        service('dimo_redirect_2', 'DimoRedirectUri', REDIRECT),
      ],
    ],
  ])('is refused when it is invalid: %s', async (_, services) => {
    answer = () => json(200, documentWith(services));
    expect(await check(REDIRECT)).toEqual({ ok: false, reason: 'invalid_profile' });
  });

  it('is refused on a car (a controlled DID)', async () => {
    answer = () =>
      json(200, {
        ...PUBLISHED,
        dimoControl: { era: 1, eraStart: null, controlCommitment: 'x' },
      });
    expect(await check(REDIRECT)).toEqual({ ok: false, reason: 'invalid_profile' });
  });
});

describe('a directory that does not answer', () => {
  it('throws, so the request can be tried again (5xx)', async () => {
    answer = () => json(503, { error: 'unavailable' });
    await expect(check(REDIRECT)).rejects.toBeInstanceOf(DirectoryUnavailableError);
  });

  it('throws when the request itself fails', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await expect(check(REDIRECT)).rejects.toMatchObject({ name: 'NetworkError' });
  });

  it('throws for an answer that is not this DID’s document', async () => {
    answer = () => json(200, { ...PUBLISHED, id: 'did:dimo:otherotherotherotherothe' });
    await expect(check(REDIRECT)).rejects.toMatchObject({
      name: 'DirectoryIntegrityError',
    });
  });

  it('gives up after its timeout', async () => {
    vi.useFakeTimers();
    fetchMock.mockImplementationOnce(
      (_input: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((_, reject) =>
          init?.signal?.addEventListener('abort', () =>
            reject(new DOMException('aborted', 'AbortError')),
          ),
        ),
    );
    const checking = check(REDIRECT);
    const settled = expect(checking).rejects.toMatchObject({ name: 'NetworkError' });
    await vi.advanceTimersByTimeAsync(10_000);
    await settled;
    vi.useRealTimers();
  });
});

describe('the app’s key (jkt)', () => {
  it('is needed for a plain login, before the directory is asked', async () => {
    expect(await check(REDIRECT, { jkt: undefined })).toEqual({
      ok: false,
      reason: 'jkt_invalid',
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('is optional for a share', async () => {
    expect(await check(REDIRECT, { jkt: undefined, jktRequired: false })).toEqual({
      ok: true,
      name: 'Fleet Example',
    });
  });

  it.each([
    '',
    JKT.slice(1),
    `${JKT}A`,
    `${JKT.slice(1)}=`,
    `${JKT.slice(1)}+`,
    `${JKT.slice(1)}/`,
  ])(
    'is refused when it is not 43 base64url characters (%j), share or not',
    async (jkt) => {
      expect(await check(REDIRECT, { jkt })).toEqual({
        ok: false,
        reason: 'jkt_invalid',
      });
      expect(await check(REDIRECT, { jkt, jktRequired: false })).toEqual({
        ok: false,
        reason: 'jkt_invalid',
      });
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );
});

it('refuses, asking nothing, when the build names no directory', async () => {
  delete process.env.REACT_APP_DID_DIRECTORY_URL;
  expect(await check(REDIRECT)).toEqual({ ok: false });
  expect(fetchMock).not.toHaveBeenCalled();
});
