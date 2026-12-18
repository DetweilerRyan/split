import { z } from 'zod';

import { type SharedCopy, readCopy } from '@/utils/sharedDocument';

import { type Cell, shownIn } from './cell';
import { type Stamp, stampOf } from './stamp';
import type { Version } from './version';
import type { Change, PlacedWrite } from './write';

// What a document should say, worked out a second way that's too plain to get wrong, for a merge
// test to compare a copy with.

type Values = Readonly<Record<string, unknown>>;

/** Writes of one kind, in the order they came. */
function ofKind<W extends PlacedWrite, K extends PlacedWrite['kind']>(
  writes: readonly W[],
  kind: K,
) {
  return writes.filter((write): write is Extract<W, { readonly kind: K }> => write.kind === kind);
}

/** An edit a copy has heard: the change, and what its phone had heard when it made it. */
export type Heard = { readonly change: Change; readonly knew: Version };

/** A write, and the stamp it was made with. */
type Stamped<W> = W & { readonly at: Stamp };

/** Every write of `heard`, with its stamp, in the order the phones made them. */
function stampedWrites(heard: readonly Heard[]): readonly Stamped<PlacedWrite>[] {
  return heard.flatMap(({ change }) =>
    change.writes.map((write, index) => ({ ...write, at: stampOf(change.at, index) })),
  );
}

/** Whether `a` comes after `b` in the order every copy puts stamps in: by phone, then as made. */
function isAfter([phoneA, seqA, writeA]: Stamp, [phoneB, seqB, writeB]: Stamp): boolean {
  if (phoneA !== phoneB) return phoneA > phoneB;
  return seqA === seqB ? writeA > writeB : seqA > seqB;
}

/** The ids of rows, each after the one it was added after. They come in stamp order. */
function inOrder(
  rows: readonly { readonly id: string; readonly after: string | null }[],
  after: string | null = null,
): readonly string[] {
  return rows.flatMap((row) => (row.after === after ? [row.id, ...inOrder(rows, row.id)] : []));
}

/** A write of one value, and the change it came in. */
type OneWrite = {
  readonly place: string;
  readonly value: unknown;
  readonly at: Stamp;
  readonly knew: Version;
};

/** Each value a write is of: one of a link, of a row or of the document itself, and what it wrote. */
function placesOf(
  write: PlacedWrite,
): readonly { readonly place: string; readonly value: unknown }[] {
  switch (write.kind) {
    case 'setValues':
      return Object.entries(write.values).map(([name, value]) => ({
        place: JSON.stringify([name]),
        value,
      }));
    case 'addRow':
    case 'setRow':
      return Object.entries(write.values).map(([name, value]) => ({
        place: JSON.stringify([write.table, write.id, name]),
        value,
      }));
    case 'setLink': {
      const { link, from, to, value } = write;
      return [{ place: JSON.stringify([link, from.table, from.id, to.table, to.id]), value }];
    }
    case 'removeRow':
      return [];
  }
}

/** Whether the phone that wrote `b` had heard `a`, or made it. */
function knewOf(b: OneWrite, a: OneWrite): boolean {
  const [phoneA, seqA, writeA] = a.at;
  const [phoneB, seqB, writeB] = b.at;
  if (phoneA === phoneB && seqA === seqB) return writeB > writeA;
  return (b.knew[phoneA] ?? 0) >= seqA;
}

/** Each write of a value in `heard`, with the place it's of. */
function writesOfValues(heard: readonly Heard[]): readonly OneWrite[] {
  return heard.flatMap(({ change, knew }) =>
    change.writes.flatMap((write, index) =>
      placesOf(write).map(({ place, value }) => ({
        place,
        value,
        at: stampOf(change.at, index),
        knew,
      })),
    ),
  );
}

/** Those of the writes of one value that no other of them knew of. */
function unreplaced(writes: readonly OneWrite[]): readonly OneWrite[] {
  return writes.filter((write) => !writes.some((other) => other !== write && knewOf(other, write)));
}

/**
 * What each value shows: of its writes that none has replaced, the one last in stamp order. Such
 * writes were made by phones that hadn't heard each other, so none was last by the clock.
 */
function plainShown(heard: readonly Heard[]): ReadonlyMap<string, unknown> {
  const places = Map.groupBy(writesOfValues(heard), ({ place }) => place);
  return new Map(
    [...places].map(([place, writes]) => [
      place,
      unreplaced(writes).reduce((last, write) => (isAfter(write.at, last.at) ? write : last)).value,
    ]),
  );
}

