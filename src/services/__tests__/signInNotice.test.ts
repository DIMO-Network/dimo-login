import type { Mock } from 'vitest';

import { i18n } from '../../i18n/instance';
import { getDeviceKey, sendSignInNotice } from '../signInNotice';
import { loadSignInSteps } from '../walletLoader';

vi.mock('../walletLoader', () => ({ loadSignInSteps: vi.fn() }));

let recordSignIn: Mock;

beforeEach(() => {
  localStorage.clear();
  recordSignIn = vi.fn().mockResolvedValue(undefined);
  vi.mocked(loadSignInSteps).mockResolvedValue({ recordSignIn } as never);
});
afterEach(() => {
  vi.restoreAllMocks();
});

const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('getDeviceKey', () => {
  it('makes a random base64url key once, then keeps it', () => {
    const key = getDeviceKey();
    expect(key).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect(localStorage.getItem('dimo_device_key')).toBe(key);
    expect(getDeviceKey()).toBe(key);
  });

  it('replaces a stored key that isn’t one', () => {
    localStorage.setItem('dimo_device_key', 'short');
    expect(getDeviceKey()).toMatch(/^[A-Za-z0-9_-]{32}$/);
  });

  it('is null when storage is blocked', () => {
    const getItem = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError');
    });
    try {
      expect(getDeviceKey()).toBeNull();
    } finally {
      getItem.mockRestore();
    }
  });
});

describe('sendSignInNotice', () => {
  it('records the sign-in with accounts v2 (POST /v2/me/sign-ins): the session, the browser’s key and the language', async () => {
    sendSignInNotice('session-jwt');
    await settled();
    expect(recordSignIn).toHaveBeenCalledWith('session-jwt', {
      deviceKey: localStorage.getItem('dimo_device_key'),
      language: 'en',
    });
  });

  it.each([
    ['es', 'es'],
    ['ja', 'ja'],
    // accounts takes en, es and ja only: the notice goes without one.
    ['zh-Hans', undefined],
  ])('in %s sends language %s', async (language, sent) => {
    // The page's language as i18n resolved it (its copy loads lazily).
    vi.spyOn(i18n, 'resolvedLanguage', 'get').mockReturnValue(language);
    sendSignInNotice('session-jwt');
    await settled();
    const [, request] = recordSignIn.mock.calls[0];
    expect(request.language).toBe(sent);
    expect('language' in request).toBe(sent !== undefined);
  });

  it('sends nothing when the browser can’t keep a key (every sign-in would look new)', async () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError');
    });
    try {
      sendSignInNotice('session-jwt');
      await settled();
      expect(loadSignInSteps).not.toHaveBeenCalled();
      expect(recordSignIn).not.toHaveBeenCalled();
    } finally {
      setItem.mockRestore();
    }
  });

  it('never throws, whatever accounts or the wallet chunk does', async () => {
    recordSignIn.mockRejectedValue(new Error('500'));
    expect(() => sendSignInNotice('session-jwt')).not.toThrow();
    vi.mocked(loadSignInSteps).mockRejectedValue(new Error('chunk'));
    expect(() => sendSignInNotice('session-jwt')).not.toThrow();
    await settled();
  });
});
