// Whether the page is at rest, so what's on it may move. A composition root calls `createPageRest`
// with its `document` and scheduler, and provides what it makes through `PageRestContext`.
// README.md beside it says what counts as at rest, and how to use it.

import { createContext, use, useSyncExternalStore } from 'react';

import { COVER } from '@/components/ui/page-layer/pageLayer';

import { type PageEvent, type Waits, followRest } from './internal/restOfPage';

/** Says whether the page is at rest: nobody touches or scrolls it, and no sheet covers it. */
export type PageRest = {
  /** Calls `changed` each time the answer changes. Returns a function that stops. */
  readonly subscribe: (changed: () => void) => () => void;
  /** Whether the page is at rest now. It's taken to be until something subscribes. */
  readonly atRest: () => boolean;
};

/** What it uses of the page, which its document gives. */
export type RestingPage = {
  readonly documentElement: Element;
  readonly querySelector: (selectors: string) => Element | null;
  readonly addEventListener: Document['addEventListener'];
};

/**
 * Says whether `page` is at rest, timed by `waits`. It listens to the page only while something
 * subscribes.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the page holds a DOM element, which a readonly type can't describe.
export function createPageRest(page: RestingPage, waits: Waits): PageRest {
  const subscribers = new Set<() => void>();
  let following: ReturnType<typeof start> | null = null;

  function start() {
    const rest = followRest(waits, {
      scrollEndSaid: 'onscrollend' in page,
      changed: () => subscribers.forEach((changed) => changed()),
    });
    const stops = [followHands, followScrolls, followCovers].map((follow) =>
      follow(page, rest.happens),
    );
    return {
      atRest: rest.atRest,
      stop() {
        stops.forEach((stop) => stop());
        rest.stop();
      },
    };
  }

  return {
    subscribe(changed) {
      following ??= start();
      subscribers.add(changed);
      return () => {
        subscribers.delete(changed);
        if (subscribers.size > 0) return;
        following?.stop();
        following = null;
      };
    },
    atRest: () => following?.atRest() ?? true,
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
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the page holds a DOM element, which a readonly type can't describe.
function followHands(page: RestingPage, tell: Tell): () => void {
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
 * Tells each time the page itself scrolls, and as the browser says it ended, if it does. It measures
 * nothing: in WebKit, laying the page out while it sends a `scroll` event turns its scroll anchoring
 * off (#416).
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the page holds a DOM element, which a readonly type can't describe.
function followScrolls(page: RestingPage, tell: Tell): () => void {
  const until = new AbortController();
  // Not in the capture phase, so a scroll of something inside the page isn't heard.
  const listening = { passive: true, signal: until.signal } as const;
  page.addEventListener('scroll', () => tell({ kind: 'scrolled' }), listening);
  page.addEventListener('scrollend', () => tell({ kind: 'scrollEnded' }), listening);
  return () => until.abort();
}

/** Tells as a layer comes over the page, and once none covers it. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the page holds a DOM element, which a readonly type can't describe.
function followCovers(page: RestingPage, tell: Tell): () => void {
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

/**
 * Whether the page is at rest, as the nearest `PageRestContext` says. Throws when no root provides
 * one. A page the server renders is at rest.
 */
export function usePageRest(): boolean {
  const pageRest = use(PageRestContext);
  if (pageRest === null) {
    throw new Error(
      "No PageRestContext provider told this component whether the page is at rest. Provide one from the composition root, such as RoomView.root.tsx, or a test's fake.",
    );
  }
  return useSyncExternalStore(pageRest.subscribe, pageRest.atRest, () => true);
}
