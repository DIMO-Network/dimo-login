import { scrubReport } from '../reportScrub';

const DID = 'did:dimo:cccccccccccccccccccccccc';
const saved = { ...process.env };
beforeEach(() => {
  process.env.REACT_APP_NODE_RELAY_URL = 'https://node-relay.example/';
  process.env.REACT_APP_DID_DIRECTORY_URL = 'https://did.example';
  delete process.env.REACT_APP_ORG_HOST_URL;
});
afterEach(() => {
  process.env = { ...saved };
});

it.each([
  [`https://other.example/orgs/${DID}/x`, 'https://other.example/orgs/[hidden]/x'],
  ['did%3Adimo%3Acccccccccccccccccccccccc', '[hidden]'],
  ['did:erc721:137:0xbA57:123', '[hidden]'],
  ['did:key:zQ3shWallet', '[hidden]'],
  [`relay-${'r'.repeat(24)}-${'c'.repeat(24)}`, '[hidden]'],
  [
    'GET https://x.example/v1/vehicles/123?a=1',
    'GET https://x.example/v1/vehicles/[hidden]?a=1',
  ],
  ['{"tokenId":123,"year":2021}', '{"tokenId":[hidden],"year":2021}'],
  ['{\\"tokenId\\": \\"123\\"}', '{\\"tokenId\\": \\"[hidden]\\"}'],
  [
    'Failed: https://node-relay.example/v1/nodes/acme?code=x (404)',
    'Failed: https://node-relay.example/[hidden] (404)',
  ],
  ['https://did.example', 'https://did.example'],
  ['https://login.dimo.org/connect-node', 'https://login.dimo.org/connect-node'],
])('%s', (text, clean) => {
  expect(scrubReport(text)).toBe(clean);
  // Breadcrumbs are scrubbed when noted and again when sent.
  expect(scrubReport(clean)).toBe(clean);
});

it('reaches into everything, changes nothing it was given, and keeps an app’s id', () => {
  const report = {
    tags: { clientId: DID, reason: 'x' },
    data: [
      { args: [{ car: DID, [DID]: 1, tokenId: 5 }], status: 404, ok: false, none: null },
    ],
  };
  const before = structuredClone(report);
  expect(scrubReport(report)).toEqual({
    tags: { clientId: DID, reason: 'x' },
    data: [
      {
        args: [{ 'car': '[hidden]', '[hidden]': 1, 'tokenId': '[hidden]' }],
        status: 404,
        ok: false,
        none: null,
      },
    ],
  });
  expect(report).toEqual(before);
});

it('survives a report that holds itself', () => {
  const loop: Record<string, unknown> = { a: 1 };
  loop.self = loop;
  expect(() => scrubReport(loop)).not.toThrow();
});
