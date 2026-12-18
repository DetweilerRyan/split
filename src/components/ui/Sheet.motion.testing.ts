// What a motion test of a sheet waits for on real motion: the end of the browser's own animated
// scrolling of what the sheet holds, which reduced motion doesn't stop. What works on simulated
// time too is in Sheet.testing.tsx.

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
