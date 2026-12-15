import {
  type ViewTransitionProps,
  startTransition,
  useDeferredValue,
  useEffect,
  useRef,
  useState,
} from 'react';

import type { Scheduler } from '@/utils/scheduler';

import { type PlacedRow, placeRows, withoutGaps } from './peopleInPlace';

/**
 * Who's listed, in order, and whether they arrived `quiet`: before this phone first heard from the
 * room since it opened, or with that first answer, so they show at once, as the screen loading.
 */
type Lineup<Person> = {
  readonly people: readonly Person[];
  readonly quiet: boolean;
  /** Which lineup this is, counting from the first, 0. */
  readonly n: number;
};

/** The rows placed, and the lineup they were last placed for. */
type Placed<Person> = {
  readonly from: Lineup<Person>;
  readonly rows: readonly PlacedRow<Person>[];
};

/** How each person's row animates: each of these props given to its `<ViewTransition>`. */
type RowMotion = Pick<ViewTransitionProps, 'default' | 'enter' | 'exit' | 'update'>;

/**
 * Someone added fades in, someone removed fades out, and a row that moves slides, with the springs
 * app/index.css gives these classes. No other change animates.
 */
const animated: RowMotion = {
  default: 'none',
  enter: 'person-enter',
  exit: 'person-exit',
  update: 'person-move',
};

/** A gap only slides, as the rows above it change; it comes and goes unseen. */
const gapAnimated: RowMotion = { default: 'none', update: 'person-move' };

/** Nothing animates, as while the screen loads. */
const still: RowMotion = { default: 'none' };

/** The rows a list of people shows, how they animate, and the ref its list element takes. */
export type PeopleInPlace<Person> = {
  readonly rows: readonly PlacedRow<Person>[];
  /** Spread on each person's row's `<ViewTransition>`. */
  readonly motion: RowMotion;
  /** Spread on each gap's `<ViewTransition>`. */
  readonly gapMotion: RowMotion;
  /** Pass to the list element, whose rows are the gaps' neighbours and the taps' targets. */
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the list is a DOM element, which React's ref gives as mutable.
  readonly listRef: (list: HTMLElement | null) => void;
};

/** What a list of people says of the room. */
export type PeopleInPlaceOptions = {
  /** Whether this phone has yet to hear from the room since it opened: its first sync. */
  readonly loading: boolean;
  /** The ids of the people removed on this phone, whose rows close up rather than leave a gap. */
  readonly removedHere: readonly string[];
  /**
   * What times how long a scroll takes to settle, on a browser that doesn't say when it ends. Pass
   * the same one on every render.
   */
  readonly scheduler: Pick<Scheduler, 'after'>;
  /**
   * What runs a scroll's measurements in its animation frame, as `closeGapsWhenDue` says. Pass the
   * same one on every render.
   */
  readonly frames: AnimationFrames;
};

/**
 * Runs a function in the page's next animation frame, and cancels one that's waiting: the room's
 * composition root passes its `window`.
 */
export type AnimationFrames = Pick<Window, 'requestAnimationFrame' | 'cancelAnimationFrame'>;

/**
 * The rows that list `people`, in their order, for a list whose rows are each a `<ViewTransition>`,
 * so changes animate without moving what the person reads (#397):
 *
 * - **People arrive as a transition,** through `useDeferredValue`, since a change from the room's
 *   store isn't one, and only a transition animates a `<ViewTransition>`. So someone added fades in,
 *   and the rows below make room.
 * - **Someone another phone removed leaves a gap,** as `placeRows` says, so their row fades out and
 *   nothing moves, unless no one is left. The gap closes as `closeGapsWhenDue` says. Someone removed on this phone, in
 *   `removedHere`, leaves none: the rows below slide up as their row fades out.
 * - **A change waits while a sheet is on the page, or the page scrolls,** as `useHeld` says, then
 *   plays once it's gone or the scroll ends. A view transition draws over everything on the page,
 *   sheets included, and its snapshots would stand still under a scrolling finger.
 * - **Until the room's first answer, and with it,** what arrives counts as the screen loading, as
 *   layout-and-motion.md asks: it shows at once, nothing animates, and no gap is left. After that,
 *   what a phone catches up on, such as after its connection comes back, animates as any change.
 */
