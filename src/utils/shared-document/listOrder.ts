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
 * Rows in list order: each after the row it was put after, and rows put after the same one in
 * stamp order. Two kinds of row no honest phone makes go last, so neither can hide itself or the
 * rows after it. First, one put after a row the list doesn't hold, which a change waits for. Then
 * what's left, which is rows put after each other in a ring and rows after those: each is started
 * from in the order of their ids, and lists with any after it not yet listed. It walks the rows
 * without recursion, in time that grows with their number, so a long list never runs out of stack.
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
  // No walk from the start, or from a row the list doesn't hold, reaches a ring. They're started
  // from in the order of their ids, the same on every copy.
  for (const row of rows.toSorted((a, b) => (a.id < b.id ? -1 : 1))) walk([row]);
  return listed;
}
