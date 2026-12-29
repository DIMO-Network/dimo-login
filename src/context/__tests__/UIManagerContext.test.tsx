import { act, renderHook } from '@testing-library/react';

import { UiStates } from '../../enums';
import { UIManagerProvider, useUIManager } from '../UIManagerContext';

const manager = () => {
  const { result } = renderHook(() => useUIManager(), { wrapper: UIManagerProvider });
  const go = (...args: Parameters<typeof result.current.setUiState>) =>
    act(() => result.current.setUiState(...args));
  return { result, go };
};

describe('the Back history', () => {
  it('goes back a screen at a time', () => {
    const { result, go } = manager();
    go(UiStates.PHONE_INPUT);
    go(UiStates.PHONE_CODE, { setBack: true });
    go(UiStates.PHONE_EMAIL, { setBack: true, removeCurrent: true });
    go(UiStates.OTP_INPUT, { setBack: true });
    act(() => result.current.goBack());
    expect(result.current.uiState).toBe(UiStates.PHONE_EMAIL);
    act(() => result.current.goBack());
    expect(result.current.uiState).toBe(UiStates.PHONE_INPUT);
  });

  // A sign-up whose code was refused goes back to the code screen for a new one.
  it('holds a screen returned to once, so Back never leads to no screen at all', () => {
    const { result, go } = manager();
    go(UiStates.OTP_INPUT);
    go(UiStates.PASSKEY_GENERATOR, { setBack: true });
    go(UiStates.OTP_INPUT, { setBack: true, removeCurrent: true });
    // The shell shows Back only past the first screen.
    expect(result.current.prevUiStates).toEqual([UiStates.OTP_INPUT]);
  });
});
