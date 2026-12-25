/** Ends a sign-in the person has left (`left` aborted), before it goes any further. */
export const stopIfLeft = (left?: AbortSignal): void => {
  if (left?.aborted) throw new DOMException('The sign-in was left', 'AbortError');
};
