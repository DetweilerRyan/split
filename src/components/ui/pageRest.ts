// Whether the page is at rest, so what's on it may move: AnimatedList.readme.md says how a list
// uses it. A composition root calls `createPageRest` with its `document` and scheduler, and
// provides what it makes through `PageRestContext`.

import { createContext, use } from 'react';

import { type PageEvent, isAtRest, pageAfter, stillPage } from './_animated-list/whenToShow';

/** Says whether the page is at rest: nobody touches or scrolls it, and no sheet covers it. */
export type PageRest = {
  /**
   * Calls `tell` with whether the page is at rest, now and each time that changes. Returns a
   * function that stops.
   */
  readonly follow: (tell: (atRest: boolean) => void) => () => void;
};

/** What times the waits for what a browser doesn't say. */
type Waits = {
  /** Calls `done` after `ms` whole milliseconds. Returns a function that cancels it. */
  readonly after: (ms: number, done: () => void) => () => void;
};

/**
 * How long to wait for what may not come: a tap's click after the last finger lifts, or, on a
 * browser without `scrollend`, such as Safari before 26.2, a scroll's next `scroll` event. It's
 * long enough for a flick's momentum to start or to draw its next frame.
 */
const NOTHING_CAME_MS = 150;

/**
 * Says whether `page` is at rest, timed by `waits`. It listens to the page only while something
 * follows it.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the page is a DOM document, which a readonly type can't describe.
export function createPageRest(page: Document, waits: Waits): PageRest {
  const followers = new Set<(atRest: boolean) => void>();
  let now = stillPage;
  let stop: (() => void) | null = null;

  function start() {
    const tap = waitFor(waits, NOTHING_CAME_MS, () => happened({ kind: 'tapLanded' }));
    // In a task of its own, not in the event's: React renders what an event such as a touch changes
    // at once, and that skips a view transition it's still preparing.
    const telling = waitFor(waits, 0, () => followers.forEach((tell) => tell(isAtRest(now))));
    function happened(event: PageEvent) {
      const before = now;
      now = pageAfter(before, event);
      if (now.tapLanding && !before.tapLanding) tap.start();
      if (isAtRest(now) !== isAtRest(before)) telling.start();
    }
    const stops = [followHands, followScrolls, followCovers].map((follow) =>
      follow(page, happened, waits),
    );
    return () => {
      stops.forEach((each) => each());
      tap.cancel();
      telling.cancel();
      now = stillPage;
    };
  }

  return {
    follow(tell) {
      followers.add(tell);
      stop ??= start();
      tell(isAtRest(now));
      return () => {
        followers.delete(tell);
        if (followers.size > 0) return;
        stop?.();
        stop = null;
      };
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

/** Tells what follows the page what happened. */
type Tell = (event: PageEvent) => void;

/** The events a finger lifts with. */
const LIFTS = ['touchend', 'touchcancel'] as const;

/** What a pointer's event says of a press. */
type Press = Readonly<Pick<PointerEvent, 'pointerId' | 'pointerType' | 'button' | 'buttons'>>;

/**
 * Tells of each finger, pen and mouse as it goes down and lifts, and of each click. The browser
 * says `pointercancel` as it takes a finger over to scroll, while it's still down, so fingers are
 * counted from touch events. A pen may send none (#512), and nor does a mouse, so they're told from
 * pointer events: a pen taken over to scroll sends nothing more, and its scroll says when it ends.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the page is a DOM document, which a readonly type can't describe.
function followHands(page: Document, tell: Tell): () => void {
  const until = new AbortController();
  const listening = { capture: true, passive: true, signal: until.signal } as const;
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a touch event's touches are a DOM list, which a readonly type can't describe.
  function counted({ touches }: TouchEvent) {
    tell({ kind: 'fingers', down: touches.length });
  }
  // A finger's touches go to what it went down on, even once that has left the page, as a row
  // removed as the list loads does, and then the page never hears it lift.
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a DOM node.
  function hearLiftsFrom(target: EventTarget | null) {
    LIFTS.forEach((lift) => target?.addEventListener(lift, lifted, { ...listening, once: true }));
  }
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a DOM event.
  function touched(event: TouchEvent) {
    counted(event);
    hearLiftsFrom(event.target);
  }
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a DOM event.
  function lifted(event: Event) {
    if (!(event instanceof TouchEvent)) return;
    counted(event);
    if (event.targetTouches.length > 0) hearLiftsFrom(event.target);
  }
  function pressed({ pointerId, pointerType, button }: Press) {
    if (pointerType !== 'touch' && button === 0) tell({ kind: 'pressed', pointer: pointerId });
  }
  function letGo({ pointerId }: Press) {
    tell({ kind: 'letGo', pointer: pointerId });
  }
  // A mouse let go where the page couldn't hear it, as over a menu of the browser's own.
  function moved(press: Press) {
    if (press.buttons === 0) letGo(press);
  }
  page.addEventListener('touchstart', touched, listening);
  LIFTS.forEach((lift) => page.addEventListener(lift, counted, listening));
  page.addEventListener('pointerdown', pressed, listening);
  page.addEventListener('pointerup', letGo, listening);
  page.addEventListener('pointercancel', letGo, listening);
  page.addEventListener('pointermove', moved, listening);
  page.addEventListener('click', () => tell({ kind: 'tapLanded' }), listening);
  return () => until.abort();
}

/**
 * Tells as the page itself starts to scroll, and once it ends. It measures nothing: in WebKit,
 * laying the page out while it sends a `scroll` event turns its scroll anchoring off (#416).
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the page is a DOM document, which a readonly type can't describe.
function followScrolls(page: Document, tell: Tell, waits: Waits): () => void {
  const until = new AbortController();
  const next = waitFor(waits, NOTHING_CAME_MS, ended);
  const saysWhenItEnds = 'onscrollend' in page;
  function ended() {
    tell({ kind: 'scrollEnded' });
  }
  function scrolled() {
    tell({ kind: 'scrolled' });
    if (!saysWhenItEnds) next.start();
  }
  // Not in the capture phase, so a scroll of something inside the page isn't heard.
  page.addEventListener('scroll', scrolled, { passive: true, signal: until.signal });
  if (saysWhenItEnds) page.addEventListener('scrollend', ended, { signal: until.signal });
  return () => {
    until.abort();
    next.cancel();
  };
}

/**
 * What covers the page: the marker a layer carries for the tap guard, as tapGuard.readme.md says. A
 * `Sheet` has it from when it opens until it has slid away and its caller takes it off the page.
 */
const COVER = '[data-tap-layer="cover"]';

/** Tells as a layer comes over the page, and once none covers it. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the page is a DOM document, which a readonly type can't describe.
function followCovers(page: Document, tell: Tell): () => void {
  function look() {
    tell({ kind: page.querySelector(COVER) === null ? 'uncovered' : 'covered' });
  }
  const changes = new MutationObserver(look);
  changes.observe(page.documentElement, { childList: true, subtree: true });
  look();
  return () => changes.disconnect();
}

/**
 * Whether the page is at rest, which a composition root provides. It has no working default: a list
 * that took the page to be at rest would move a row under a finger, so `usePageRest` throws without
 * a provider.
 */
export const PageRestContext = createContext<PageRest | null>(null);

/** The page's rest, from the nearest `PageRestContext`. Throws when no root provides one. */
export function usePageRest(): PageRest {
  const pageRest = use(PageRestContext);
  if (pageRest === null) {
    throw new Error(
      "No PageRestContext provider told this component whether the page is at rest. Provide one from the composition root, such as RoomView.root.tsx, or a test's fake.",
    );
  }
  return pageRest;
}
