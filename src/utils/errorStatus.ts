/** The HTTP status a failure carries (V2CodeError, the SDK's errors), if any. */
export const statusOf = (err: unknown): number | undefined => {
  const { status } = (err ?? {}) as { status?: unknown };
  return typeof status === 'number' ? status : undefined;
};
