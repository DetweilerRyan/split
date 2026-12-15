import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { createScheduler, MAX_DELAY_MS } from './scheduler';

/**
 * A platform whose timers record each function and delay they're given, in `set`. It records them
 * in a plain array, not with `vi.fn`, whose every call Vitest keeps, which a soak's millions of runs
 * would run out of memory holding.
 */
function fakePlatform() {
  const set: [() => void, number][] = [];
  return {
    set,
    setTimeout: (handler: () => void, ms: number) => set.push([handler, ms]),
    clearTimeout: (_id: number) => undefined,
    performance: { now: () => 0 },
  };
}

/** A function to run later, which does nothing. */
function done() {
  return undefined;
}

/** A whole delay from 0 to the limit, with the two ends as often as any other. */
const acceptedDelay = fc.oneof(
  fc.constantFrom(0, MAX_DELAY_MS),
  fc.integer({ min: 0, max: MAX_DELAY_MS }),
);

/** A fraction of a millisecond that a double holds exactly, added to any delay up to the limit. */
const fraction = fc.integer({ min: 1, max: 1023 }).map((n) => n / 1024);

/**
 * Every kind of number no timer keeps: just past either end, past the limit, beyond the safe
 * integers or infinite, negative, a whole number and a fraction, or NaN.
 */
const refusedDelay = fc.oneof(
  fc.constantFrom(MAX_DELAY_MS + 1, -1),
  fc.integer({ min: MAX_DELAY_MS + 1, max: Number.MAX_SAFE_INTEGER }),
  fc.double({ min: 2 ** 53, noNaN: true }),
  fc.integer({ min: Number.MIN_SAFE_INTEGER, max: -1 }),
  fc.double({ max: -(2 ** 53), noNaN: true }),
  fc
    .tuple(fc.integer({ min: 0, max: MAX_DELAY_MS - 1 }), fraction, fc.boolean())
    .map(([whole, part, negative]) => (negative ? -(whole + part) : whole + part)),
  fc.constant(Number.NaN),
);

describe('createScheduler', () => {
  it("passes every whole delay from 0 to the limit to the platform's timer unchanged", () => {
    fc.assert(
      fc.property(acceptedDelay, (ms) => {
        const platform = fakePlatform();

        createScheduler(platform).after(ms, done);

        expect(platform.set).toEqual([[done, ms]]);
      }),
    );
  });

  it('refuses any other delay with a RangeError, and sets no timer', () => {
    fc.assert(
      fc.property(refusedDelay, (ms) => {
        const platform = fakePlatform();

        expect(() => createScheduler(platform).after(ms, done)).toThrow(RangeError);
        expect(platform.set).toEqual([]);
      }),
    );
  });
});
