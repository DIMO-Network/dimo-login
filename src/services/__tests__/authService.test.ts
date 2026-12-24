import { generateChallenge } from '../authService';

const ask = async (nonce?: string) => {
  const answer = vi.fn<typeof fetch>(async () => new Response('{}', { status: 200 }));
  vi.stubGlobal('fetch', answer);
  await generateChallenge({
    clientId: '0x2222222222222222222222222222222222222222',
    domain: 'https://app.example',
    scope: 'openid email',
    address: '0x5555555555555555555555555555555555555555',
    ...(nonce !== undefined && { nonce }),
  });
  vi.unstubAllGlobals();
  return new URLSearchParams(String(answer.mock.calls[0][1]!.body));
};

it('sends dex a nonce only when there is one: every other sign-in is as before', async () => {
  expect((await ask('did:dimo:x')).get('nonce')).toBe('did:dimo:x');
  expect([...(await ask()).keys()]).toEqual([
    'client_id',
    'domain',
    'scope',
    'response_type',
    'address',
  ]);
});
