import type { CanopyConnectSdk } from '../../models/canopy';
import { translateText } from '../../i18n';

// canopyService keeps a module-level script promise, so each test loads a fresh
// copy of the module to start from "script not loaded yet".
const freshService = async () => {
  vi.resetModules();
  return import('../canopyService');
};

const canopyScripts = () =>
  Array.from(document.querySelectorAll('script')).filter((s) =>
    s.src.includes('cdn.usecanopy.com'),
  );

const fakeSdk: CanopyConnectSdk = { create: vi.fn() };

afterEach(() => {
  canopyScripts().forEach((s) => s.remove());
  delete window.CanopyConnect;
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe('loadCanopyConnect', () => {
  it('injects the SDK script once and resolves window.CanopyConnect on load', async () => {
    const { loadCanopyConnect, CANOPY_SDK_URL } = await freshService();

    const first = loadCanopyConnect();
    const second = loadCanopyConnect();

    expect(second).toBe(first);
    expect(canopyScripts()).toHaveLength(1);
    expect(canopyScripts()[0].src).toBe(CANOPY_SDK_URL);

    window.CanopyConnect = fakeSdk;
    canopyScripts()[0].dispatchEvent(new Event('load'));

    await expect(first).resolves.toBe(fakeSdk);
    await expect(second).resolves.toBe(fakeSdk);
  });

  it('removes a script that failed to load, and retries with a fresh one', async () => {
    const { loadCanopyConnect } = await freshService();

    const failed = loadCanopyConnect();
    canopyScripts()[0].dispatchEvent(new Event('error'));
    await expect(failed).rejects.toThrow('Failed to load Canopy Connect');
    expect(canopyScripts()).toHaveLength(0);

    void loadCanopyConnect().catch(() => {});
    expect(canopyScripts()).toHaveLength(1);
  });

  it('gives up after 15 seconds and starts clean next time', async () => {
    vi.useFakeTimers();
    const { loadCanopyConnect } = await freshService();

    const pending = loadCanopyConnect();
    const settled = expect(pending).rejects.toThrow('timed out after 15000ms');
    await vi.advanceTimersByTimeAsync(15_000);
    await settled;
    expect(canopyScripts()).toHaveLength(0);

    const next = loadCanopyConnect();
    next.catch(() => {});
    expect(next).not.toBe(pending);
    expect(canopyScripts()).toHaveLength(1);
  });

  it('uses an SDK that is already on the page without adding a script', async () => {
    const { loadCanopyConnect } = await freshService();
    window.CanopyConnect = fakeSdk;

    await expect(loadCanopyConnect()).resolves.toBe(fakeSdk);
    expect(canopyScripts()).toHaveLength(0);
  });

  it('rejects when the script loads but does not define window.CanopyConnect', async () => {
    const { loadCanopyConnect } = await freshService();

    const pending = loadCanopyConnect();
    canopyScripts()[0].dispatchEvent(new Event('load'));

    await expect(pending).rejects.toThrow('Failed to load Canopy Connect');
  });
});

describe('getCanopyPublicAlias', () => {
  it('returns the configured alias', async () => {
    vi.stubEnv('REACT_APP_CANOPY_PUBLIC_ALIAS', ' dimo-glovebox ');
    expect((await freshService()).getCanopyPublicAlias()).toBe('dimo-glovebox');
  });

  it("falls back to DIMO's Canopy link outside prod", async () => {
    vi.stubEnv('REACT_APP_CANOPY_PUBLIC_ALIAS', '');
    vi.stubEnv('REACT_APP_ENVIRONMENT', 'dev');
    expect((await freshService()).getCanopyPublicAlias()).toBe(
      'digital-infrastructure-inc',
    );
  });

  it('returns null in prod when no alias is configured', async () => {
    vi.stubEnv('REACT_APP_CANOPY_PUBLIC_ALIAS', '');
    vi.stubEnv('REACT_APP_ENVIRONMENT', 'prod');
    expect((await freshService()).getCanopyPublicAlias()).toBeNull();
  });
});

describe('getCanopyPublicAlias with an OEM brand', () => {
  it('prefers the alias on the brand record from console-api', async () => {
    vi.stubEnv('REACT_APP_CANOPY_BRAND_ALIASES', '{"toyota":"dimo-other"}');
    expect(
      (await freshService()).getCanopyPublicAlias({
        name: 'Toyota',
        canopyAlias: 'dimo-toyota',
      }),
    ).toBe('dimo-toyota');
  });

  it('maps the brand name through REACT_APP_CANOPY_BRAND_ALIASES, ignoring case', async () => {
    vi.stubEnv(
      'REACT_APP_CANOPY_BRAND_ALIASES',
      '{"Toyota":"dimo-toyota","bmw":"dimo-bmw"}',
    );
    vi.stubEnv('REACT_APP_ENVIRONMENT', 'prod');
    const { getCanopyPublicAlias } = await freshService();
    expect(getCanopyPublicAlias({ name: 'TOYOTA' })).toBe('dimo-toyota');
    expect(getCanopyPublicAlias({ name: 'BMW' })).toBe('dimo-bmw');
  });

  it('falls back to the configured alias for brands without a link', async () => {
    vi.stubEnv('REACT_APP_CANOPY_BRAND_ALIASES', '{"toyota":"dimo-toyota"}');
    vi.stubEnv('REACT_APP_CANOPY_PUBLIC_ALIAS', 'digital-infrastructure-inc');
    expect((await freshService()).getCanopyPublicAlias({ name: 'Kia' })).toBe(
      'digital-infrastructure-inc',
    );
  });

  it('ignores a malformed alias map', async () => {
    vi.stubEnv('REACT_APP_CANOPY_BRAND_ALIASES', '{not json');
    vi.stubEnv('REACT_APP_CANOPY_PUBLIC_ALIAS', 'digital-infrastructure-inc');
    expect((await freshService()).getCanopyPublicAlias({ name: 'Toyota' })).toBe(
      'digital-infrastructure-inc',
    );
  });

  it('ignores aliases that are not plain slugs', async () => {
    vi.stubEnv('REACT_APP_CANOPY_BRAND_ALIASES', '{"toyota":"../evil?x=1"}');
    vi.stubEnv('REACT_APP_CANOPY_PUBLIC_ALIAS', 'digital-infrastructure-inc');
    expect(
      (await freshService()).getCanopyPublicAlias({ name: 'Toyota', canopyAlias: 'a/b' }),
    ).toBe('digital-infrastructure-inc');
  });

  it('hides the import in prod when no alias passes the slug check', async () => {
    vi.stubEnv('REACT_APP_CANOPY_BRAND_ALIASES', '{"toyota":"dimo toyota"}');
    vi.stubEnv('REACT_APP_CANOPY_PUBLIC_ALIAS', 'https://evil.example');
    vi.stubEnv('REACT_APP_ENVIRONMENT', 'prod');
    expect(
      (await freshService()).getCanopyPublicAlias({ name: 'Toyota', canopyAlias: '' }),
    ).toBeNull();
  });
});

describe('canopyExitMessage', () => {
  const shown = async (code: string) =>
    translateText((await freshService()).canopyExitMessage(code as never));

  it('maps carrier login failures to a retry message', async () => {
    expect(await shown('NOT_AUTHENTICATED')).toBe(
      'We couldn’t sign in to your insurer with those details. Please try again.',
    );
  });

  it('maps provider outages to a try-later message', async () => {
    expect(await shown('PROVIDER_ERROR')).toBe(
      'Your insurer isn’t responding right now. Please try again later.',
    );
  });

  it('falls back to a generic message for unknown codes', async () => {
    expect(await shown('SOMETHING_NEW')).toBe(
      'Something went wrong connecting your insurer. Please try again.',
    );
  });

  it('keeps the message as a key, so it follows a language switch', async () => {
    expect((await freshService()).canopyExitMessage('PROVIDER_ERROR')).toEqual({
      key: 'insurance.error.provider',
    });
  });
});
