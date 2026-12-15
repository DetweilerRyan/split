import { describe, expect, it, vi } from 'vitest';

import { createScheduler, MAX_DELAY_MS } from './scheduler';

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

  it('passes a delay of 0 and of the longest a timer keeps through unchanged', () => {
    const platform = fakePlatform();
    const scheduler = createScheduler(platform);

    scheduler.after(0, vi.fn());
    scheduler.after(MAX_DELAY_MS, vi.fn());

    expect(platform.setTimeout.mock.calls.map(([, ms]) => ms)).toEqual([0, 2_147_483_647]);
  });

  it.each([
    ['one past the longest a timer keeps', MAX_DELAY_MS + 1],
    ['a negative delay', -1],
    ['NaN', Number.NaN],
    ['Infinity', Number.POSITIVE_INFINITY],
    ['a fraction of a millisecond', 1.5],
  ])('refuses %s, and sets no timer', (_, ms) => {
    const platform = fakePlatform();

    expect(() => createScheduler(platform).after(ms, vi.fn())).toThrow(
      new RangeError(
        `A timer's delay must be a whole number of milliseconds from 0 to 2147483647, not "${ms}".`,
      ),
    );
    expect(platform.setTimeout).not.toHaveBeenCalled();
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
