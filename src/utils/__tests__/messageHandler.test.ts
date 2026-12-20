import { sendAuthPayloadToParent } from '../authUtils';
import {
  backToThirdParty,
  sendMessageToReferrer,
  setAppState,
  setResponseMode,
} from '../messageHandler';
import { saveFlowSnapshot } from '../flowSnapshot';
import { sendSignatureResponseToParent, sendTxnResponseToParent } from '../txnUtils';

// authUtils pulls in the Turnkey / kernel-signer stack (ESM-only under jest; jest hoists these above the imports); only the postMessage path is under test.
vi.mock('../../services/authService', () => ({}));
vi.mock('../../services/turnkeyService', () => ({}));
vi.mock('../../services/storageService', () => ({}));

// The login opened in a popup with the given referrer and `state` query param.
function openedBy(referrer: string, state?: object) {
  const postMessage = vi.fn();
  Object.defineProperty(window, 'opener', { value: { postMessage }, configurable: true });
  Object.defineProperty(document, 'referrer', { value: referrer, configurable: true });
  window.history.replaceState(
    null,
    '',
    state ? `/?state=${encodeURIComponent(JSON.stringify(state))}` : '/',
  );
  return postMessage;
}

const REGISTERED = 'https://app.example.com/callback';
const payload = { token: 'jwt', walletAddress: '0xabc' };

afterEach(() => {
  Object.defineProperty(window, 'opener', { value: null, configurable: true });
  vi.restoreAllMocks();
});

describe('messages carrying the user token', () => {
  it('are addressed to the registered redirectUri origin, not the referrer', () => {
    const postMessage = openedBy('https://other.example/');
    sendAuthPayloadToParent(payload, REGISTERED, () => undefined);
    expect(postMessage).toHaveBeenCalledWith(
      expect.objectContaining({ eventType: 'authResponse', token: 'jwt' }),
      'https://app.example.com',
    );
  });

  it('ignore state.referrer', () => {
    const postMessage = openedBy('https://other.example/', {
      referrer: 'https://other.example',
    });
    sendTxnResponseToParent('0xhash', 'jwt', REGISTERED, () => undefined);
    sendSignatureResponseToParent(
      '0xsig',
      '0xsigner',
      'jwt',
      REGISTERED,
      () => undefined,
    );
    for (const [, target] of postMessage.mock.calls)
      expect(target).toBe('https://app.example.com');
    expect(postMessage).toHaveBeenCalledTimes(2);
  });

  it('never fall back to the referrer when the redirect URI is missing', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const postMessage = openedBy('https://other.example/');
    sendAuthPayloadToParent(payload, '', () => undefined);
    expect(postMessage).not.toHaveBeenCalled();
  });

  it('are not sent at all when the redirectUri has no web origin', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const postMessage = openedBy('https://other.example/');
    sendAuthPayloadToParent(payload, 'myapp://callback', () => undefined);
    expect(postMessage).not.toHaveBeenCalled();
  });
});

it('non-sensitive notices still go to the referrer origin', () => {
  const postMessage = openedBy('https://app.example.com/page');
  sendMessageToReferrer({ eventType: 'READY' });
  expect(postMessage).toHaveBeenCalledWith(
    expect.objectContaining({ eventType: 'READY' }),
    'https://app.example.com',
  );
});

describe('after an OAuth round-trip', () => {
  it("notices go to the referrer saved in this tab's state", () => {
    const flowRef = saveFlowSnapshot({ entryState: 'EMAIL_INPUT' });
    const postMessage = openedBy('https://accounts.google.com/', {
      referrer: 'https://app.example.com/page',
      flowRef,
    });
    sendMessageToReferrer({ eventType: 'READY' });
    expect(postMessage).toHaveBeenCalledWith(
      expect.anything(),
      'https://app.example.com',
    );
  });

  it("ignore a referrer in a state this tab didn't send", () => {
    const postMessage = openedBy('https://accounts.google.com/', {
      referrer: 'https://attacker.example/',
      flowRef: '0123456789abcdef0123456789abcdef',
    });
    sendMessageToReferrer({ eventType: 'READY' });
    expect(postMessage).toHaveBeenCalledWith(
      expect.anything(),
      'https://accounts.google.com',
    );
  });
});

