import {
  type ViewTransitionProps,
  startTransition,
  useDeferredValue,
  useEffect,
  useState,
} from 'react';
import { type PlacedRow, placeRows, withoutGaps } from './peopleInPlace';

/** The rows placed, and the people they were last placed for. */
type Placed<Person> = {
  readonly from: readonly Person[];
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

/**
 * The rows that list `people`, in their order, for a list whose rows are each a `<ViewTransition>`,
 * so others' changes animate without moving what the person reads (#397):
 *
 * - **People arrive as a transition,** through `useDeferredValue`, since a change from the room's
 *   store isn't one, and only a transition animates a `<ViewTransition>`. So someone added fades in,
 *   and the rows below make room.
 * - **Someone removed leaves a gap,** as `placeRows` says, so their row fades out and nothing moves.
 *   The gap closes at once while it's off the screen; otherwise as a transition, so the rows below
 *   slide up, on the person's next scroll or tap outside the list's rows, but never while a finger
 *   is down on a row. A scroll that starts on a row closes it once the finger lifts.
 * - **While `opening`,** what arrives counts as the screen loading, as layout-and-motion.md asks:
 *   nothing animates, and no gap is left.
 */
export function usePeopleInPlace<Person extends { readonly id: string }>(
  people: readonly Person[],
  opening: boolean,
): PeopleInPlace<Person> {
  // Who's listed, in order, kept as it was while that's unchanged, so only someone added, removed
  // or moved reaches the list as a transition. What a person's row shows changes in place, from
  // `people`, at once.
  const [lineup, setLineup] = useState(people);
  if (!sameIds(lineup, people)) setLineup(people);
  const shown = useDeferredValue(lineup);
  const [placed, setPlaced] = useState<Placed<Person>>(() => ({
    from: shown,
    rows: placeRows([], shown),
  }));
  if (placed.from !== shown) {
    setPlaced({ from: shown, rows: placeRows(opening ? [] : placed.rows, shown) });
  }
  const now = new Map(people.map((person) => [person.id, person]));
  const rows = placed.rows.map((row) =>
    row.kind === 'person' ? { ...row, person: now.get(row.person.id) ?? row.person } : row,
  );
  const listRef = useGapsClosing(
    rows.some((row) => row.kind === 'gap'),
    setPlaced,
  );
  return {
    rows,
    motion: opening ? still : animated,
    gapMotion: opening ? still : gapAnimated,
    listRef,
  };
}

/**
 * While `hasGaps`, closes the gaps in the list the returned ref is given, through `setPlaced`, once
 * they're due, as `closeGapsWhenDue` says: sliding, as a transition, or at once.
 */
function useGapsClosing<Person>(
  hasGaps: boolean,
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the rule can't tell a function over a type parameter is readonly; it's React's state setter.
  setPlaced: (update: (last: Placed<Person>) => Placed<Person>) => void,
): PeopleInPlace<Person>['listRef'] {
  const [list, setList] = useState<HTMLElement | null>(null);
  useEffect(() => {
    if (!hasGaps || list === null) return undefined;
    return closeGapsWhenDue(list, (slide) => {
      function close() {
        setPlaced((last) => ({ ...last, rows: withoutGaps(last.rows) }));
      }
      if (slide) startTransition(close);
      else close();
    });
  }, [hasGaps, list, setPlaced]);
  return setList;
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
 * Closes the gaps in `list`, each marked `data-gap`, through `close` once they're due: at once, not
 * sliding, while none shows on the screen; otherwise, sliding, on the next scroll, or a press
 * outside the list's rows. A press on a row holds them until the finger lifts, and closes them
 * then only if the page scrolled meanwhile. Returns what stops listening.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the list is a DOM element, whose rows it measures and whose document it listens to.
function closeGapsWhenDue(list: HTMLElement, close: (slide: boolean) => void): () => void {
  const page = list.ownerDocument;
  let fingerOnRow = false;
  let scrolledMeanwhile = false;
  function gapsShow(): boolean {
    const screenHeight = page.documentElement.clientHeight;
    return [...list.querySelectorAll('[data-gap]')].some((gap) => {
      const { top, bottom } = gap.getBoundingClientRect();
      return bottom > 0 && top < screenHeight;
    });
  }
  function closeNow() {
    close(gapsShow());
  }
  function scrolled() {
    if (fingerOnRow) scrolledMeanwhile = true;
    else closeNow();
  }
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- an event's target is a DOM node, which a readonly type can't describe.
  function pressed({ target }: Readonly<PointerEvent>) {
    if (isElement(target) && list.contains(target) && target.closest('[data-gap]') === null) {
      fingerOnRow = true;
    } else {
      closeNow();
    }
  }
  function lifted() {
    if (!fingerOnRow) return;
    fingerOnRow = false;
    if (scrolledMeanwhile) closeNow();
  }
  if (!gapsShow()) close(false);
  // A touch that starts scrolling cancels its pointer while the finger is still down, so the finger
  // lifts on `touchend`, not on `pointercancel`.
  const lifts = ['pointerup', 'touchend', 'touchcancel'] as const;
  page.addEventListener('scroll', scrolled, { passive: true });
  page.addEventListener('pointerdown', pressed, true);
  lifts.forEach((lift) => page.addEventListener(lift, lifted, true));
  return () => {
    page.removeEventListener('scroll', scrolled);
    page.removeEventListener('pointerdown', pressed, true);
    lifts.forEach((lift) => page.removeEventListener(lift, lifted, true));
  };
}
