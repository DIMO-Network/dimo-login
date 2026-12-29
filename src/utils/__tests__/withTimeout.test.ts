import { fetchWithTimeout, withTimeout, TimeoutError } from '../withTimeout';

describe('withTimeout', () => {
  it('resolves when the promise settles in time', async () => {
    await expect(withTimeout(Promise.resolve('ok'), 1000, 'fast')).resolves.toBe('ok');
  });

  it('rejects with a TimeoutError when the promise is too slow', async () => {
    const slow = new Promise((resolve) => setTimeout(() => resolve('late'), 100));
    await expect(withTimeout(slow, 10, 'slow')).rejects.toBeInstanceOf(TimeoutError);
  });
});

describe('fetchWithTimeout', () => {
  afterEach(() => vi.unstubAllGlobals());

  it.each(['before', 'after'])(
    'a signal aborted %s it starts ends the request',
    (when) => {
      const fetchMock = vi.fn((_: unknown, _init: RequestInit) => new Promise(() => {}));
      vi.stubGlobal('fetch', fetchMock);
      const leaving = new AbortController();
      if (when === 'before') leaving.abort();
      void fetchWithTimeout('https://x.example', { signal: leaving.signal });
      leaving.abort();
      expect(fetchMock.mock.calls[0][1].signal!.aborted).toBe(true);
    },
  );
});
