// What a motion test of a list `usePeopleInPlace` lays out waits for on real time: a window long
// enough for the list's animations to play, and the end of the browser's own animated scrolling.
// What works on simulated time too is in usePeopleInPlace.testing.ts.

import { userEvent } from 'vitest/browser';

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
