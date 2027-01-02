// Whether a page is at rest: plain logic over what happens on it, on a clock it's given, with no DOM
// and no React. ../pageRest.ts tells it what happens on the real page.

/** What times the waits for what a browser may never say. */
export type Waits = {
  /** Calls `done` after `ms` whole milliseconds. Returns a function that cancels it. */
  readonly after: (ms: number, done: () => void) => () => void;
};

/**
 * How long after the last finger lifts its tap's click may come. A drag makes none, and the page
 * never hears one that something stopped.
 */
const TAP_LANDS_MS = 150;

/**
 * How long after its last `scroll` event a scroll has ended, whatever the browser says.
 *
 * - `unsaid`, on a browser without `scrollend`, such as Safari before 26.2: long enough for a
 *   flick's momentum to start or to draw its next frame.
 * - `said`, on one with it: a scroll sends its last `scroll` after its `scrollend`, or no
 *   `scrollend` at all, when the page changes under it, as when the page shortens or the room is
 *   hidden. It's well past any pause within a scroll, whose end the browser says itself.
 */
const SCROLL_ENDS_MS = { unsaid: 150, said: 1000 } as const;

/** What's on the page now that nothing may move under. */
type PageNow = {
  /** How many fingers are on the screen. */
  readonly fingers: number;
  /**
   * The pen or mouse pressed last, by its pointer's id, until it lifts. Only one is kept, so a pen
   * whose lift the page never hears is forgotten at the next press.
   */
  readonly pressed: number | null;
  /** Whether everything has lifted, but the tap it made may not have landed yet. */
  readonly tapLanding: boolean;
  readonly scrolling: boolean;
  /** Whether a layer, such as a sheet, covers the page. */
  readonly covered: boolean;
};

/** Something that happens on the page. */
export type PageEvent =
  /** A finger goes down or lifts, which leaves `down` of them on the screen. */
  | { readonly kind: 'fingers'; readonly down: number }
  /** A pen or a mouse, named by its pointer's id, is pressed, or lets go. */
  | { readonly kind: 'pressed' | 'letGo'; readonly pointer: number }
  /** The tap that the last finger, pen or mouse to lift made has landed, or none is coming. */
  | { readonly kind: 'tapLanded' }
  | { readonly kind: 'scrolled' | 'scrollEnded' }
  /** A layer comes over the page, or the last one goes. */
  | { readonly kind: 'covered' | 'uncovered' };

/** A page nothing is happening on. */
const stillPage: PageNow = {
  fingers: 0,
  pressed: null,
  tapLanding: false,
  scrolling: false,
  covered: false,
};

/** The page once `event` has happened on it. */
function pageAfter(page: PageNow, event: PageEvent): PageNow {
  switch (event.kind) {
    case 'fingers':
      return withHands(page, { fingers: event.down, pressed: page.pressed });
    case 'pressed':
      return withHands(page, { fingers: page.fingers, pressed: event.pointer });
    case 'letGo':
      return withHands(page, {
        fingers: page.fingers,
        pressed: page.pressed === event.pointer ? null : page.pressed,
      });
    case 'tapLanded':
      return { ...page, tapLanding: false };
    case 'scrolled':
      return { ...page, scrolling: true };
    case 'scrollEnded':
      return { ...page, scrolling: false };
    case 'covered':
      return { ...page, covered: true };
    case 'uncovered':
      return { ...page, covered: false };
  }
}

/** `page` with what presses it now, so a tap may land once the last of it has lifted. */
function withHands(page: PageNow, hands: Pick<PageNow, 'fingers' | 'pressed'>): PageNow {
  const next = { ...page, ...hands };
  if (isPressed(next)) return { ...next, tapLanding: false };
  return { ...next, tapLanding: isPressed(page) || page.tapLanding };
}

/** Whether a finger, a pen or a mouse presses the page. */
function isPressed({ fingers, pressed }: Pick<PageNow, 'fingers' | 'pressed'>): boolean {
  return fingers > 0 || pressed !== null;
}

/**
 * Whether the page is at rest, so what's on it may move: nothing presses it, no tap is landing, it
 * isn't scrolling, and nothing covers it.
 */
function isAtRest(page: PageNow): boolean {
  return !isPressed(page) && !page.tapLanding && !page.scrolling && !page.covered;
}

/**
 * Follows whether a page is at rest through what `happens` on it, from a page nothing is happening
 * on, and calls `changed` each time the answer changes. A tap or a scroll whose end never comes ends
 * by itself, timed by `waits`, so only what touches or covers the page can keep it from rest for
 * good. `scrollEndSaid` is whether the browser says when a scroll ends.
 */
export function followRest(
  waits: Waits,
  { scrollEndSaid, changed }: { readonly scrollEndSaid: boolean; readonly changed: () => void },
) {
  let now = stillPage;
  const scrollEndsMs = scrollEndSaid ? SCROLL_ENDS_MS.said : SCROLL_ENDS_MS.unsaid;
  const tap = waitFor(waits, TAP_LANDS_MS, () => happens({ kind: 'tapLanded' }));
  const scroll = waitFor(waits, scrollEndsMs, () => happens({ kind: 'scrollEnded' }));

  function happens(event: PageEvent) {
    const before = now;
    now = pageAfter(before, event);
    if (now.tapLanding && !before.tapLanding) tap.start();
    if (event.kind === 'scrolled') scroll.start();
    if (isAtRest(now) !== isAtRest(before)) changed();
  }

  return {
    happens,
    atRest: () => isAtRest(now),
    /** Cancels the waits, once nobody follows the page. */
    stop() {
      tap.cancel();
      scroll.cancel();
    },
  };
}

/** A wait of `ms` until `done`, which `start` starts again. */
function waitFor(waits: Waits, ms: number, done: () => void) {
  let cancel: (() => void) | undefined;
  return {
    start() {
      cancel?.();
      cancel = waits.after(ms, done);
    },
    cancel: () => cancel?.(),
  };
}
