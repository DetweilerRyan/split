// SPIKE (#442), not for merge: "settled since" from events alone, with no positions read. Kept to
// compare with tapReadiness.ts: it misses a control that moves because something beside it changed.

import { type Clock, type Readiness } from './tapGuard';
import { viewTransitionPlays } from './tapReadiness';

/**
 * When each control on `page` may take a tap, from what it hears: `holdMs` after the last scroll of
 * a scroller it's in (or `scrollend`), after it or an ancestor was added to the page, or after an
 * animation on it or an ancestor ended; never while one plays, or a view transition does.
 */
export function eventReadiness(
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the page it watches.
  page: Document,
  clock: Clock,
  { holdMs = 500 }: { readonly holdMs?: number } = {},
): Readiness {
  // When each element last scrolled, was added, or finished animating.
  const changedAt = new WeakMap<Node, number>();
  let transitionEndedAt = -Infinity;
  let transitioning = false;

  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a DOM event.
  function stamp(event: Event) {
    if (event.target instanceof Node) changedAt.set(event.target, clock.now());
  }
  const observer = new MutationObserver((records) => {
    const now = clock.now();
    for (const record of records) record.addedNodes.forEach((node) => changedAt.set(node, now));
    // A view transition's end has no event; note it on the next change, or at touch-down.
    noteTransition();
  });
  observer.observe(page.documentElement, { subtree: true, childList: true });
  function noteTransition() {
    const now = viewTransitionPlays(page);
    if (transitioning && !now) transitionEndedAt = clock.now();
    transitioning = now;
  }
  const types = ['scroll', 'scrollend', 'animationend', 'transitionend'];
  const options = { capture: true, passive: true } as const;
  types.forEach((type) => page.addEventListener(type, stamp, options));
  // The page's own scroll is the document's, not an element's.
  function pageScrolled() {
    changedAt.set(page.documentElement, clock.now());
  }
  page.addEventListener('scroll', pageScrolled, { passive: true });

  return {
    // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a DOM element.
    readyAt(control) {
      noteTransition();
      if (transitioning) return Infinity;
      if (
        control.getAnimations({ subtree: false }).some(({ playState }) => playState === 'running')
      ) {
        return Infinity;
      }
      let latest = transitionEndedAt;
      for (let node: Node | null = control; node !== null; node = node.parentNode) {
        latest = Math.max(latest, changedAt.get(node) ?? -Infinity);
      }
      return latest + holdMs;
    },
    stop() {
      observer.disconnect();
      types.forEach((type) => page.removeEventListener(type, stamp, options));
      page.removeEventListener('scroll', pageScrolled);
    },
  };
}
