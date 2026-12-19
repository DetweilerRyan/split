// What a motion test of a sheet does and waits for on real motion: a finger's drag, which the
// browser scrolls the sheet for, and the end of the browser's own animated scrolling of what the
// sheet holds, which reduced motion doesn't stop. What works on simulated time too is in
// Sheet.testing.tsx.

import { cdp, type Locator } from 'vitest/browser';

/**
 * Resolves at the next `scrollend` of `scroller`, such as the sheet's content once a key has
 * scrolled it. Call it before the action that scrolls, so the end can't come first.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- elements are DOM nodes, which a readonly type can't describe.
export function scrollEndsOf(scroller: Element): Promise<void> {
  return new Promise((resolve) => {
    scroller.addEventListener('scrollend', () => resolve(), { once: true });
  });
}

/**
 * Sends one touch event through the browser's own input, at `timestamp` seconds since the epoch. It
 * doesn't wait for the page to handle it: once the browser scrolls for a drag, the page gets no more
 * of its touches. So it's only for `drag`, which the browser answers, not the page's listeners.
 */
async function touch(
  type: 'touchStart' | 'touchMove' | 'touchEnd',
  point: { readonly x: number; readonly y: number } | undefined,
  timestamp: number,
) {
  await cdp().send('Input.dispatchTouchEvent', {
    type,
    touchPoints: point === undefined ? [] : [point],
    timestamp,
  });
}

/** Now, in seconds since the epoch, as CDP takes a touch's time. */
function now() {
  return (performance.timeOrigin + performance.now()) / 1000;
}

/** The middle of what `locator` finds, where it is now. */
function middle(locator: Locator) {
  const box = locator.element().getBoundingClientRect();
  return { x: Math.round(box.left + box.width / 2), y: Math.round(box.top + box.height / 2) };
}

/**
 * Touches the middle of `from`, drags the finger down the screen by `distance` pixels, or up it
 * for a negative one, over `milliseconds`, and lifts it. The browser's own scrolling handles the
 * touches, as it would a person's. Each touch carries its time, so the browser reads the drag's
 * speed from them, not from when the busy test machine gets round to sending them. It resolves once
 * the browser has taken the touches, so wait for what the drag does, as for the sheet to keep still.
 */
export async function drag(from: Locator, distance: number, milliseconds = 100) {
  const { x, y } = middle(from);
  const steps = 10;
  const start = now();
  function at(step: number) {
    return start + (milliseconds * step) / steps / 1000;
  }
  await touch('touchStart', { x, y }, at(0));
  for (let step = 1; step <= steps; step += 1) {
    await touch('touchMove', { x, y: y + Math.round((distance * step) / steps) }, at(step));
  }
  // Lifted where it stopped, a moment later, so the drag ends at rest rather than mid-flick.
  await touch('touchEnd', undefined, at(steps + 1));
}
