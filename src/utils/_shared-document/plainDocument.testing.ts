import { type SharedCopy, readCopy } from '@/utils/sharedDocument';

import type { PlacedWrite } from './write';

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
        Object.entries(ends).map(([joined, { value }]) => {
          return [joined.replace('[', `[${JSON.stringify(link)},`), value] as const;
        }),
      ),
    ),
  };
}
