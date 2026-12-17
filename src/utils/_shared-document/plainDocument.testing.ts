import { type SharedCopy, readCopy } from '@/utils/sharedDocument';

import { type Cell, shownIn } from './cell';
import { type Stamp, stampOf } from './stamp';
import type { Version } from './version';
import type { Change, PlacedWrite } from './write';

// What a document should say, worked out a second way that's too plain to get wrong, for a merge
// test to compare a copy with.

type Values = Readonly<Record<string, unknown>>;

/** Writes of one kind, in the order they came. */
function ofKind<K extends PlacedWrite['kind']>(writes: readonly PlacedWrite[], kind: K) {
  return writes.filter(
    (write): write is Extract<PlacedWrite, { readonly kind: K }> => write.kind === kind,
  );
}

/** The ids of rows, each after the one it was added after, and then the earliest added first. */
function inOrder(
  rows: readonly { readonly id: string; readonly after: string | null }[],
  after: string | null = null,
): readonly string[] {
  return rows.flatMap((row) => (row.after === after ? [row.id, ...inOrder(rows, row.id)] : []));
}

/** A table's rows after `writes`: each one added and never removed, with its last values. */
function plainRows(writes: readonly PlacedWrite[], table: string) {
  const adds = ofKind(writes, 'addRow').filter((add) => add.table === table);
  const firstAdds = adds.filter((add) => adds.find(({ id }) => id === add.id) === add);
  const removed = ofKind(writes, 'removeRow').filter((removal) => removal.table === table);
  return inOrder(firstAdds)
    .filter((id) => !removed.some((removal) => removal.id === id))
    .map((id) => ({
      id,
      given: firstAdds.find((add) => add.id === id)?.given,
      values: writes.reduce<Values>(
        (values, write) =>
          (write.kind === 'addRow' || write.kind === 'setRow') &&
          write.table === table &&
          write.id === id
            ? { ...values, ...write.values }
            : values,
        {},
      ),
    }));
}

/** The links `writes` set, each with its last value, less any to a row that was removed. */
function plainLinks(writes: readonly PlacedWrite[]) {
  const removed = ofKind(writes, 'removeRow').map(({ table, id }) => JSON.stringify([table, id]));
  const links = new Map<string, unknown>();
  for (const { link, from, to, value } of ofKind(writes, 'setLink')) {
    const ends = [JSON.stringify([from.table, from.id]), JSON.stringify([to.table, to.id])];
    if (!ends.some((end) => removed.includes(end))) {
      links.set(JSON.stringify([link, from.table, from.id, to.table, to.id]), value);
    }
  }
  return links;
}

/** What a document says once each of `writes` is done in turn. They come in stamp order. */
export function plainDocument(writes: readonly PlacedWrite[]) {
  const tables = new Set(writes.flatMap((write) => ('table' in write ? [write.table] : [])));
  return {
    values: ofKind(writes, 'setValues').reduce<Values>(
      (values, write) => ({ ...values, ...write.values }),
      {},
    ),
    rows: new Map([...tables].map((table) => [table, plainRows(writes, table)] as const)),
    links: plainLinks(writes),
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

/** A write of one value, and the change it came in. */
type OneWrite = { readonly place: string; readonly at: Stamp; readonly knew: Version };

/** The value of one link, one row or the document itself that each write is of. */
function placesOf(write: PlacedWrite): readonly string[] {
  switch (write.kind) {
    case 'setValues':
      return Object.keys(write.values).map((name) => JSON.stringify([name]));
    case 'addRow':
    case 'setRow':
      return Object.keys(write.values).map((name) => JSON.stringify([write.table, write.id, name]));
    case 'setLink': {
      const { link, from, to } = write;
      return [JSON.stringify([link, from.table, from.id, to.table, to.id])];
    }
    case 'removeRow':
      return [];
  }
}

/** Whether the phone that wrote `b` had heard `a`, or made it. */
function knewOf(b: OneWrite, a: OneWrite): boolean {
  const [, phoneA, seqA, writeA] = a.at;
  const [, phoneB, seqB, writeB] = b.at;
  if (phoneA === phoneB && seqA === seqB) return writeB > writeA;
  return (b.knew[phoneA] ?? 0) >= seqA;
}

function label([, ...rest]: Stamp): string {
  return rest.join(' ');
}

/**
 * The writes of each value that none has replaced, worked out from what each phone knew when it
 * wrote: those no later write of the value knew of.
 */
export function plainCompeting(
  heard: readonly { readonly change: Change; readonly knew: Version }[],
): ReadonlyMap<string, readonly string[]> {
  const all = heard.flatMap(({ change, knew }) =>
    change.writes.flatMap((write, index) =>
      placesOf(write).map((place) => ({ place, at: stampOf(change.at, index), knew })),
    ),
  );
  const places = Map.groupBy(all, ({ place }) => place);
  return new Map(
    [...places].map(([place, writes]) => [
      place,
      writes
        .filter((write) => !writes.some((other) => other !== write && knewOf(other, write)))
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
