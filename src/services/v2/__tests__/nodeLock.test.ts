import { LOCK_WAIT_MS, withCarLock } from '../nodeLock';

const gate = () => {
  let open!: () => void;
  const opened = new Promise<void>((resolve) => (open = resolve));
  return { opened, open };
};

it('runs one at a time under a name, in order, and others beside it', async () => {
  const [first, log] = [gate(), [] as string[]];
  const one = withCarLock('car', async () => {
    log.push('one');
    await first.opened;
    log.push('one done');
  });
  const two = withCarLock('car', async () => void log.push('two'));
  await withCarLock('other', async () => void log.push('other'));
  expect(log).toEqual(['one', 'other']);
  first.open();
  await Promise.all([one, two]);
  expect(log).toEqual(['one', 'other', 'one done', 'two']);
});

it('lets go after a failure, and passes it on', async () => {
  await expect(withCarLock('car', () => Promise.reject(new Error('x')))).rejects.toThrow(
    'x',
  );
  expect(await withCarLock('car', async () => 1)).toBe(1);
});

it('says when another tab has it, and only then', async () => {
  const [held, onHeld] = [gate(), vi.fn()];
  await withCarLock('car', async () => undefined, { onHeld });
  expect(onHeld).not.toHaveBeenCalled();
  void withCarLock('car', () => held.opened);
  const waiting = withCarLock('car', async () => 'mine', { onHeld });
  await vi.waitFor(() => expect(onHeld).toHaveBeenCalledTimes(1));
  held.open();
  expect(await waiting).toBe('mine');
});

it('gives up on a tab that never lets go, without running', async () => {
  vi.useFakeTimers();
  try {
    const run = vi.fn();
    void withCarLock('car', () => new Promise(() => {}));
    const waiting = withCarLock('car', run).catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync(LOCK_WAIT_MS);
    expect(await waiting).toMatchObject({ name: 'CarLockError', reason: 'busy' });
    expect(run).not.toHaveBeenCalled();
  } finally {
    vi.useRealTimers();
  }
});

it('without Web Locks refuses, or queues in the page for what only takes away', async () => {
  const locks = Object.getOwnPropertyDescriptor(navigator, 'locks')!;
  Object.defineProperty(navigator, 'locks', { configurable: true, value: undefined });
  try {
    await expect(withCarLock('car', async () => 1)).rejects.toMatchObject({
      reason: 'unsupported',
    });
    const [first, log] = [gate(), [] as number[]];
    const page = { withoutLocks: 'page' } as const;
    const one = withCarLock(
      'car',
      async () => {
        await first.opened;
        log.push(1);
        throw new Error('x');
      },
      page,
    );
    const two = withCarLock('car', async () => void log.push(2), page);
    first.open();
    await expect(one).rejects.toThrow('x');
    await two;
    expect(log).toEqual([1, 2]);
  } finally {
    Object.defineProperty(navigator, 'locks', locks);
  }
});