export function usePeopleInPlace<Person extends { readonly id: string }>(
  people: readonly Person[],
  { loading, removedHere, scheduler, frames }: PeopleInPlaceOptions,
): PeopleInPlace<Person> {
  const [list, setList] = useState<HTMLElement | null>(null);
  const { sheet, scrolling } = useHeld(list, scheduler);
  const { lineup, lastQuiet } = useLineup(people, loading, sheet || scrolling);
  // A quiet lineup isn't deferred: its deferred render would be a transition too, in which React
  // plays the rows' update animations, though nothing moved.
  const deferred = useDeferredValue(lineup.quiet ? null : lineup);
  const shown = lineupShown(lineup, deferred, lastQuiet);
  const [placed, setPlaced] = usePlaced(shown, removedHere);
  // What a person's row shows changes in place, from `people`, at once.
  const now = new Map(people.map((person) => [person.id, person]));
  const rows = placed.rows.map((row) =>
    row.kind === 'person' ? { ...row, person: now.get(row.person.id) ?? row.person } : row,
  );
  useGapsClosing(gapsIn(rows), list, sheet, setPlaced, scheduler, frames);
  return {
    rows,
    // A quiet lineup shows outside a transition, so nothing would animate it anyway. A row's exit
    // reads the motion its row last had, so a row shown quietly still fades out once it goes.
    motion: loading ? still : animated,
    gapMotion: loading ? still : gapAnimated,
    listRef: setList,
  };
}

/**
 * The lineup to show: a quiet `lineup` at once; any other once `deferred` reaches it, as a
 * transition. Until then, the last quiet lineup, unless `deferred` is a later one.
 */
function lineupShown<Person>(
  lineup: Lineup<Person>,
  deferred: Lineup<Person> | null,
  lastQuiet: Lineup<Person>,
): Lineup<Person> {
  if (lineup.quiet) return lineup;
  return deferred === null || deferred.n < lastQuiet.n ? lastQuiet : deferred;
}

/**
 * The rows placed for `shown`, each time it changes, after the rows placed before, as `placeRows`
 * says: someone removed leaves a gap, unless `shown` is quiet, they were removed here, or no one is
 * left, so the list can say it's empty. Also returns what changes them, as closing a gap does.
 */
function usePlaced<Person extends { readonly id: string }>(
  shown: Lineup<Person>,
  removedHere: readonly string[],
) {
  const [placed, setPlaced] = useState<Placed<Person>>(() => ({
    from: shown,
    rows: placeRows([], shown.people, () => false),
  }));
  if (placed.from !== shown) {
    const rows =
      shown.people.length === 0
        ? []
        : placeRows(placed.rows, shown.people, (id) => !shown.quiet && !removedHere.includes(id));
    setPlaced({ from: shown, rows });
  }
  return [placed, setPlaced] as const;
}

/**
 * Who's listed, kept as it was while that's unchanged, so only someone added, removed or moved
 * reaches the list as a transition; and while `held`, unless the room is `loading`. A lineup that
 * arrives while `loading`, or in the same render as the room's first answer, is quiet. Also
 * returns the last quiet lineup, the first included.
 */
function useLineup<Person extends { readonly id: string }>(
  people: readonly Person[],
  loading: boolean,
  held: boolean,
) {
  const [wasLoading, setWasLoading] = useState(loading);
  if (wasLoading !== loading) setWasLoading(loading);
  const quiet = loading || wasLoading;
  const [lineups, setLineups] = useState(() => {
    const first: Lineup<Person> = { people, quiet: true, n: 0 };
    return { lineup: first, lastQuiet: first };
  });
  const { lineup, lastQuiet } = lineups;
  if (!sameIds(lineup.people, people) && (quiet || !held)) {
    const next = { people, quiet, n: lineup.n + 1 };
    setLineups({ lineup: next, lastQuiet: quiet ? next : lastQuiet });
  }
  return lineups;
}