/** The values shown under the places that start with `under`, by name. */
function valuesUnder(shown: ReadonlyMap<string, unknown>, under: readonly string[]): Values {
  const start = JSON.stringify(under).slice(0, -1);
  return Object.fromEntries(
    [...shown].flatMap(([place, value]) => {
      // A place is its path as JSON, the value's name last.
      const path = z.array(z.string()).parse(JSON.parse(place));
      const name = path.at(-1);
      const isUnder = path.length === under.length + 1 && place.startsWith(start);
      return isUnder && name !== undefined ? [[name, value]] : [];
    }),
  );
}

/** A table's rows after `heard`: each one added and never removed, with the values it shows. */
function plainRows(heard: readonly Heard[], shown: ReadonlyMap<string, unknown>, table: string) {
  const writes = stampedWrites(heard);
  // Two phones may add one id. The add first in stamp order is the row's, on every copy.
  const adds = ofKind(writes, 'addRow')
    .filter((add) => add.table === table)
    .toSorted((a, b) => (isAfter(a.at, b.at) ? 1 : -1));
  const firstAdds = adds.filter((add) => adds.find(({ id }) => id === add.id) === add);
  const removed = ofKind(writes, 'removeRow').filter((removal) => removal.table === table);
  return inOrder(firstAdds)
    .filter((id) => !removed.some((removal) => removal.id === id))
    .map((id) => ({
      id,
      given: firstAdds.find((add) => add.id === id)?.given,
      values: valuesUnder(shown, [table, id]),
    }));
}

/** The links `heard` set, each with the value it shows, less any to a row that was removed. */
function plainLinks(heard: readonly Heard[], shown: ReadonlyMap<string, unknown>) {
  const writes = stampedWrites(heard);
  const removed = ofKind(writes, 'removeRow').map(({ table, id }) => JSON.stringify([table, id]));
  const links = new Map<string, unknown>();
  for (const { link, from, to } of ofKind(writes, 'setLink')) {
    const ends = [JSON.stringify([from.table, from.id]), JSON.stringify([to.table, to.id])];
    const place = JSON.stringify([link, from.table, from.id, to.table, to.id]);
    if (!ends.some((end) => removed.includes(end))) links.set(place, shown.get(place));
  }
  return links;
}

/**
 * What a document says once phones have made the edits in `heard`, which come in the order they
 * were made. It's worked out from what each phone knew, not from the document's own stamps.
 */
export function plainDocument(heard: readonly Heard[]) {
  const writes = stampedWrites(heard);
  const shown = plainShown(heard);
  const tables = new Set(writes.flatMap((write) => ('table' in write ? [write.table] : [])));
  return {
    values: valuesUnder(shown, []),
    rows: new Map([...tables].map((table) => [table, plainRows(heard, shown, table)] as const)),
    links: plainLinks(heard, shown),
  };
}

/** What `copy` says, in the form `plainDocument` gives. */
export function saidBy(copy: SharedCopy): ReturnType<typeof plainDocument> {
  const view = readCopy(copy);
  return {
    values: view.values,
    rows: new Map(
      Object.keys(copy.state.tables).map((table) => [table, [...view.rows(table)]] as const),
    ),
    links: new Map(
      Object.entries(copy.state.links).flatMap(([link, ends]) =>
        Object.entries(ends).map(([joined, cell]) => {
          return [joined.replace('[', `[${JSON.stringify(link)},`), shownIn(cell)] as const;
        }),
      ),
    ),
  };
}

function label(at: Stamp): string {
  return at.join(' ');
}

/**
 * The writes of each value that none has replaced, worked out from what each phone knew when it
 * wrote: those no later write of the value knew of.
 */
export function plainCompeting(heard: readonly Heard[]): ReadonlyMap<string, readonly string[]> {
  const places = Map.groupBy(writesOfValues(heard), ({ place }) => place);
  return new Map(
    [...places].map(([place, writes]) => [
      place,
      unreplaced(writes)
        .map(({ at }) => label(at))
        .toSorted(),
    ]),
  );
}

/** The writes `copy` holds of each value, in the form `plainCompeting` gives. */
export function competingIn(copy: SharedCopy): ReadonlyMap<string, readonly string[]> {
  const { values, tables, links } = copy.state;
  const cells: readonly (readonly [string, Cell])[] = [
    ...Object.entries(values).map(([name, cell]) => [JSON.stringify([name]), cell] as const),
    ...Object.entries(tables).flatMap(([table, rows]) =>
      Object.entries(rows).flatMap(([key, row]) =>
        Object.entries(row.values).map(
          ([name, cell]) => [JSON.stringify([table, key.slice('id:'.length), name]), cell] as const,
        ),
      ),
    ),
    ...Object.entries(links).flatMap(([link, ends]) =>
      Object.entries(ends).map(
        ([joined, cell]) => [joined.replace('[', `[${JSON.stringify(link)},`), cell] as const,
      ),
    ),
  ];
  return new Map(cells.map(([place, cell]) => [place, cell.map(({ at }) => label(at)).toSorted()]));
}
