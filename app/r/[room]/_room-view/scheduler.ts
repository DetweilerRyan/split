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
  /** Calls `done` after `ms` milliseconds. Returns a function that cancels it, if it hasn't run. */
  readonly after: (ms: number, done: () => void) => () => void;
};

/** A scheduler over `platform`'s timers and clock. */
export function createScheduler(platform: TimerPlatform): Scheduler {
  return {
    now: () => platform.performance.now(),
    after(ms, done) {
      const id = platform.setTimeout(done, ms);
      return () => platform.clearTimeout(id);
    },
  };
}
