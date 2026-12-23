// A list driven by whenToShow.ts alone, for its example and property tests: what AnimatedList.tsx
// and React do with it, with no browser.

import { type PageEvent, isAtRest, nextDue, pageAfter, stillPage } from './whenToShow';

/** Someone listed. */
type Row = { readonly id: string };

/** Each of `ids` as a row. */
function rowsOf(ids: readonly string[]): readonly Row[] {
  return ids.map((id) => ({ id }));
}

/**
 * A list first given `ids`, over a page nothing is happening on. A change that's due shows, and
 * plays, at the next `draw`, as React draws a transition later than what it's asked at once.
 */
export function listOf(ids: readonly string[]) {
  let items = rowsOf(ids);
  let due = items;
  let shows = items;
  let page = stillPage;
  let played = 0;

  /** Asks again, as React renders again, until nothing more changes. */
  function settle() {
    for (let next = ask(); next !== due; next = ask()) due = next;
  }
  function ask() {
    return nextDue(due, { items, atRest: isAtRest(page), shows });
  }

  return {
    /** What happens on the page, in order. */
    happens(...events: readonly PageEvent[]) {
      for (const event of events) {
        page = pageAfter(page, event);
        settle();
      }
    },
    /** Gives the list who's on it now. */
    give(next: readonly string[]) {
      items = rowsOf(next);
      settle();
    },
    /** Shows what's due, playing it. */
    draw() {
      if (due !== shows) played += 1;
      shows = due;
      settle();
    },
    atRest: () => isAtRest(page),
    shown: () => shows.map(({ id }) => id),
    /** How many changes have played. */
    played: () => played,
  };
}
