import {
  type ViewTransitionProps,
  startTransition,
  useDeferredValue,
  useEffect,
  useState,
} from 'react';
import { type PlacedRow, placeRows, withoutGaps } from './peopleInPlace';

/**
 * Who's listed, in order, and whether they arrived `quiet`: before this phone first heard from the
 * room since it opened, or with that first answer, so they show at once, as the screen loading.
 */
type Lineup<Person> = { readonly people: readonly Person[]; readonly quiet: boolean };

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
};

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
  { loading, removedHere }: PeopleInPlaceOptions,
): PeopleInPlace<Person> {
  const [list, setList] = useState<HTMLElement | null>(null);
  const { sheet, scrolling } = useHeld(list);
  const lineup = useLineup(people, loading, sheet || scrolling);
  // A quiet lineup shows at once; any other, as a transition.
  const deferred = useDeferredValue(lineup);
  const shown = lineup.quiet ? lineup : deferred;
  const [placed, setPlaced] = usePlaced(shown, removedHere);
  // What a person's row shows changes in place, from `people`, at once.
  const now = new Map(people.map((person) => [person.id, person]));
  const rows = placed.rows.map((row) =>
    row.kind === 'person' ? { ...row, person: now.get(row.person.id) ?? row.person } : row,
  );
  useGapsClosing(gapsIn(rows), sheet ? null : list, setPlaced);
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
 * arrives while `loading`, or in the same render as the room's first answer, is quiet.
 */
function useLineup<Person extends { readonly id: string }>(
  people: readonly Person[],
  loading: boolean,
  held: boolean,
): Lineup<Person> {
  const [wasLoading, setWasLoading] = useState(loading);
  if (wasLoading !== loading) setWasLoading(loading);
  const quiet = loading || wasLoading;
  const [lineup, setLineup] = useState<Lineup<Person>>({ people, quiet: true });
  if (!sameIds(lineup.people, people) && (quiet || !held)) setLineup({ people, quiet });
  return lineup;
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
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the rule can't tell a function over a type parameter is readonly; it's React's state setter.
  setPlaced: (update: (last: Placed<Person>) => Placed<Person>) => void,
): void {
  useEffect(() => {
    if (gaps === '' || list === null) return undefined;
    function closeGaps(ids: readonly string[]) {
      function closes(id: string) {
        return ids.includes(id);
      }
      setPlaced((last) => ({ ...last, rows: withoutGaps(last.rows, closes) }));
    }
    return closeGapsWhenDue(list, (slide, ids) => {
      if (slide) startTransition(() => closeGaps(ids));
      else closeGaps(ids);
    });
  }, [gaps, list, setPlaced]);
}

/** What holds a list's changes back: a sheet on the page, or the page scrolling. */
type Held = { readonly sheet: boolean; readonly scrolling: boolean };

/**
 * Whether a sheet is on the page of `list`, open or sliding away, and whether the page is scrolling.
 * A sheet is a `<dialog>`, on the page only while it shows.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the list is a DOM element, whose document it watches.
function useHeld(list: HTMLElement | null): Held {
  const [sheet, setSheet] = useState(false);
  const [scrolling, setScrolling] = useState(false);
  useEffect(() => {
    if (list === null) return undefined;
    const page = list.ownerDocument;
    function check() {
      setSheet(page.querySelector('dialog') !== null);
    }
    const sheets = new MutationObserver(check);
    sheets.observe(page.documentElement, { childList: true, subtree: true });
    check();
    const stopScrolls = followScrolls(page, setScrolling);
    return () => {
      sheets.disconnect();
      stopScrolls();
    };
  }, [list]);
  return { sheet, scrolling };
}

/**
 * Calls `scrolling` with `true` as `page` starts scrolling and `false` once it ends, on
 * `scrollend`. A browser without `scrollend`, such as Safari before 26.2, says each scroll ends at
 * once. Returns what stops following.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the page is a DOM document, which a readonly type can't describe.
function followScrolls(page: Document, scrolling: (now: boolean) => void): () => void {
  const endsScrolls = 'onscrollend' in page;
  let now = false;
  function scrolled() {
    if (!now) scrolling((now = true));
    if (!endsScrolls) ended();
  }
  function ended() {
    if (now) scrolling((now = false));
  }
  page.addEventListener('scroll', scrolled, { passive: true });
  page.addEventListener('scrollend', ended);
  return () => {
    page.removeEventListener('scroll', scrolled);
    page.removeEventListener('scrollend', ended);
  };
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
 * - **all, sliding,** once a scroll ends with one still showing, or at a tap anywhere but a row, as
 *   it lifts;
 * - **never while a finger is down.** A scroll meanwhile closes them once the finger lifts and the
 *   scroll ends; until then, only a gap off the screen closes, unless the finger is on a row.
 *
 * Returns what stops listening.
 */
function closeGapsWhenDue(
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the list is a DOM element, whose rows it measures and whose document it listens to.
  list: HTMLElement,
  close: (slide: boolean, ids: readonly string[]) => void,
): () => void {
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
  function scrolled() {
    presses.scrolled();
    if (presses.now() !== 'onARow') closeOffScreen();
  }
  const stopScrolls = followScrolls(page, (now) => {
    scrolling = now;
    if (!now && presses.now() === 'no') closeNow();
  });
  closeOffScreen();
  page.addEventListener('scroll', scrolled, { passive: true });
  return () => {
    stopScrolls();
    presses.stop();
    page.removeEventListener('scroll', scrolled);
  };
}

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
  // A touch that starts scrolling cancels its pointer while the finger is still down, so the finger
  // lifts on `touchend`, not on `pointercancel`.
  const lifts = ['pointerup', 'touchend', 'touchcancel'] as const;
  page.addEventListener('pointerdown', pressed, true);
  lifts.forEach((lift) => page.addEventListener(lift, lifted, true));
  return {
    now: () => pressing,
    scrolled() {
      if (pressing !== 'no') scrolledMeanwhile = true;
    },
    stop() {
      page.removeEventListener('pointerdown', pressed, true);
      lifts.forEach((lift) => page.removeEventListener(lift, lifted, true));
    },
  };
}
