import { render, act } from '@testing-library/react';
import { useParamsHandler } from '../useParamsHandler';
import type { AllParams } from '../../types';
import { setResponseMode } from '../../utils/messageHandler';

const mockUi = { setUiState: vi.fn(), setEntryState: vi.fn(), setAltTitle: vi.fn() };
vi.mock('../../context/UIManagerContext', () => ({
  useUIManager: () => mockUi,
}));
vi.mock('../../context/OraclesContext', () => ({
  useOracles: () => ({ setOnboardingEnabled: vi.fn() }),
}));
vi.mock('../../utils/messageHandler', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../utils/messageHandler')>()),
  setResponseMode: vi.fn(),
}));

// Probe component exposing the hook's current state and its apply function.
const setup = () => {
  let hook!: ReturnType<typeof useParamsHandler>;
  const Probe = () => {
    hook = useParamsHandler({} as AllParams);
    return null;
  };
  render(<Probe />);
  const apply = (config: Record<string, unknown>) =>
    act(() => hook.applyDevCredentialsConfig(config));
  return { apply, state: () => hook.devCredentialsState };
};

describe('prompt', () => {
  it('keeps an earlier valid value when a later one is invalid', () => {
    const { apply, state } = setup();
    apply({ prompt: 'login' });
    apply({ prompt: 'none' });
    expect(state().prompt).toBe('login');
  });

  it.each([[['login']], [{}]])('ignores non-string %j', (value) => {
    const { apply, state } = setup();
    apply({ prompt: 'login' });
    apply({ prompt: value });
    expect(state().prompt).toBe('login');
  });
});

describe('loginHint', () => {
  it('keeps an earlier valid value when a later one is invalid', () => {
    const { apply, state } = setup();
    apply({ loginHint: 'A@X.co' });
    apply({ loginHint: 'not an email' });
    expect(state().loginHint).toBe('a@x.co');
  });

  it('ignores a non-string value', () => {
    const { apply, state } = setup();
    apply({ loginHint: 'a@x.co' });
    apply({ loginHint: ['b@x.co'] });
    expect(state().loginHint).toBe('a@x.co');
  });
});

describe('responseMode', () => {
  it.each(['fragment', 'query'] as const)('accepts %s', (mode) => {
    const { apply, state } = setup();
    apply({ responseMode: mode });
    expect(state().responseMode).toBe(mode);
    expect(setResponseMode).toHaveBeenCalledWith(mode);
  });

  it.each(['form_post', 'Fragment ', '', ['fragment'], 1])(
    'drops %j, keeping an earlier valid value',
    (value) => {
      const { apply, state } = setup();
      apply({ responseMode: 'fragment' });
      apply({ responseMode: value });
      expect(state().responseMode).toBe('fragment');
      expect(setResponseMode).toHaveBeenCalledTimes(1);
    },
  );
});

describe('entryState=CONNECTED_APPS and PHONE_NUMBER', () => {
  it.each(['CONNECTED_APPS', 'PHONE_NUMBER'])('%s is accepted', (entryState) => {
    const { apply, state } = setup();
    apply({ entryState });
    expect(state().entryState).toBe(entryState);
    expect(mockUi.setEntryState).toHaveBeenCalledWith(entryState);
  });

  it('leaves other entry states alone', () => {
    const { apply, state } = setup();
    apply({ entryState: 'VEHICLE_MANAGER' });
    expect(state().entryState).toBe('VEHICLE_MANAGER');
  });
});

describe('screens only a sign-in leads to', () => {
  it.each([
    'PASSKEY_OFFER',
    'SIGNUP_RELAY_NOTICE',
    'APP_SIGN_IN',
    'PHONE_INPUT',
    'PHONE_CODE',
    'PHONE_EMAIL',
    'PHONE_ADD',
    'PHONE_FINISH',
  ])('drops entryState=%s, as an unknown state', (entryState) => {
    const { apply, state } = setup();
    apply({ entryState });
    expect(state().entryState).toBeUndefined();
    expect(mockUi.setUiState).not.toHaveBeenCalled();
    expect(mockUi.setEntryState).not.toHaveBeenCalled();
  });
});

describe('a v2 share request (grantee, abilities)', () => {
  it('keeps the grantee DID, trimmed', () => {
    const { apply, state } = setup();
    apply({ grantee: ' did:dimo:granteegranteegranteegra ' });
    expect(state().grantee).toBe('did:dimo:granteegranteegranteegra');
  });

  it.each([[['did:dimo:a', 'did:dimo:b']], [{}], [1]])(
    'ignores a grantee that is not one string (%j)',
    (value) => {
      const { apply, state } = setup();
      apply({ grantee: 'did:dimo:a' });
      apply({ grantee: value });
      expect(state().grantee).toBe('did:dimo:a');
    },
  );

  it('keeps the abilities as one comma-separated list', () => {
    const { apply, state } = setup();
    apply({ abilities: 'telemetry:read,raw:read' });
    expect(state().abilities).toBe('telemetry:read,raw:read');
  });

  it('joins a repeated abilities param', () => {
    const { apply, state } = setup();
    apply({ abilities: ['telemetry:read', 'raw:read'] });
    expect(state().abilities).toBe('telemetry:read,raw:read');
  });

  it('ignores abilities that are not strings', () => {
    const { apply, state } = setup();
    apply({ abilities: 'raw:read' });
    apply({ abilities: { raw: true } });
    apply({ abilities: ['raw:read', 1] });
    expect(state().abilities).toBe('raw:read');
  });
});

describe("an app DID's key thumbprint (jkt)", () => {
  const JKT = 'NzbLsXh8uDCcd-6MNwXF4W_7noWXFZAfHkxZsRGC9Xs';

  it('is kept as sent, for the credentials check to judge', () => {
    const { apply, state } = setup();
    apply({ jkt: JKT });
    expect(state().jkt).toBe(JKT);
    apply({ jkt: 'short' });
    expect(state().jkt).toBe('short');
  });

  it.each([[[JKT, JKT]], [{}], [1]])(
    'is kept as one the check refuses when it is not one string (%j)',
    (value) => {
      const { apply, state } = setup();
      apply({ jkt: value });
      expect(state().jkt).toBe('');
    },
  );
});
