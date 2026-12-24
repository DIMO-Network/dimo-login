/* eslint-disable import/first -- vi.mock calls must precede the imports they mock */
import { readFileSync } from 'fs';
import { join } from 'path';

vi.mock('../chunkReload', () => ({ reloadPage: vi.fn() }));

import { reloadPage } from '../chunkReload';
import {
  connectLink,
  dropConnectLink,
  onConnectNodePage,
  pushConnectEntry,
  takeConnectLink,
  watchConnectEntry,
  watchConnectLink,
} from '../connectNodePage';

const CODE = 'Zk3-xP_0aB9dEfGhIjKlMn';
const open = (url: string, state: unknown = null) => {
  window.history.replaceState(state, '', url);
  takeConnectLink();
};
const address = () =>
  window.location.pathname + window.location.search + window.location.hash;

afterEach(() => open('/'));

it('takes the link out of the address, and keeps it for a reload', () => {
  open(`/connect-node#code=${CODE}&node=acme`);
  expect(connectLink()).toEqual({ node: 'acme', code: CODE });
  expect(address()).toBe('/connect-node');

  // The same history entry, reloaded: only its state is left.
  takeConnectLink();
  expect(connectLink()).toEqual({ node: 'acme', code: CODE });

  dropConnectLink();
  takeConnectLink();
  expect(connectLink()).toBeNull();
});

it('starts over with a link opened on top of the page, which loads nothing by itself', async () => {
  const stop = watchConnectLink();
  try {
    open('/connect-node');
    const changed = () =>
      new Promise((resolve) =>
        window.addEventListener('hashchange', resolve, { once: true }),
      );
    let change = changed();
    window.location.hash = `code=${CODE}&node=acme`;
    await change;
    expect(address()).toBe('/connect-node');
    expect(reloadPage).toHaveBeenCalledTimes(1);
    // What the reloaded page reads.
    takeConnectLink();
    expect(connectLink()).toEqual({ node: 'acme', code: CODE });

    // Any other page's fragment is its own.
    open('/');
    change = changed();
    window.location.hash = 'x';
    await change;
    expect(reloadPage).toHaveBeenCalledTimes(1);
  } finally {
    stop();
  }
});

it('Back leads to the link’s entry, and nowhere while something is signed', async () => {
  open(`/connect-node#code=${CODE}&node=acme`);
  let busy = true;
  const onEntry = vi.fn();
  const stop = watchConnectEntry(() => busy, onEntry);
  const back = async () => {
    const left = new Promise((done) =>
      window.addEventListener('popstate', done, { once: true }),
    );
    window.history.back();
    await left;
  };
  try {
    pushConnectEntry('nodes');
    takeConnectLink(); // a reload there
    expect(connectLink()).toBeNull();
    await back();
    expect(onEntry).not.toHaveBeenCalled();
    expect(window.history.state).toEqual({ connectEntry: 'nodes' });

    busy = false;
    await back();
    expect(onEntry).toHaveBeenCalledExactlyOnceWith({ node: 'acme', code: CODE });
    expect(address()).toBe('/connect-node');
  } finally {
    stop();
  }
});

it('takes everything else out too: no other parameter means anything here', () => {
  open(
    `/connect-node/?utm_source=mail#node=acme&code=${CODE}&redirectUri=https://evil.example&clientId=0x1&state=%7B%7D`,
  );
  expect(connectLink()).toEqual({ node: 'acme', code: CODE });
  expect(address()).toBe('/connect-node');
});

