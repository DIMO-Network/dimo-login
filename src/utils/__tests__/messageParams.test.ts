import {
  CALLER_PARAM_KEYS,
  filterMessageParams,
  ALLOWED_MESSAGE_PARAM_KEYS,
} from '../messageParams';

describe('filterMessageParams', () => {
  it('keeps known SDK contract keys', () => {
    const input = {
      clientId: '0xabc',
      redirectUri: 'https://app.example.com',
      brandName: 'GM',
      permissions: '1,2,3',
      transactionData: { foo: 'bar' },
    };
    expect(filterMessageParams(input)).toEqual(input);
  });

  it('drops keys outside the allowlist', () => {
    const result = filterMessageParams({
      clientId: '0xabc',
      somethingMalicious: 'pwn',
    });
    expect(result).toEqual({ clientId: '0xabc' });
    expect('somethingMalicious' in result).toBe(false);
  });

  it('drops internal control flags that must never come from the wire', () => {
    const result = filterMessageParams({
      clientId: '0xabc',
      waitingForDevLicense: false,
      invalidCredentials: false,
      oemBrand: { name: 'EvilCorp', logoUrl: 'https://evil/logo.svg' },
      devLicenseAlias: 'spoofed',
    });
    expect(result).toEqual({ clientId: '0xabc' });
  });

  it('drops apiKey sent by older SDKs', () => {
    const result = filterMessageParams({ clientId: '0xabc', apiKey: 'secret' });
    expect(result).toEqual({ clientId: '0xabc' });
    expect(ALLOWED_MESSAGE_PARAM_KEYS.has('apiKey')).toBe(false);
    expect(CALLER_PARAM_KEYS.has('apiKey')).toBe(false);
  });

  it('returns an empty object when nothing is allowlisted', () => {
    expect(filterMessageParams({ junk: 1, more: 2 })).toEqual({});
  });

  it('allowlist covers the keys the app acts on', () => {
    // Guards against accidentally dropping a legitimate flow's key.
    [
      'clientId',
      'redirectUri',
      'brandName',
      'entryState',
      'permissionTemplateId',
      'permissions',
      'vehicles',
      'vehicleMakes',
      'powertrainTypes',
      'expirationDate',
      'region',
      'onboarding',
      'cloudEvent',
      'transactionData',
      'messageData',
      'tosUrl',
      'privacyPolicyUrl',
      'language',
    ].forEach((key) => expect(ALLOWED_MESSAGE_PARAM_KEYS.has(key)).toBe(true));
  });

  it('lets prompt and loginHint through', () => {
    expect(
      filterMessageParams({ prompt: 'login', loginHint: 'a@x.co', evil: 1 }),
    ).toEqual({ prompt: 'login', loginHint: 'a@x.co' });
  });

  it('lets responseMode through', () => {
    expect(filterMessageParams({ responseMode: 'fragment', evil: 1 })).toEqual({
      responseMode: 'fragment',
    });
  });

  it("lets a v2 share request's grantee and abilities through", () => {
    expect(
      filterMessageParams({ grantee: 'did:dimo:a', abilities: 'raw:read', evil: 1 }),
    ).toEqual({ grantee: 'did:dimo:a', abilities: 'raw:read' });
  });

  it("lets an app DID's key thumbprint (jkt) through, as who is asking", () => {
    expect(filterMessageParams({ jkt: 'k'.repeat(43), evil: 1 })).toEqual({
      jkt: 'k'.repeat(43),
    });
    // Set by AUTH_INIT or the URL only: an action message can't rebind the sign-in.
    expect(CALLER_PARAM_KEYS.has('jkt')).toBe(true);
  });
});
