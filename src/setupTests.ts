// jest-dom adds custom matchers for asserting on DOM nodes.
// allows you to do things like:
// expect(element).toHaveTextContent(/react/i)
// learn more: https://github.com/testing-library/jest-dom
import '@testing-library/jest-dom/vitest';
import { webcrypto } from 'crypto';
import http from 'node:http';
import https from 'node:https';
import { syncBuiltinESMExports } from 'node:module';

// Components render real English copy in tests, and a key with no copy fails
// the test instead of rendering the raw key.
import i18n from './i18n';

// Every browser has it; this jsdom doesn't, and flow references need it.
if (!window.crypto?.getRandomValues) {
  Object.defineProperty(window, 'crypto', { value: webcrypto });
}

// Every browser the login supports has Web Locks; this jsdom doesn't. The same
// rules: one holder of a name at a time, first come first served, and a wait can
// be given up (nodeLock.ts).
let lockQueues = new Map<string, { waiting: number; tail: Promise<unknown> }>();
/** Lets go of every lock, as closing the tabs that hold them does. */
export const releaseLocks = (): void => {
  lockQueues = new Map();
};
Object.defineProperty(navigator, 'locks', {
  configurable: true,
  value: {
    request: (
      name: string,
      { signal, ifAvailable }: { signal?: AbortSignal; ifAvailable?: boolean },
      run: (lock: object | null) => Promise<unknown>,
    ) => {
      const queue = lockQueues.get(name) ?? { waiting: 0, tail: Promise.resolve() };
      lockQueues.set(name, queue);
      if (ifAvailable && queue.waiting) return run(null);
      queue.waiting++;
      const before = queue.tail;
      const mine = new Promise((resolve, reject) => {
        let givenUp = false;
        signal?.addEventListener('abort', () => {
          givenUp = true;
          reject(signal.reason);
        });
        void before.then(() =>
          givenUp ? undefined : run({ name }).then(resolve, reject),
        );
      });
      queue.tail = before
        .then(() => mine.catch(() => undefined))
        .then(() => queue.waiting--);
      return mine;
    },
  },
});

void i18n.changeLanguage('en');
i18n.options.saveMissing = true;
i18n.on('missingKey', (_lngs, _ns, key) => {
  throw new Error(`Missing translation: ${key}`);
});

/*
 * No test reaches the network. A request that a test's own stub doesn't
 * answer is refused here, before anything leaves the machine, and the test
 * that sent it fails (afterEach), even when the code under test swallowed the
 * refusal. Covered: fetch; Node's http and https, which cross-fetch
 * (node-fetch) uses, as @turnkey/http does; and XHR. A data: or blob: URL
 * never leaves the page and goes through.
 */
const outbound: string[] = [];

const refuse = (method: string, url: string): Error => {
  const line = `${method.toUpperCase()} ${url}`;
  outbound.push(line);
  return new Error(`Tests can’t reach the network: ${line}. Stub it.`);
};

const isLocal = (url: string) => /^(data|blob):/i.test(url);

/** The refused requests so far, which are then forgotten. */
export const takeOutboundRequests = (): string[] => outbound.splice(0);

/** Throws, once, naming every request refused since the last check. */
export const assertNoOutboundRequests = (): void => {
  const sent = takeOutboundRequests();
  if (sent.length) {
    throw new Error(
      `A test reached the network (stub these):\n${sent.map((line) => `  ${line}`).join('\n')}`,
    );
  }
};

const realFetch = globalThis.fetch;
const guardedFetch: typeof fetch = (input, init) => {
  const request = input instanceof Request ? input : null;
  const url = request ? request.url : String(input);
  if (isLocal(url)) return realFetch(input, init);
  return Promise.reject(refuse(init?.method ?? request?.method ?? 'GET', url));
};
globalThis.fetch = guardedFetch;
if (window.fetch !== guardedFetch) window.fetch = guardedFetch;

type NodeRequestArgs = [unknown, unknown?, unknown?];
const nodeRequestLine = (protocol: string, [first, second]: NodeRequestArgs) => {
  const options = (
    typeof second === 'object' && second
      ? second
      : typeof first === 'object' && !(first instanceof URL)
        ? first
        : {}
  ) as http.RequestOptions;
  if (typeof first === 'string' || first instanceof URL) {
    return { method: options.method ?? 'GET', url: String(first) };
  }
  const host = options.hostname ?? options.host ?? 'localhost';
  const port = options.port ? `:${options.port}` : '';
  return {
    method: options.method ?? 'GET',
    url: `${options.protocol ?? protocol}//${host}${port}${options.path ?? '/'}`,
  };
};
for (const [module, protocol] of [
  [http, 'http:'],
  [https, 'https:'],
] as const) {
  for (const name of ['request', 'get'] as const) {
    Object.assign(module, {
      [name]: (...args: NodeRequestArgs) => {
        const { method, url } = nodeRequestLine(protocol, args);
        throw refuse(method, url);
      },
    });
  }
}
// `import { request } from 'node:https'` sees the guard too.
syncBuiltinESMExports();

if (typeof XMLHttpRequest !== 'undefined') {
  const opened = new WeakMap<XMLHttpRequest, { method: string; url: string }>();
  const { open, send } = XMLHttpRequest.prototype;
  XMLHttpRequest.prototype.open = function (
    this: XMLHttpRequest,
    method: string,
    url: string | URL,
    ...rest: unknown[]
  ) {
    opened.set(this, { method, url: new URL(url, window.location.href).href });
    return (open as (...args: unknown[]) => void).call(this, method, url, ...rest);
  } as typeof open;
  XMLHttpRequest.prototype.send = function (this: XMLHttpRequest, body) {
    const request = opened.get(this);
    if (request && !isLocal(request.url)) throw refuse(request.method, request.url);
    return send.call(this, body);
  };
}

afterEach(() => {
  releaseLocks();
  assertNoOutboundRequests();
});
// A request sent after the file's last test.
afterAll(() => {
  assertNoOutboundRequests();
});
