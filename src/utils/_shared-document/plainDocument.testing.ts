import { type Cell, shownIn } from './cell';
import type { SharedCopy } from './copy';
import { inListOrder } from './listOrder';
import { type Stamp, stampOf } from './stamp';
import { type Node, entryId } from './state';
import type { Version } from './version';
import type { Change, Path, Write } from './write';

// What a document should hold, worked out a second way that's too plain to get wrong, for a merge
// test to compare a copy with. It knows nothing of a description: it says what's stored at each
// place, and the order of each list.

/** An edit a copy has heard: the change, and what its phone had heard when it made it. */
export type Heard = { readonly change: Change; readonly knew: Version };

/** Whether `a` comes after `b` in the order every copy puts stamps in: by phone, then as made. */
function isAfter([phoneA, seqA, writeA]: Stamp, [phoneB, seqB, writeB]: Stamp): boolean {
  if (phoneA !== phoneB) return phoneA > phoneB;
  return seqA === seqB ? writeA > writeB : seqA > seqB;
}

/** One write, with its stamp and what its phone had heard. */
type OneWrite = {
  readonly write: Write;
  /** Where it writes: a value's path, or an entry's with `here` after it. */
  readonly place: string;
  readonly value: unknown;
  readonly at: Stamp;
  readonly knew: Version;
};

const HERE = ' here';

function placeOf(write: Write): string {
  return `${JSON.stringify(write.path)}${write.kind === 'set' ? '' : HERE}`;
}

function valueOf(write: Write): unknown {
  return write.kind === 'set' ? write.value : write.kind === 'add';
}

/** Every write of `heard`, in the order the phones made them. */
function writesIn(heard: readonly Heard[]): readonly OneWrite[] {
  return heard.flatMap(({ change, knew }) =>
    change.writes.map((write, index) => ({
      write,
      place: placeOf(write),
      value: valueOf(write),
      at: stampOf(change.at, index),
      knew,
    })),
  );
}

/** Whether the phone that wrote `b` had heard `a`, or made it. */
function knewOf(b: OneWrite, a: OneWrite): boolean {
  const [phoneA, seqA, writeA] = a.at;
  const [phoneB, seqB, writeB] = b.at;
  if (phoneA === phoneB) return seqB === seqA ? writeB > writeA : seqB > seqA;
  return (b.knew[phoneA] ?? 0) >= seqA;
}

/** Whether `path` starts with every step of `start`. */
function startsWith(path: Path, start: Path): boolean {
  return (
    path.length >= start.length &&
    start.every((step, index) => JSON.stringify(step) === JSON.stringify(path[index]))
  );
}

/**
 * Whether `b` writes over what `a` wrote: the same place, or an entry that `a` wrote in, put in or
 * taken out.
 */
function writesOver(b: OneWrite, a: OneWrite): boolean {
  if (b.place === a.place) return true;
  return b.write.kind !== 'set' && startsWith(a.write.path, b.write.path);
}

/**
 * The writes of `heard` that none has replaced, by place: those no write over them knew of. Such
 * writes of one place were made by phones that hadn't heard each other, so none was last.
 */
function unreplaced(heard: readonly Heard[]): ReadonlyMap<string, readonly OneWrite[]> {
  const writes = writesIn(heard);
  const kept = writes.filter(
    (write) =>
      !writes.some((other) => other !== write && writesOver(other, write) && knewOf(other, write)),
  );
  return Map.groupBy(kept, ({ place }) => place);
}

/** The ids of entries, each after the one it was put after. They come in stamp order. */
function inOrder(
  entries: readonly { readonly id: string; readonly after: string | null }[],
  after: string | null = null,
): readonly string[] {
  return entries.flatMap((entry) =>
    entry.after === after ? [entry.id, ...inOrder(entries, entry.id)] : [],
  );
}