/** The ids of the gaps among `rows`, as one key that changes whenever a gap comes or goes. */
function gapsIn(rows: readonly PlacedRow<{ readonly id: string }>[]): string {
  return rows.flatMap(({ kind, person }) => (kind === 'gap' ? [person.id] : [])).join(' ');
}

/**
 * While there are `gaps`, closes them in `list` through `setPlaced` once they're due, as
 * `closeGapsWhenDue` says: sliding, as a transition, or at once. With no `list`, as while a sheet
 * is on the page, it waits, so no tap in the sheet closes them.
 */
function useGapsClosing<Person extends { readonly id: string }>(
  gaps: string,
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the list is a DOM element, whose rows it measures and whose document it listens to.
  list: HTMLElement | null,
  sheet: boolean,
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the rule can't tell a function over a type parameter is readonly; it's React's state setter.
  setPlaced: (update: (last: Placed<Person>) => Placed<Person>) => void,
  scheduler: Pick<Scheduler, 'after'>,
  frames: AnimationFrames,
): void {
  // The fingers, presses and scrolls it follows outlast any one gap, so a gesture that closes one
  // gap off the screen is still followed as it goes on.
  const [closer, setCloser] = useState<GapCloser | null>(null);
  const sheetShows = useRef(sheet);
  useEffect(() => {
    sheetShows.current = sheet;
  });
  useEffect(() => {
    if (list === null) return undefined;
    function closeGaps(ids: readonly string[]) {
      function closes(id: string) {
        return ids.includes(id);
      }
      setPlaced((last) => ({ ...last, rows: withoutGaps(last.rows, closes) }));
    }
    const following = closeGapsWhenDue(
      list,
      (slide, ids) => {
        if (sheetShows.current) return;
        if (slide) startTransition(() => closeGaps(ids));
        else closeGaps(ids);
      },
      scheduler,
      frames,
    );
    setCloser(following);
    return () => {
      following.stop();
      setCloser(null);
    };
  }, [list, setPlaced, scheduler, frames]);
  // A gap that shows up off the screen closes at once, and so does one a sheet held meanwhile.
  useEffect(() => {
    if (gaps !== '' && !sheet) closer?.closeOffScreen();
  }, [gaps, sheet, closer]);
}

/** What holds a list's changes back: a sheet on the page, or the page scrolling. */
type Held = { readonly sheet: boolean; readonly scrolling: boolean };

/**
 * Whether a sheet shows on the page of `list`, open or sliding away, as `SHEET_SHOWING` says, and
 * whether the page is scrolling.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the list is a DOM element, whose document it watches.
function useHeld(list: HTMLElement | null, scheduler: Pick<Scheduler, 'after'>): Held {
  const [sheet, setSheet] = useState(false);
  const [scrolling, setScrolling] = useState(false);
  useEffect(() => {
    if (list === null) return undefined;
    const page = list.ownerDocument;
    function check() {
      setSheet(page.querySelector(SHEET_SHOWING) !== null);
    }
    const sheets = new MutationObserver(check);
    sheets.observe(page.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['open', 'data-leaving'],
    });
    check();
    const stopScrolls = followScrolls(page, setScrolling, scheduler);
    return () => {
      sheets.disconnect();
      stopScrolls();
      setScrolling(false);
    };
  }, [list, scheduler]);
  return { sheet, scrolling };
}

/**
 * A sheet showing: a `<dialog>` open, or on its way out, sliding away, which the room's `Sheet`
 * marks `data-leaving` once it has closed. A sheet goes from the page once it's out of sight.
 */
const SHEET_SHOWING = 'dialog[open], dialog[data-leaving]';

/**
 * How long after its last `scroll` event a scroll counts as ended, on a browser without
 * `scrollend`, such as Safari before 26.2: long enough for momentum's next frame.
 */
const SCROLL_SETTLES_MS = 150;

/**
 * Calls `scrolling` with `true` as `page` starts scrolling and `false` once it ends, on
 * `scrollend`. A browser without `scrollend` counts a scroll as ended `SCROLL_SETTLES_MS` after its
 * last `scroll` event, once no finger is down. Returns what stops following.
 */
