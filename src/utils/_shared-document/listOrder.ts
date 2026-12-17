import { type Stamped, compareStamps } from './stamp';

/** A row's place: the row its phone listed last when it added this one, or null for none. */
export type Placed = Stamped & { readonly id: string; readonly after: string | null };

/** Rows later-stamped first, so a stack pops the earliest first. A shared stamp goes by id. */
function latestFirst<Row extends Placed>(rows: readonly Row[]): readonly Row[] {
  return rows.toSorted((a, b) => {
    const order = compareStamps(b.at, a.at);
    if (order !== 0) return order;
    return a.id > b.id ? -1 : 1;
  });
}

/**
 * Rows in list order: each after the row it was put after, and rows put after the same one in the
 * order they were stamped. A row whose row before it hasn't arrived waits, unlisted. One put after
 * a row stamped later, which no honest phone does, goes first, so no ring of rows can hide the
 * rest. It walks the rows without recursion, in time that grows with their number, so a long list
 * never runs out of stack.
 */
export function inListOrder<Row extends Placed>(rows: readonly Row[]): readonly Row[] {
  const places = new Map<string | null, Row>(rows.map((row) => [row.id, row]));
  const following = Map.groupBy(rows, ({ at, after }) => {
    const before = places.get(after);
    return before === undefined || compareStamps(at, before.at) > 0 ? after : null;
  });
  // oxlint-disable-next-line readonly/types -- the walk pushes and pops this stack in place.
  const toVisit: Row[] = [...latestFirst(following.get(null) ?? [])];
  // oxlint-disable-next-line readonly/types -- the walk adds to this list in place.
  const listed: Row[] = [];
  for (let row = toVisit.pop(); row !== undefined; row = toVisit.pop()) {
    listed.push(row);
    for (const next of latestFirst(following.get(row.id) ?? [])) toVisit.push(next);
  }
  return listed;
}
