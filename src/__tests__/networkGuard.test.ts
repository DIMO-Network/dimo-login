/**
 * setupTests' network guard: a test that reaches the network through fetch,
 * cross-fetch (node-fetch, Node's http and https) or XHR fails, and nothing
 * leaves the machine. A stub a test puts in place still answers.
 */
import http from 'node:http';
import https from 'node:https';
import crossFetch from 'cross-fetch';

import { assertNoOutboundRequests, takeOutboundRequests } from '../setupTests';

// .invalid never resolves; the guard refuses before any lookup anyway.
const URL_OUT = 'https://accounts.example.invalid/api/v2/me';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the network guard', () => {
  it('refuses fetch and records the URL', async () => {
    await expect(fetch(URL_OUT)).rejects.toThrow(/reach the network.*example\.invalid/);
    await expect(fetch(new Request(URL_OUT))).rejects.toThrow(/reach the network/);
    expect(takeOutboundRequests()).toEqual([`GET ${URL_OUT}`, `GET ${URL_OUT}`]);
  });

  it('refuses cross-fetch, which goes through Node’s http and https', async () => {
    await expect(crossFetch(URL_OUT, { method: 'POST' })).rejects.toThrow(
      /reach the network/,
    );
    expect(takeOutboundRequests()).toEqual([`POST ${URL_OUT}`]);
  });

  it('refuses Node’s http and https directly', () => {
    expect(() => https.request(URL_OUT)).toThrow(/reach the network/);
    expect(() => http.get('http://example.invalid/x')).toThrow(/reach the network/);
    expect(() =>
      https.request({ method: 'PUT', hostname: 'example.invalid', path: '/y' }),
    ).toThrow(/reach the network/);
    expect(takeOutboundRequests()).toEqual([
      `GET ${URL_OUT}`,
      'GET http://example.invalid/x',
      'PUT https://example.invalid/y',
    ]);
  });

  it('refuses XHR', () => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', URL_OUT);
    expect(() => xhr.send('{}')).toThrow(/reach the network/);
    expect(takeOutboundRequests()).toEqual([`POST ${URL_OUT}`]);
  });

  it('fails the test that sent it, with the URL', async () => {
    await fetch(URL_OUT).catch(() => {});
    expect(() => assertNoOutboundRequests()).toThrow(
      /reached the network.*GET https:\/\/accounts\.example\.invalid\/api\/v2\/me/s,
    );
    // Reported once: the next check (this test's own afterEach) passes.
    expect(() => assertNoOutboundRequests()).not.toThrow();
  });

  it('lets a data: URL through, which never leaves the page', async () => {
    const res = await fetch('data:application/json,{"ok":true}');
    await expect(res.json()).resolves.toEqual({ ok: true });
    expect(takeOutboundRequests()).toEqual([]);
  });

  it('a test’s own stub still answers', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{"stubbed":true}', { status: 200 })),
    );
    await expect((await fetch(URL_OUT)).json()).resolves.toEqual({ stubbed: true });
    expect(takeOutboundRequests()).toEqual([]);
  });
});