function followScrolls(
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the page is a DOM document, which a readonly type can't describe.
  page: Document,
  scrolling: (now: boolean) => void,
  scheduler: Pick<Scheduler, 'after'>,
): () => void {
  let now = false;
  function ended() {
    if (now) scrolling((now = false));
  }
  const settling = 'onscrollend' in page ? null : settleScrolls(page, ended, scheduler);
  function scrolled() {
    if (!now) scrolling((now = true));
    settling?.wait();
  }
  page.addEventListener('scroll', scrolled, { passive: true });
  if (settling === null) page.addEventListener('scrollend', ended);
  return () => {
    page.removeEventListener('scroll', scrolled);
    page.removeEventListener('scrollend', ended);
    settling?.stop();
  };
}

/**
 * Calls `ended` once `SCROLL_SETTLES_MS` have passed since `wait` was last called, as since the
 * last `scroll` event, with no finger on `page`. A finger that lifts starts the wait again, since
 * momentum may carry the scroll on. `stop` stops waiting and following fingers.
 */
function settleScrolls(
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the page is a DOM document, which a readonly type can't describe.
  page: Document,
  ended: () => void,
  scheduler: Pick<Scheduler, 'after'>,
) {
  let down = false;
  let cancel: (() => void) | undefined;
  function wait() {
    cancel?.();
    cancel = scheduler.after(SCROLL_SETTLES_MS, () => {
      if (!down) ended();
    });
  }
  const stopFingers = followFingers(page, (fingers) => {
    down = fingers > 0;
    if (!down) wait();
  });
  return {
    wait,
    stop() {
      cancel?.();
      stopFingers();
    },
  };
}

/**
 * Calls `changed` with how many fingers are on `page` each time that changes. A finger lifts from
 * the element it went down on, even once that's gone from the page, as a row someone removed is,
 * so each finger's element is followed too. Returns what stops following.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the page is a DOM document, which a readonly type can't describe.
function followFingers(page: Document, changed: (fingers: number) => void): () => void {
  let fingers = 0;
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a touch event's touches are a DOM list, which a readonly type can't describe.
  function counted({ touches }: Readonly<TouchEvent>) {
    if (touches.length === fingers) return;
    fingers = touches.length;
    changed(fingers);
  }
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a touch event's target is a DOM node, which a readonly type can't describe.
  function started(event: Readonly<TouchEvent>) {
    counted(event);
    if (event.target instanceof HTMLElement) followLift(event.target, counted);
  }
  const options = { capture: true, passive: true } as const;
  page.addEventListener('touchstart', started, options);
  LIFTS.forEach((type) => page.addEventListener(type, counted, options));
  return () => {
    page.removeEventListener('touchstart', started, true);
    LIFTS.forEach((type) => page.removeEventListener(type, counted, true));
  };
}

/** The events a finger lifts with. */
const LIFTS = ['touchend', 'touchcancel'] as const;

/** Calls `lifted` as the finger that went down on `element` lifts, once. */
function followLift(
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the element is a DOM node, which a readonly type can't describe.
  element: HTMLElement,
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a touch event's touches are a DOM list, which a readonly type can't describe.
  lifted: (event: TouchEvent) => void,
) {
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a touch event's touches are a DOM list, which a readonly type can't describe.
  function once(event: TouchEvent) {
    lifted(event);
    LIFTS.forEach((type) => element.removeEventListener(type, once));
  }
  LIFTS.forEach((type) => element.addEventListener(type, once, { passive: true }));
}

/** The keys that scroll a page. */
const SCROLL_KEYS: ReadonlySet<string> = new Set([
  'ArrowUp',
  'ArrowDown',
  'PageUp',
  'PageDown',
  'Home',
  'End',
  ' ',
]);

/**
 * How soon after the person's input a scroll must start to count as theirs. A scroll starts
 * within a frame or two of a wheel, a finger's move or a key; input that scrolls nothing, such as
 * a wheel at the end of the page, is forgotten after this.
 */
const OWN_SCROLL_STARTS_MS = 250;

