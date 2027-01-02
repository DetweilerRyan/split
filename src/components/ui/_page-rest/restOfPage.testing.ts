// A page followed by restOfPage.ts alone, on a clock the test moves, for its example and property
// tests.

import { fakeScheduler } from '@/utils/scheduler.testing';

import { type PageEvent, followRest } from './restOfPage';

/** A page nothing is happening on, in a browser that says when a scroll ends unless told not. */
export function stillPage({
  scrollEndSaid = true,
}: { readonly scrollEndSaid?: boolean | undefined } = {}) {
  const clock = fakeScheduler();
  const heard: boolean[] = [];
  const rest = followRest(clock, { scrollEndSaid, changed: () => heard.push(rest.atRest()) });
  return {
    /** What happens on the page, in order. */
    happens: (...events: readonly PageEvent[]) => events.forEach(rest.happens),
    /** Lets `ms` pass. */
    passes: (ms: number) => clock.advance(ms),
    atRest: rest.atRest,
    stop: () => rest.stop(),
    /** Each answer the page's follower heard, in turn. */
    heard: (): readonly boolean[] => heard,
    /** How many waits are still to end. */
    waiting: () => clock.pending(),
  };
}
