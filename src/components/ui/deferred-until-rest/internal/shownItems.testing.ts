// A list driven by shownItems.ts alone, for its example and property tests: what
// useDeferredUntilRest.ts and React do with it, with no browser.

import { nextDue } from './shownItems';

/** Someone listed. */
type Row = { readonly id: string };

/** Each of `ids` as a row. */
function rowsOf(ids: readonly string[]): readonly Row[] {
  return ids.map((id) => ({ id }));
}

/**
 * A list first given `ids`, on a page at rest. A change that's due shows, and plays, at the next
 * `draw`, as React draws a transition later than what it's asked at once.
 */
export function listOf(ids: readonly string[]) {
  let newest = rowsOf(ids);
  let due = newest;
  let listed = newest;
  let atRest = true;
  let played = 0;

  /** Asks again, as React renders again, until nothing more changes. */
  function settle() {
    for (let next = ask(); next !== due; next = ask()) due = next;
  }
  function ask() {
    return nextDue(due, { newest, atRest, listed });
  }

  return {
    /** Puts the page at rest, or takes it from rest. */
    rests(now: boolean) {
      atRest = now;
      settle();
    },
    /** Gives the list who's on it now. */
    give(next: readonly string[]) {
      newest = rowsOf(next);
      settle();
    },
    /** Shows what's due, playing it. */
    draw() {
      if (due !== listed) played += 1;
      listed = due;
      settle();
    },
    atRest: () => atRest,
    shown: () => listed.map(({ id }) => id),
    /** How many changes have played. */
    played: () => played,
  };
}
