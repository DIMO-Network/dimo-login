import { useEffect } from 'react';

/**
 * Focuses the heading of each step of a screen that has several, as
 * FocusScreenHeading does for a new screen, so the step announces itself.
 */
export const useStepHeading = (step: string) => {
  useEffect(() => {
    document
      .querySelector<HTMLElement>('main [data-screen-heading]')
      ?.focus({ preventScroll: true });
  }, [step]);
};
