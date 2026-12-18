import { useEffect, useRef } from 'react';

/**
 * Focuses the heading of a step shown inside one screen, so the step
 * announces itself as a new screen does: FocusScreenHeading runs only when
 * uiState changes, and steps within a screen (the car delete flow's, or
 * Manage and the flow it opens) keep it. Returns the ref for an element
 * around the step (`display: contents`, so the layout doesn't change); its
 * `[data-screen-heading]` is focused when `step` changes, and on mount unless
 * `onMount` is false.
 */
export const useStepFocus = <T>(step: T, { onMount = true } = {}) => {
  const root = useRef<HTMLDivElement>(null);
  const shown = useRef(step);

  useEffect(() => {
    if (!onMount && shown.current === step) return;
    shown.current = step;
    root.current
      ?.querySelector<HTMLElement>('[data-screen-heading]')
      ?.focus({ preventScroll: true });
  }, [step, onMount]);

  return root;
};