/**
 * Follows whether the person has scrolled `page` themselves since `forget` was last called: a
 * scroll that starts soon after the wheel, a finger's move, or a key that scrolls. The page also
 * scrolls itself, such as when scroll anchoring keeps the reader's place as a name lands above,
 * which doesn't count. A key pressed in a field, or one something else has handled, scrolls
 * nothing, as in `Sheet.tsx`'s `scrollsDialog`.
 */
function followOwnScrolls(
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the page is a DOM document, which a readonly type can't describe.
  page: Document,
  scheduler: Pick<Scheduler, 'after'>,
) {
  let own = false;
  let soon: (() => void) | undefined;
  function moved() {
    soon?.();
    soon = scheduler.after(OWN_SCROLL_STARTS_MS, () => {
      soon = undefined;
    });
  }
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a keyboard event's target is a DOM node, which a readonly type can't describe.
  function pressedKey({ key, target, defaultPrevented }: Readonly<KeyboardEvent>) {
    if (defaultPrevented || !SCROLL_KEYS.has(key) || inAField(target)) return;
    moved();
  }
  function scrolled() {
    if (soon !== undefined) own = true;
  }
  const options = { capture: true, passive: true } as const;
  page.addEventListener('wheel', moved, options);
  page.addEventListener('touchmove', moved, options);
  // After the page's own handlers, so one that handles the key has said so.
  page.addEventListener('keydown', pressedKey);
  page.addEventListener('scroll', scrolled, options);
  return {
    own: () => own,
    forget() {
      own = false;
    },
    stop() {
      soon?.();
      page.removeEventListener('wheel', moved, true);
      page.removeEventListener('touchmove', moved, true);
      page.removeEventListener('keydown', pressedKey);
      page.removeEventListener('scroll', scrolled, true);
    },
  };
}

/** Whether `target` is in a field, which takes the keys that would scroll the page. */
function inAField(target: EventTarget | null): boolean {
  return isElement(target) && target.closest('input, textarea, select, [contenteditable]') !== null;
}

/** Whether `a` and `b` list the same people, in the same order. */
function sameIds(
  a: readonly { readonly id: string }[],
  b: readonly { readonly id: string }[],
): boolean {
  return a.length === b.length && a.every(({ id }, index) => id === b[index]?.id);
}

/** Whether `target` is an element, so a list can say whether it holds it, and in which row. */
function isElement(target: EventTarget | null): target is Element {
  return target !== null && 'closest' in target;
}

/**
 * Whether `target` is in one of `list`'s rows, rather than in a gap, or the space between rows.
 * Each row is a child of the list.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the list is a DOM element, whose rows it reads.
function onARow(list: HTMLElement, target: EventTarget | null): boolean {
  if (!isElement(target)) return false;
  const row = [...list.children].find((child) => child.contains(target));
  return row !== undefined && !row.hasAttribute('data-gap');
}

/**
 * Closes the gaps in `list`, each marked `data-gap` with its person's id, through `close` once
 * they're due, with whether they slide shut and the ids of those it closes:
 *
 * - **each at once, not sliding,** while it's off the screen: as it shows up in the list, or as soon
 *   as a scroll takes it off the screen;
 * - **all, sliding,** once a scroll of the person's own ends with one still showing, or at a tap
 *   anywhere but a row, as it lifts;
 * - **never while a finger is down.** A scroll meanwhile closes them once the finger lifts and the
 *   scroll ends; until then, only a gap off the screen closes, unless the finger is on a row.
 *
 * Returns what closes those off the screen now, as when one shows up, and what stops listening.
 */
