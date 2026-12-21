// The person's own scroll, for the tap guard and its `followOwnPageScroll`
// (../tapGuard.readme.md): a scroll of what they steered, by wheel, touch or key, which moves
// nothing they didn't expect. Any other scroll, such as a sheet rising or the app scrolling
// itself, moves what it scrolls. ../tapGuard.meta.md says why.

import { CONTROL } from './controls';

/** What the guard tells the time by: a monotonic clock, real or a test's fake. */
export type Clock = { readonly now: () => number };

/** Something the person scrolls, and when. */
type Steer = { readonly at: number; readonly scroller: Element };

/** The keys that scroll what has focus. */
const SCROLL_KEYS: ReadonlySet<string> = new Set([
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'PageUp',
  'PageDown',
  'Home',
  'End',
  ' ',
]);

/**
 * Follows the person's own scroll on `page`. A scroll is theirs when it scrolls what they steered
 * within `stopsMs` before, or carries on such a scroll, as a flick's momentum does. Calls `scrolled`
 * at every scroll, with what it scrolled if it was theirs, or `null`.
 */
export function followOwnScroll(
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the page it watches, a DOM document.
  page: Document,
  clock: Clock,
  stopsMs: number,
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- what it scrolled, a DOM element.
  scrolled: (own: Element | null) => void,
) {
  let steered: Steer | null = null;
  let own: Steer | null = null;

  function steer(target: EventTarget | null) {
    if (target instanceof Element) steered = { at: clock.now(), scroller: scrollerOf(target) };
  }

  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a DOM event.
  function wheeled(event: WheelEvent) {
    steer(event.target);
  }

  // The browser takes a touch over for a pan with a `pointercancel`. A finger's mere move, as in a
  // tap, scrolls nothing.
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a DOM event.
  function panned(event: PointerEvent) {
    if (event.pointerType === 'touch') steer(event.target);
  }

  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a DOM event.
  function keyed(event: KeyboardEvent) {
    if (!event.defaultPrevented && keyScrolls(event)) steer(event.target);
  }

  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a DOM event.
  function scroll(event: Event) {
    const now = clock.now();
    const target = event.target instanceof Element ? event.target : pageScroller(page);
    const moved = ownScrolled({ steered, own }, target, now, stopsMs);
    if (moved !== null) own = { at: now, scroller: moved };
    scrolled(moved);
  }

  const listening = { capture: true, passive: true } as const;
  page.addEventListener('scroll', scroll, listening);
  page.addEventListener('wheel', wheeled, listening);
  page.addEventListener('pointercancel', panned, listening);
  // After the page's own handlers, so one that handles the key has said so.
  page.addEventListener('keydown', keyed);
  return {
    /** What the person's own scroll still moves at `now`, or `null`. */
    scrollerAt(now: number): Element | null {
      return own !== null && now - own.at < stopsMs ? own.scroller : null;
    },
    /**
     * Ends the person's own scroll, as once it has ended, so a scroll after it carries nothing on.
     * A scroll soon after what they steer is still theirs.
     */
    forget() {
      own = null;
    },
    stop() {
      page.removeEventListener('scroll', scroll, listening);
      page.removeEventListener('wheel', wheeled, listening);
      page.removeEventListener('pointercancel', panned, listening);
      page.removeEventListener('keydown', keyed);
    },
  };
}

/**
 * `target`, if its scroll at `now` is the person's own: of what they `steered`, or carrying on
 * their `own` scroll, within `stopsMs` before. Otherwise `null`.
 */
function ownScrolled(
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- what the person scrolled, DOM elements.
  { steered, own }: { readonly steered: Steer | null; readonly own: Steer | null },
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a DOM element.
  target: Element,
  now: number,
  stopsMs: number,
): Element | null {
  return holds(steered, target, now, stopsMs) || holds(own, target, now, stopsMs) ? target : null;
}

/**
 * Whether `steer`, within `stopsMs` before `now`, is a scroll of `target` itself. Not of what's
 * inside it: the page holds every sheet, and a sheet rising as the page scrolls is no scroll of
 * the person's.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a DOM element.
function holds(steer: Steer | null, target: Element, now: number, stopsMs: number): boolean {
  return steer !== null && now - steer.at < stopsMs && steer.scroller === target;
}

/**
 * Whether `event`'s key scrolls: not in a field, which takes it, and Space not on a control, which
 * it presses.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a DOM event.
function keyScrolls({ key, target }: KeyboardEvent): boolean {
  if (!SCROLL_KEYS.has(key) || !(target instanceof Element)) return false;
  if (target.closest('input, textarea, select, [contenteditable]') !== null) return false;
  return key !== ' ' || target.closest(CONTROL) === null;
}

/** What scrolls when the person steers at `element`: its nearest ancestor that can, or the page. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a DOM element.
function scrollerOf(element: Element): Element {
  for (let at: Element | null = element; at !== null; at = at.parentElement) {
    if (scrolls(at)) return at;
  }
  return pageScroller(element.ownerDocument);
}

/** Whether `element` scrolls: its overflow lets it, and its content overflows it. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a DOM element.
function scrolls(element: Element): boolean {
  const style = element.ownerDocument.defaultView?.getComputedStyle(element);
  if (style === undefined) return false;
  return (
    (overflows(style.overflowY) && element.scrollHeight > element.clientHeight) ||
    (overflows(style.overflowX) && element.scrollWidth > element.clientWidth)
  );
}

/** Whether an `overflow` lets an element scroll. */
function overflows(overflow: string): boolean {
  return overflow === 'auto' || overflow === 'scroll';
}

/** What scrolls the page itself. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the page.
export function pageScroller(page: Document): Element {
  return page.scrollingElement ?? page.documentElement;
}
