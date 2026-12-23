import { type Stamped, compareStamps } from './stamp';

/** A row's place: the row its phone listed last when it added this one, or null for none. */
export type Placed = Stamped & { readonly id: string; readonly after: string | null };

/** Rows last in stamp order first, so a stack pops the first of them first. A shared stamp goes by id. */
function lastFirst<Row extends Placed>(rows: readonly Row[]): readonly Row[] {
  return rows.toSorted((a, b) => {
    const order = compareStamps(b.at, a.at);
    if (order !== 0) return order;
    return a.id > b.id ? -1 : 1;
  });
}

/**
 * The rows put after each other in a ring, or after a row in one, which no honest phone makes. A
 * walk back from one, row by row, meets a row it has passed. From any other it ends: at the start
 * of the list, or at a row the list doesn't hold.
 */
function inRings<Row extends Placed>(
  rows: readonly Row[],
  places: ReadonlyMap<string | null, Row>,
): readonly Row[] {
  /** Whether each row walked from leads to a ring. */
  const ringed = new Map<string, boolean>();
  for (const row of rows) {
    const passed = new Set<string>();
    let at: Row | undefined = row;
    let isRing: boolean | undefined;
    while (isRing === undefined) {
      if (at === undefined) isRing = false;
      else if (passed.has(at.id)) isRing = true;
      else {
        isRing = ringed.get(at.id);
        passed.add(at.id);
        // Nothing is under null, so a walk that reaches the start of the list ends there.
        at = places.get(at.after);
      }
    }
    for (const id of passed) ringed.set(id, isRing);
  }
  return rows.filter(({ id }) => ringed.get(id) === true);
}

/**
 * Rows in list order: each after the row it was put after, and rows put after the same one in
 * stamp order. Two kinds of row no honest phone makes go last, so neither can hide itself or the
 * rows after it: one put after a row the list doesn't hold, since a change waits for the row its
 * own is put after, and then rows put after each other in a ring. It walks the rows without
 * recursion, in time that grows with their number, so a long list never runs out of stack.
 *
 * It reads no clock or counter that phones share. A phone puts a row after the last one it lists,
 * so two rows put after the same one were added by phones that hadn't heard each other, and neither
 * was first.
 */
export function inListOrder<Row extends Placed>(rows: readonly Row[]): readonly Row[] {
  const places = new Map<string | null, Row>(rows.map((row) => [row.id, row]));
  const following = Map.groupBy(rows, ({ after }) => after);
  // oxlint-disable-next-line readonly/types -- the walk adds to this list in place.
  const listed: Row[] = [];
  const done = new Set<string>();

  /** Lists `first`, then every row put after one listed here, each straight after it. */
  function walk(first: readonly Row[]): void {
    // oxlint-disable-next-line readonly/types -- the walk pushes and pops this stack in place.
    const toVisit: Row[] = [...first];
    for (let row = toVisit.pop(); row !== undefined; row = toVisit.pop()) {
      if (done.has(row.id)) continue;
      done.add(row.id);
      listed.push(row);
      for (const next of lastFirst(following.get(row.id) ?? [])) toVisit.push(next);
    }
  }

  walk(lastFirst(following.get(null) ?? []));
  walk(lastFirst(rows.filter(({ after }) => after !== null && !places.has(after))));
  // They're started from in the order of their ids, the same on every copy.
  for (const row of inRings(rows, places).toSorted((a, b) => (a.id < b.id ? -1 : 1))) walk([row]);
  return listed;
}