function closeGapsWhenDue(
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the list is a DOM element, whose rows it measures and whose document it listens to.
  list: HTMLElement,
  close: (slide: boolean, ids: readonly string[]) => void,
  scheduler: Pick<Scheduler, 'after'>,
  frames: AnimationFrames,
): GapCloser {
  const page = list.ownerDocument;
  let scrolling = false;
  function closeOffScreen() {
    const off = gapsOf(list, false);
    if (off.length > 0) close(false, off);
  }
  function closeNow() {
    const showing = gapsOf(list, true);
    if (showing.length > 0) close(true, [...showing, ...gapsOf(list, false)]);
    else closeOffScreen();
  }
  const presses = followPresses(list, () => {
    if (!scrolling) closeNow();
  });
  // Measuring the gaps lays the page out. In WebKit, laying it out while a `scroll` event is sent
  // drops that layout's scroll anchoring and turns the page's anchoring off from then on, so the
  // reader's place stops being kept (#416). A scroll measures them in its frame instead.
  const closing = inTheFrame(frames, closeOffScreen);
  function scrolled() {
    presses.scrolled();
    if (presses.now() !== 'onARow') closing.ask();
  }
  // A scroll the page makes itself closes only the gaps it takes off the screen.
  const ownScrolls = followOwnScrolls(page, scheduler);
  const stopScrolls = followScrolls(
    page,
    (now) => {
      scrolling = now;
      if (now) return;
      if (presses.now() === 'no' && ownScrolls.own()) closeNow();
      ownScrolls.forget();
    },
    scheduler,
  );
  page.addEventListener('scroll', scrolled, { passive: true });
  return {
    closeOffScreen,
    stop() {
      stopScrolls();
      ownScrolls.stop();
      presses.stop();
      page.removeEventListener('scroll', scrolled);
      closing.cancel();
    },
  };
}

/**
 * Calls `run` in the next animation frame of `frames`, after the frame's `scroll` events and before
 * it's drawn, once however often `ask` is called before then. `cancel` stops a call that's waiting.
 */
function inTheFrame(frames: AnimationFrames, run: () => void) {
  let frame: number | undefined;
  return {
    ask() {
      frame ??= frames.requestAnimationFrame(() => {
        frame = undefined;
        run();
      });
    },
    cancel() {
      if (frame !== undefined) frames.cancelAnimationFrame(frame);
      frame = undefined;
    },
  };
}

/** What follows a list's gaps: closes those off the screen now, and stops following. */
type GapCloser = { readonly closeOffScreen: () => void; readonly stop: () => void };

/** The ids of the gaps in `list`, each marked `data-gap` with its person's id, on the screen or not. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the list is a DOM element, whose gaps it measures.
function gapsOf(list: HTMLElement, onTheScreen: boolean): readonly string[] {
  const screenHeight = list.ownerDocument.documentElement.clientHeight;
  return [...list.querySelectorAll('[data-gap]')].flatMap((gap) => {
    const { top, bottom } = gap.getBoundingClientRect();
    const shows = bottom > 0 && top < screenHeight;
    return shows === onTheScreen ? [gap.getAttribute('data-gap') ?? ''] : [];
  });
}

/**
 * Follows the presses on `list`'s page, with a finger or a button: `now` says whether one is down,
 * on one of the list's rows or elsewhere, and `scrolled` notes a scroll while it's down. `due` is
 * called as a press lifts that a tap elsewhere was, or that scrolled: a tap on a row isn't.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the list is a DOM element, whose rows it reads and whose document it listens to.
function followPresses(list: HTMLElement, due: () => void) {
  const page = list.ownerDocument;
  let pressing: 'no' | 'onARow' | 'elsewhere' = 'no';
  let scrolledMeanwhile = false;
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- an event's target is a DOM node, which a readonly type can't describe.
  function pressed({ target }: Readonly<PointerEvent>) {
    pressing = onARow(list, target) ? 'onARow' : 'elsewhere';
    scrolledMeanwhile = false;
  }
  function lifted() {
    if (pressing === 'no') return;
    const tapped = pressing === 'elsewhere';
    pressing = 'no';
    if (scrolledMeanwhile || tapped) due();
  }
  // A touch that starts scrolling cancels its pointer while the finger is still down, so a finger
  // lifts once no finger is down, not on `pointercancel`.
  page.addEventListener('pointerdown', pressed, true);
  page.addEventListener('pointerup', lifted, true);
  const stopFingers = followFingers(page, (fingers) => {
    if (fingers === 0) lifted();
  });
  return {
    now: () => pressing,
    scrolled() {
      if (pressing !== 'no') scrolledMeanwhile = true;
    },
    stop() {
      page.removeEventListener('pointerdown', pressed, true);
      page.removeEventListener('pointerup', lifted, true);
      stopFingers();
    },
  };
}
