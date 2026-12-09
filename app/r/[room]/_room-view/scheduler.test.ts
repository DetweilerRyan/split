import { describe, expect, it, vi } from 'vitest';
import { createScheduler } from './scheduler';

/** A platform whose clock reads `time`, and whose timers hand out ids from 7 up. */
function fakePlatform(time = 1234.5) {
  let next = 7;
  return {
    setTimeout: vi.fn((_handler: () => void, _ms: number) => next++),
    clearTimeout: vi.fn((_id: number) => undefined),
    performance: { now: () => time },
  };
}

describe('createScheduler', () => {
  it("tells the time by the platform's monotonic clock", () => {
    expect(createScheduler(fakePlatform(1234.5)).now()).toBe(1234.5);
  });

  it("runs a function after a while through the platform's timer", () => {
    const platform = fakePlatform();
    const done = vi.fn();

    createScheduler(platform).after(5000, done);

    expect(platform.setTimeout).toHaveBeenCalledExactlyOnceWith(done, 5000);
    expect(platform.clearTimeout).not.toHaveBeenCalled();
  });

  it('cancels the timer it set, and only that one', () => {
    const platform = fakePlatform();
    const scheduler = createScheduler(platform);
    scheduler.after(1000, vi.fn());
    const cancel = scheduler.after(2000, vi.fn());

    cancel();

    expect(platform.clearTimeout).toHaveBeenCalledExactlyOnceWith(8);
  });
});
