// When an `AnimatedList` shows a change to who's listed: plain logic over what happens on the page
// and what the list is given, with no DOM and no React. ../pageRest.ts tells it what happens on the
// page, and ../AnimatedList.tsx plays what's due.

/** What's on the page now that a row mustn't move under. */
export type PageNow = {
  /** How many fingers are on the screen. */
  readonly fingers: number;
  /** The pens and mice now pressed, by their pointers' ids. */
  readonly pressed: readonly number[];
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
export const stillPage: PageNow = {
  fingers: 0,
  pressed: [],
  tapLanding: false,
  scrolling: false,
  covered: false,
};

/** The page once `event` has happened on it. */
export function pageAfter(page: PageNow, event: PageEvent): PageNow {
  switch (event.kind) {
    case 'fingers':
      return withHands(page, { fingers: event.down, pressed: page.pressed });
    case 'pressed':
      return withHands(page, {
        fingers: page.fingers,
        pressed: [...page.pressed.filter((pointer) => pointer !== event.pointer), event.pointer],
      });
    case 'letGo':
      return withHands(page, {
        fingers: page.fingers,
        pressed: page.pressed.filter((pointer) => pointer !== event.pointer),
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
  return fingers > 0 || pressed.length > 0;
}

/**
 * Whether the page is at rest, so its rows may move: nothing presses it, no tap is landing, it
 * isn't scrolling, and nothing covers it.
 */
export function isAtRest(page: PageNow): boolean {
  return !isPressed(page) && !page.tapLanding && !page.scrolling && !page.covered;
}

/** What a list is given, each told apart by its `id`. */
type Identified = { readonly id: string };

/**
 * The rows a list is to show next: the `items` it's given now, once the page is `atRest`, and until
 * then what it `shows` already. So a change not drawn yet, as while another plays, waits too once a
 * finger lands, and someone added and then removed meanwhile never shows.
 *
 * Only a change to which items are listed, or to their order, is one: what an item says isn't.
 * Returns `due`, the rows due before, when nothing changes.
 */
export function nextDue<Item extends Identified>(
  due: readonly Item[],
  now: {
    readonly items: readonly Item[];
    readonly atRest: boolean;
    readonly shows: readonly Item[];
  },
): readonly Item[] {
  if (!now.atRest || sameRows(now.shows, now.items)) return now.shows;
  return sameRows(due, now.items) ? due : now.items;
}

/**
 * Whether `a` and `b` list the same items in the same order. It's the one place that compares who
 * was listed with who is, so a change that says what the person did could take its place.
 */
function sameRows(a: readonly Identified[], b: readonly Identified[]): boolean {
  return a.length === b.length && a.every(({ id }, index) => id === b[index]?.id);
}
