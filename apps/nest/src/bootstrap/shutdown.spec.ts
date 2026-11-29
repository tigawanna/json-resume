import { drainAndClose, SHUTDOWN_DRAIN_MS } from './shutdown.js';

describe('drainAndClose', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('marks readiness immediately and waits before closing', async () => {
    vi.useFakeTimers();
    const markShuttingDown = vi.fn();
    const close = vi.fn(async () => undefined);
    const closing = drainAndClose({ markShuttingDown, close });

    expect(markShuttingDown).toHaveBeenCalledOnce();
    expect(close).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(SHUTDOWN_DRAIN_MS - 1);
    expect(close).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await closing;
    expect(close).toHaveBeenCalledOnce();
  });
});