describe('redirect back to the app', () => {
  const realLocation = window.location;
  let assigned = '';

  beforeEach(() => {
    assigned = '';
    // jsdom can't navigate; capture where the redirect would go.
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: {
        ...realLocation,
        set href(url: string) {
          assigned = url;
        },
      },
    });
  });

  afterEach(() => {
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: realLocation,
    });
  });

  it('never goes to a redirect URI with a script scheme', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    backToThirdParty({ token: 'jwt' }, 'javascript:alert(document.domain)//', '');
    backToThirdParty({ token: 'jwt' }, 'data:text/html,hi', '');
    expect(assigned).toBe('');
    expect(consoleError).toHaveBeenCalled();
  });

  it('goes to an app scheme', () => {
    backToThirdParty({ token: 'jwt' }, 'com.dimo.driver://', '');
    expect(assigned).toBe('com.dimo.driver://?token=jwt');
  });

  it('leaves out values that are missing instead of sending "undefined"', () => {
    backToThirdParty(
      { token: 'jwt', walletAddress: '0xabc', email: undefined },
      REGISTERED,
      '',
    );
    const params = new URL(assigned).searchParams;
    expect(params.get('token')).toBe('jwt');
    expect(params.has('email')).toBe(false);
  });

  it("returns the SDK's dimoState so the app knows it asked", () => {
    setAppState('abcdefABCDEF0123456789');
    backToThirdParty({ token: 'jwt' }, REGISTERED, '');
    setAppState(undefined);
    expect(new URL(assigned).searchParams.get('dimoState')).toBe(
      'abcdefABCDEF0123456789',
    );
  });

  it("puts an app DID's sign-in code and dimoState in the query by default", () => {
    setAppState('abcdefABCDEF0123456789');
    backToThirdParty({ signInCode: 'the-code' }, REGISTERED, '');
    setAppState(undefined);
    const url = new URL(assigned);
    expect(Object.fromEntries(url.searchParams)).toEqual({
      signInCode: 'the-code',
      dimoState: 'abcdefABCDEF0123456789',
    });
    expect(url.hash).toBe('');
  });

  // An app DID answers in the fragment unless the request asked for the query:
  // a code in a query lands in server, CDN and analytics logs.
  describe("an app DID's answer (defaultResponseMode: 'fragment')", () => {
    const DIMO_STATE = 'abcdefABCDEF0123456789';
    const fragmentOf = (url: URL) =>
      Object.fromEntries(new URLSearchParams(url.hash.replace(/^#/, '')));
    const asAppDid = { defaultResponseMode: 'fragment' } as const;

    beforeEach(() => setAppState(DIMO_STATE));
    afterEach(() => {
      setResponseMode(undefined);
      setAppState(undefined);
    });

    it('puts the code and dimoState in the fragment when the request names no mode', () => {
      backToThirdParty({ signInCode: 'the-code' }, REGISTERED, '', undefined, asAppDid);
      const url = new URL(assigned);
      expect(fragmentOf(url)).toEqual({ signInCode: 'the-code', dimoState: DIMO_STATE });
      expect(url.search).toBe('');
    });

    it('keeps a share result in the query beside the code in the fragment', () => {
      backToThirdParty(
        { sharedVehicles: 'did:dimo:a', grants: 'at://x/y/1', signInCode: 'the-code' },
        REGISTERED,
        '',
        undefined,
        asAppDid,
      );
      const url = new URL(assigned);
      expect(fragmentOf(url)).toEqual({ signInCode: 'the-code', dimoState: DIMO_STATE });
      expect(Object.fromEntries(url.searchParams)).toEqual({
        sharedVehicles: 'did:dimo:a',
        grants: 'at://x/y/1',
      });
    });

    it('puts them in the query only when the request set responseMode=query', () => {
      setResponseMode('query');
      backToThirdParty({ signInCode: 'the-code' }, REGISTERED, '', undefined, asAppDid);
      const url = new URL(assigned);
      expect(Object.fromEntries(url.searchParams)).toEqual({
        signInCode: 'the-code',
        dimoState: DIMO_STATE,
      });
      expect(url.hash).toBe('');
    });

    it('keeps a v1 answer in the query when the request names no mode', () => {
      backToThirdParty({ token: 'jwt', walletAddress: '0xabc' }, REGISTERED, '');
      const url = new URL(assigned);
      expect(Object.fromEntries(url.searchParams)).toEqual({
        token: 'jwt',
        walletAddress: '0xabc',
        dimoState: DIMO_STATE,
      });
      expect(url.hash).toBe('');
    });
  });

  it('sends the email when it was shared', () => {
    backToThirdParty(
      { token: 'jwt', walletAddress: '0xabc', email: 'jun@example.com' },
      REGISTERED,
      '',
    );
    expect(new URL(assigned).searchParams.get('email')).toBe('jun@example.com');
  });

  describe('with responseMode=fragment', () => {
    const DIMO_STATE = 'abcdefABCDEF0123456789';
    const fragmentOf = (url: URL) => new URLSearchParams(url.hash.replace(/^#/, ''));

    beforeEach(() => {
      setResponseMode('fragment');
      setAppState(DIMO_STATE);
    });

    afterEach(() => {
      setResponseMode(undefined);
      setAppState(undefined);
    });

    it('puts the session and dimoState in the fragment and the rest in the query', () => {
      backToThirdParty(
        {
          token: 'jwt',
          walletAddress: '0xabc',
          email: 'jun@example.com',
          sharedVehicles: '12,34',
          transactionHash: '0xhash',
        },
        `${REGISTERED}?app=1`,
        '',
      );
      const url = new URL(assigned);
      expect(Object.fromEntries(fragmentOf(url))).toEqual({
        token: 'jwt',
        walletAddress: '0xabc',
        email: 'jun@example.com',
        dimoState: DIMO_STATE,
      });
      expect(Object.fromEntries(url.searchParams)).toEqual({
        app: '1',
        sharedVehicles: '12,34',
        transactionHash: '0xhash',
      });
    });

    it('sends a logout in the fragment', () => {
      backToThirdParty({ logout: 'true' }, REGISTERED, '');
      const url = new URL(assigned);
      expect(fragmentOf(url).get('logout')).toBe('true');
      expect(url.searchParams.has('logout')).toBe(false);
    });

    it('leaves missing values out of the fragment too', () => {
      backToThirdParty({ token: 'jwt', email: undefined }, REGISTERED, '');
      expect(fragmentOf(new URL(assigned)).has('email')).toBe(false);
    });

    it('works for an app scheme', () => {
      backToThirdParty({ token: 'jwt' }, 'myapp://callback', '');
      expect(assigned.startsWith('myapp://callback')).toBe(true);
      const url = new URL(assigned);
      expect(fragmentOf(url).get('token')).toBe('jwt');
      expect(url.searchParams.has('token')).toBe(false);
    });

    it('answers in the query when the redirect URI already has a fragment', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      backToThirdParty({ token: 'jwt' }, `${REGISTERED}#/done`, '');
      const url = new URL(assigned);
      expect(url.hash).toBe('#/done');
      expect(url.searchParams.get('token')).toBe('jwt');
      expect(url.searchParams.get('dimoState')).toBe(DIMO_STATE);
      expect(warn).toHaveBeenCalledTimes(1);
    });

    // An app DID's sign-in code (LIWD) is a credential, as a token is.
    it("puts an app DID's sign-in code and dimoState in the fragment", () => {
      backToThirdParty({ signInCode: 'the-code' }, REGISTERED, '');
      const url = new URL(assigned);
      expect(Object.fromEntries(fragmentOf(url))).toEqual({
        signInCode: 'the-code',
        dimoState: DIMO_STATE,
      });
      expect(url.search).toBe('');
    });

    it('keeps a share result in the query beside a sign-in code in the fragment', () => {
      backToThirdParty(
        { sharedVehicles: 'did:dimo:a', grants: 'at://x/y/1', signInCode: 'the-code' },
        REGISTERED,
        '',
      );
      const url = new URL(assigned);
      expect(Object.fromEntries(fragmentOf(url))).toEqual({
        signInCode: 'the-code',
        dimoState: DIMO_STATE,
      });
      expect(Object.fromEntries(url.searchParams)).toEqual({
        sharedVehicles: 'did:dimo:a',
        grants: 'at://x/y/1',
      });
    });

    it('keeps an error, and its dimoState, in the query', () => {
      backToThirdParty({ error: 'User cancelled sign-in' }, REGISTERED, '');
      const url = new URL(assigned);
      expect(url.hash).toBe('');
      expect(url.searchParams.get('error')).toBe('User cancelled sign-in');
      expect(url.searchParams.get('dimoState')).toBe(DIMO_STATE);
    });
  });
});
