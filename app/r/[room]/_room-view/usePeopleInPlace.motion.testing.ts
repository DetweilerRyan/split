// What a motion test of a list `usePeopleInPlace` lays out waits for on real time: a window long
// enough for the list's animations to play, and the end of the browser's own animated scrolling,
// held off for as long as a test needs. What works on simulated time too is in
// usePeopleInPlace.testing.ts.

import { expect, onTestFinished } from 'vitest';
import { userEvent } from 'vitest/browser';

import { scrollStarts } from './usePeopleInPlace.testing';

/** Long enough for any of the list's animations to start and finish. */
export const SETTLES_MS = 600;

/** When the page's next scroll ends, on `performance.now()`'s clock. */
export function scrollEnds(): Promise<number> {
  return new Promise((resolve) => {
    document.addEventListener('scrollend', () => resolve(performance.now()), { once: true });
  });
}

/**
 * Scrolls the page down by `by` pixels with the mouse wheel, through the browser's own input, and
 * resolves once the scroll ends. The wheel stands in for a finger, which only Chromium can send,
 * so the tests that use it run in WebKit too. It isn't a finger's scroll: in Chromium the page
 * moves the whole way in one `scroll` event, and `scrollend` follows about 106 ms later.
 */
export async function scrollDown(by: number) {
  const ended = scrollEnds();
  await userEvent.wheel(document.body, { delta: { y: by } });
  await ended;
}

/**
 * Scrolls the page down by `by` pixels at once, from inside the page, and holds the scroll there
 * for as long as the test needs: the page counts as still scrolling, however long a busy machine
 * takes over what the test does meanwhile. In Chromium, a wheel's scroll can end before a round
 * trip to the browser does. It keeps that scroll's `scrollend` from the page, which would take it
 * for the scroll's end, until `letGo`.
 */
export function holdTheScroll(by: number) {
  let endHeld = false;
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a DOM event.
  function ended(event: Event) {
    event.stopPropagation();
    endHeld = true;
  }
  function stop() {
    window.removeEventListener('scrollend', ended, true);
  }
  // On the window, on its way down, so before the page hears it.
  window.addEventListener('scrollend', ended, true);
  onTestFinished(stop);
  const started = scrollStarts();
  window.scrollBy({ top: by, behavior: 'instant' });

  return {
    /**
     * Resolves once the scroll is held: the page has seen it start, and the browser has ended it,
     * so no end of it can reach the page after `letGo`.
     */
    async held(): Promise<void> {
      await started;
      await expect
        .poll(() => endHeld, { message: 'The held scroll never ended, so it was never held.' })
        .toBe(true);
    },
    /**
     * Scrolls the page on by `further` pixels with the wheel, as `scrollDown` does, and resolves
     * once that scroll ends, the first end the page hears, with when it did, on
     * `performance.now()`'s clock.
     */
    async letGo(further: number): Promise<number> {
      stop();
      const ends = scrollEnds();
      await userEvent.wheel(document.body, { delta: { y: further } });
      return ends;
    },
  };
}
