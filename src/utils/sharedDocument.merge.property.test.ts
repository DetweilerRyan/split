import fc from 'fast-check';
import { expect, it } from 'vitest';

import {
  type SharedCopy,
  type Write,
  compact,
  emptyCopy,
  messageFor,
  readCopy,
  receive,
  record,
} from './sharedDocument';
import { describeMerging } from './sharedDocument.testing';

// The shared document's own promises, over a document that uses every kind of write: a bookshelf,
// whose values are its details, and whose links say which reader has read which book.

function showShelf(copy: SharedCopy) {
  const view = readCopy(copy);
  const books = view.rows('books');
  const readers = view.rows('readers');
  return {
    details: view.values,
    books,
    readers,
    read: books.flatMap(({ id }) =>
      readers.map((reader) =>
        view.link('read', { table: 'books', id }, { table: 'readers', id: reader.id }),
      ),
    ),
  };
}

// A date, the text it writes as, another date, and a time inside an object, among plain values.
const TITLES = [
  'Emma',
  'Ulysses',
  'Dune',
  null,
  7,
  { en: 'It' },
  Temporal.PlainDate.from('2026-12-19'),
  '2026-12-19',
  Temporal.PlainDateTime.from('2026-12-19T20:15'),
  { at: Temporal.PlainTime.from('20:15'), on: [Temporal.PlainDate.from('2026-12-20')] },
];

/** One write, or several made together as one change. */
type ShelfEdit = Write | { readonly kind: 'together'; readonly writes: readonly Write[] };

describeMerging<ShelfEdit, ReturnType<typeof showShelf>>('a bookshelf', {
  edit: (copy, phone, edit) => record(copy, phone, edit.kind === 'together' ? edit.writes : [edit]),
  show: showShelf,
  opening: [
    { kind: 'setValues', values: { room: 'Hall' } },
    {
      kind: 'addRow',
      table: 'books',
      id: 'b1',
      given: { by: 'Austen' },
      values: { title: 'Emma' },
    },
    { kind: 'addRow', table: 'books', id: 'b2', given: {}, values: { title: 'Dune' } },
    { kind: 'addRow', table: 'readers', id: 'r1', given: {}, values: { name: 'Ana' } },
    { kind: 'addRow', table: 'readers', id: 'r2', given: {}, values: { name: 'Bob' } },
  ],
  edits: {
    setValues: ({ pick }) => ({
      kind: 'setValues',
      values: { [pick(['room', 'shelf'])]: pick(TITLES) },
    }),
    addRow: ({ pick, fresh }) => ({
      kind: 'addRow',
      table: pick(['books', 'readers']),
      id: `row-${String(fresh)}`,
      given: { by: pick(TITLES) },
      values: { title: pick(TITLES) },
    }),
    setRow: ({ shown, pick }) => {
      const table = pick(['books', 'readers'] as const);
      const values = { title: pick(TITLES) };
      return { kind: 'setRow', table, id: pick(shown[table]).id, values };
    },
    removeRow: ({ shown, pick }) => {
      const table = pick(['books', 'readers'] as const);
      return { kind: 'removeRow', table, id: pick(shown[table]).id };
    },
    setLink: ({ shown, pick }) => ({
      kind: 'setLink',
      link: 'read',
      from: { table: 'books', id: pick(shown.books).id },
      to: { table: 'readers', id: pick(shown.readers).id },
      value: pick([true, false]),
    }),
    together: ({ shown, pick, fresh }) => {
      const id = `row-${String(fresh)}`;
      const old = pick(shown.books).id;
      return {
        kind: 'together',
        writes: [
          { kind: 'setValues', values: { room: pick(TITLES) } },
          { kind: 'addRow', table: 'books', id, given: {}, values: { title: 'First' } },
          { kind: 'setRow', table: 'books', id, values: { title: pick(TITLES) } },
          { kind: 'addRow', table: 'books', id: `${id}-next`, given: {}, values: {} },
          { kind: 'setValues', values: { room: pick(TITLES) } },
          { kind: 'removeRow', table: 'books', id: old },
        ],
      };
    },
  },
  always: {},
  settled: {},
});

// The kit gives every row an id of its own, as an app's random ids do. A phone that breaks that
// rule may move a row, but never hide one, or leave two copies different.
it('lists every row once, the same everywhere, when phones add the same ids in any order', () => {
  const ids = ['a', 'b', 'c', 'd', 'e'];
  const order = fc.shuffledSubarray(ids, { minLength: ids.length });
  fc.assert(
    fc.property(fc.array(order, { minLength: 2, maxLength: 4 }), (orders) => {
      const copies = orders.map((added, phone) =>
        added.reduce<SharedCopy>((copy, id) => {
          const given = { by: `phone ${String(phone)}` };
          const row = { kind: 'addRow', table: 'books', id, given, values: {} } as const;
          return record(copy, `phone-${String(phone)}`, [row])!;
        }, emptyCopy()),
      );
      const merged = copies.map((copy, phone) =>
        copies.reduce(
          (mine, other) => receive(mine, messageFor(phone % 2 === 0 ? other : compact(other), {})),
          copy,
        ),
      );

      merged.forEach((copy) => expect(showShelf(copy)).toStrictEqual(showShelf(merged[0]!)));
      expect(
        showShelf(merged[0]!)
          .books.map(({ id }) => id)
          .toSorted(),
      ).toStrictEqual(ids);
    }),
  );
});