it.each([
  ['a node id that isn’t one', `#node=ACME&code=${CODE}`],
  ['a path in the node id', `#node=..%2F..%2Fv1&code=${CODE}`],
  ['markup', `#node=%3Cb%3E&code=${CODE}`],
  ['an endless node id', `#node=${'a'.repeat(64)}&code=${CODE}`],
  ['no code', '#node=acme'],
  ['no node', `#code=${CODE}`],
  ['a code of other characters', '#node=acme&code=abc%0d%0adefgh'],
  ['an endless code', `#node=acme&code=${'a'.repeat(129)}`],
  ['two nodes', `#node=acme&node=evil&code=${CODE}`],
  ['two codes', `#node=acme&code=${CODE}&code=${CODE}`],
  // The browser sent these to the web host with the address, whose logs keep it.
  ['the code in the query', `?node=acme&code=${CODE}`],
  ['a code in the query beside a good link', `?code=${CODE}#node=acme&code=${CODE}`],
  ['a node in the query beside a good link', `?node=acme#node=acme&code=${CODE}`],
  ['a link whose & was written out', `#code=${CODE}&amp;node=acme`],
  ['a link encoded as a whole', `#code%3D${CODE}%26node%3Dacme`],
  ['a link cut to nothing that means anything', '#co'],
])('refuses %s, and still clears the address', (_, rest) => {
  open(`/connect-node${rest}`);
  expect(connectLink()).toBe('invalid');
  expect(address()).toBe('/connect-node');
});

it('checks what the history entry kept as it checks a link', () => {
  open('/connect-node', { connectLink: { node: '../x', code: CODE } });
  expect(connectLink()).toBe('invalid');
  open('/connect-node', { connectLink: 'x' });
  expect(connectLink()).toBe('invalid');
  open('/connect-node', { loginHint: 'x' });
  expect(connectLink()).toBeNull();
});

it('is about its own path alone', () => {
  for (const path of ['/', '/connect-node/x', '/connect-nodes', '/x/connect-node']) {
    open(`${path}#code=${CODE}&node=acme`);
    expect([path, onConnectNodePage(), connectLink()]).toEqual([path, false, null]);
    expect(window.location.hash).not.toBe('');
  }
  open('/connect-node');
  expect(onConnectNodePage()).toBe(true);
  expect(connectLink()).toBeNull();
});

describe('the page’s headers (vercel.json)', () => {
  type Rule = { source: string; headers: { key: string; value: string }[] };
  const { headers } = JSON.parse(
    readFileSync(join(__dirname, '../../../vercel.json'), 'utf8'),
  ) as { headers: Rule[] };
  const all = headers.find(({ source }) => source === '/(.*)')!;
  const own = headers.find(({ source }) => source.startsWith('/connect-node'))!;
  const value = (rule: Rule, key: string) =>
    rule.headers.find((header) => header.key === key)?.value;

  it('match the path, with and without a slash', () => {
    const pattern = new RegExp(`^${own.source}$`);
    expect(['/connect-node', '/connect-node/'].every((p) => pattern.test(p))).toBe(true);
    expect(pattern.test('/connect-nodes')).toBe(false);
  });

  it('refuse a frame, a referrer and an opener', () => {
    expect(value(own, 'Content-Security-Policy')).toContain("frame-ancestors 'none'");
    expect(value(own, 'X-Frame-Options')).toBe('DENY');
    expect(value(own, 'Referrer-Policy')).toBe('no-referrer');
    expect(value(own, 'Cross-Origin-Opener-Policy')).toBe('same-origin');
  });

  it('allow nothing the other pages’ policy doesn’t', () => {
    const policy = (rule: Rule) =>
      new Map(
        value(rule, 'Content-Security-Policy')!
          .split('; ')
          .map((directive) => {
            const [name, ...sources] = directive.split(' ');
            return [name, sources] as const;
          }),
      );
    const theirs = policy(all);
    for (const [name, sources] of policy(own)) {
      if (name === 'frame-ancestors') continue;
      const extra = sources.filter(
        (s) => s !== "'none'" && !theirs.get(name)?.includes(s),
      );
      expect([name, theirs.has(name), extra]).toEqual([name, true, []]);
    }
    expect([...theirs.keys()].every((name) => policy(own).has(name))).toBe(true);
  });
});