/** Each list's entries in order, by the list's path: every one ever placed, in or out. */
function plainOrders(heard: readonly Heard[]): ReadonlyMap<string, readonly string[]> {
  const placed = writesIn(heard)
    .flatMap(({ write, at }) => {
      const last = write.path.at(-1);
      if (write.kind !== 'add' || write.after === undefined || typeof last !== 'object') return [];
      const list = JSON.stringify(write.path.slice(0, -1));
      return [{ list, id: last[0], after: write.after, at }];
    })
    .toSorted((a, b) => (isAfter(a.at, b.at) ? 1 : -1));
  return new Map(
    [...Map.groupBy(placed, ({ list }) => list)].map(([list, places]) => {
      // Two phones may place one id. The place first in stamp order is the entry's, on every copy.
      const first = places.filter((place) => places.find(({ id }) => id === place.id) === place);
      return [list, inOrder(first)] as const;
    }),
  );
}

/**
 * What a document holds once phones have made the edits in `heard`, which come in the order they
 * were made: the value each place shows, and each list's order. It's worked out from what each
 * phone knew, not from the document's own stamps.
 */
export function plainDocument(heard: readonly Heard[]) {
  return {
    values: new Map(
      [...unreplaced(heard)].map(([place, writes]) => [
        place,
        writes.reduce((last, write) => (isAfter(write.at, last.at) ? write : last)).value,
      ]),
    ),
    orders: plainOrders(heard),
  };
}

/** Every cell at or beneath `node`, with its place, and every list's placed entries, with its path. */
function walked(node: Node, path: Path) {
  const cells: (readonly [string, Cell])[] = [];
  const orders: (readonly [string, readonly string[]])[] = [];
  if (node.cell !== undefined) cells.push([JSON.stringify(path), node.cell]);
  for (const [name, part] of Object.entries(node.parts ?? {})) {
    const inside = walked(part, [...path, name]);
    cells.push(...inside.cells);
    orders.push(...inside.orders);
  }
  const placed = [];
  for (const [key, entry] of Object.entries(node.entries ?? {})) {
    const at: Path = [...path, [entryId(key)]];
    if (entry.here !== undefined) cells.push([`${JSON.stringify(at)}${HERE}`, entry.here]);
    if (entry.placed !== undefined) placed.push({ id: entryId(key), ...entry.placed });
    if (entry.node !== undefined) {
      const inside = walked(entry.node, at);
      cells.push(...inside.cells);
      orders.push(...inside.orders);
    }
  }
  if (placed.length > 0) {
    orders.push([JSON.stringify(path), inListOrder(placed).map(({ id }) => id)]);
  }
  return { cells, orders };
}

/** What `copy` holds, in the form `plainDocument` gives. */
export function saidBy(copy: SharedCopy): ReturnType<typeof plainDocument> {
  const { cells, orders } = walked(copy.state.root, []);
  return {
    values: new Map(cells.map(([place, cell]) => [place, shownIn(cell)])),
    orders: new Map(orders),
  };
}

function label(at: Stamp): string {
  return at.join(' ');
}

/** The writes of each place that none has replaced, worked out from what each phone knew. */
export function plainCompeting(heard: readonly Heard[]): ReadonlyMap<string, readonly string[]> {
  return new Map(
    [...unreplaced(heard)].map(([place, writes]) => [
      place,
      writes.map(({ at }) => label(at)).toSorted(),
    ]),
  );
}

/** The writes `copy` holds of each place, in the form `plainCompeting` gives. */
export function competingIn(copy: SharedCopy): ReadonlyMap<string, readonly string[]> {
  return new Map(
    walked(copy.state.root, []).cells.map(([place, cell]) => [
      place,
      cell.map(({ at }) => label(at)).toSorted(),
    ]),
  );
}

/** Each list `copy` holds, by its path, with the ids it has placed, in order. */
export function ordersIn(copy: SharedCopy): ReadonlyMap<string, readonly string[]> {
  return saidBy(copy).orders;
}
