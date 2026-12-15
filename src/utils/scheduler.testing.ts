import { type Scheduler, timerDelay } from './scheduler';

/**
 * A scheduler whose time stands still until `advance` moves it on by hand, running each function
 * that falls due, in the order they fall due. `pending` counts those not yet run or cancelled. Its
 * `after` refuses a delay the real scheduler's refuses, and `advance` may move it by a fraction, as
 * a real monotonic clock does.
 */
export function fakeScheduler() {
  let time = 0;
  let made = 0;
  const waiting = new Map<number, { readonly at: number; readonly done: () => void }>();

  /** The function due soonest by `until`, if any, with the id it waits under. */
  function nextDue(until: number) {
    let soonest: [number, { readonly at: number; readonly done: () => void }] | undefined;
    for (const entry of waiting) {
      if (entry[1].at <= until && (soonest === undefined || entry[1].at < soonest[1].at)) {
        soonest = entry;
      }
    }
    return soonest;
  }

  const scheduler: Scheduler = {
    now: () => time,
    after(ms, done) {
      const id = ++made;
      waiting.set(id, { at: time + timerDelay(ms), done });
      return () => {
        waiting.delete(id);
      };
    },
  };

  return {
    ...scheduler,
    pending: () => waiting.size,
    /** Moves the time on by `ms`, running each function that falls due on the way. */
    advance(ms: number) {
      const until = time + ms;
      for (let due = nextDue(until); due !== undefined; due = nextDue(until)) {
        const [id, { at, done }] = due;
        waiting.delete(id);
        time = at;
        done();
      }
      time = until;
    },
  };
}

/**
 * The page's own animation frames, for a story, which can't name `window` itself. A test passes
 * `window`.
 */
export function pageFrames(): Pick<Window, 'requestAnimationFrame' | 'cancelAnimationFrame'> {
  return window;
}
