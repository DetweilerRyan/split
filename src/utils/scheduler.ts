// The page's timers and monotonic clock. The room's composition root calls `createScheduler` with
// `window`, which keeps the timers bound to it, and a test passes a fake it advances by hand.

/** What `createScheduler` reads of the browser: its timers, and its monotonic clock. */
export type TimerPlatform = {
  readonly setTimeout: (handler: () => void, ms: number) => number;
  readonly clearTimeout: (id: number) => void;
  readonly performance: Pick<Performance, 'now'>;
};

/** Tells the time, and runs a function after a while. */
export type Scheduler = {
  /** The time in milliseconds on a monotonic clock, which only measures how long passed. */
  readonly now: () => number;
  /**
   * Calls `done` after `ms` milliseconds, a whole number from 0 to `MAX_DELAY_MS`. Returns a
   * function that cancels it, if it hasn't run.
   */
  readonly after: (ms: number, done: () => void) => () => void;
};

/**
 * The longest delay a timer keeps, in milliseconds: 2³¹ − 1, about 24.8 days.
 * - Browsers store it as a signed 32-bit integer, and MDN says a longer one "will cause an integer
 *   overflow", so the timer fires at once or after a short, wrong delay (setTimeout, "Maximum delay
 *   value": https://developer.mozilla.org/en-US/docs/Web/API/Window/setTimeout#maximum_delay_value).
 * - Node says "When `delay` is larger than `2147483647` or less than `1` or `NaN`, the `delay` will
 *   be set to `1`", with a TimeoutOverflowWarning (https://nodejs.org/api/timers.html#settimeoutcallback-delay-args).
 */
export const MAX_DELAY_MS = 2_147_483_647;

/**
 * `ms`, when it's a delay a timer keeps: a whole number of milliseconds from 0 to `MAX_DELAY_MS`.
 * Otherwise it throws a RangeError, so a delay no timer keeps fails loudly instead of firing early.
 * The fake scheduler checks its delays with it too.
 */
export function timerDelay(ms: number): number {
  if (!Number.isInteger(ms) || ms < 0 || ms > MAX_DELAY_MS) {
    throw new RangeError(
      `A timer's delay must be a whole number of milliseconds from 0 to ${MAX_DELAY_MS}, not "${ms}".`,
    );
  }
  return ms;
}

/** A scheduler over `platform`'s timers and clock. Its `after` takes only a `timerDelay`. */
export function createScheduler(platform: TimerPlatform): Scheduler {
  return {
    now: () => platform.performance.now(),
    after(ms, done) {
      const id = platform.setTimeout(done, timerDelay(ms));
      return () => platform.clearTimeout(id);
    },
  };
}
