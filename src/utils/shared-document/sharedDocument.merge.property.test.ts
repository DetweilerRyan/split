import fc from 'fast-check';
import { expect, it } from 'vitest';

import { type SharedCopy, record } from './copy';
import { saidBy } from './plainDocument.testing';
import { compact, emptyCopy, messageFor, receive } from './sharedDocument';
import { describeMerging } from './sharedDocument.testing';
import type { Path, Write } from './write';

// The shared document's own promises, over a document that uses every kind of write, made as
// `record` takes them, with no description: a bookshelf. Its details are values, its books a list
// whose items each hold a title, and a set of who has read the book.

const READERS = ['ana', 'bob'] as const;

function bookAt(id: string): Path {
  return ['books', [id]];
}

function readerAt(book: string, reader: string): Path {
  return [...bookAt(book), 'readBy', [reader]];
}

type AddWrite = Extract<Write, { readonly kind: 'add' }>;
type SetWrite = Extract<Write, { readonly kind: 'set' }>;

function addBook(id: string, after: string | null): AddWrite {
  return { kind: 'add', path: bookAt(id), after };
}

function setTitle(id: string, title: unknown): SetWrite {
  return { kind: 'set', path: [...bookAt(id), 'title'], value: title };
}

type Shelf = {
  readonly details: { readonly room: unknown; readonly shelf: unknown };
  /** Every book the shelf has held, in or out, in list order. */
  readonly order: readonly string[];
  /** The books that are in. */
  readonly books: readonly {
    readonly id: string;
    readonly title: unknown;
    readonly readBy: readonly string[];
  }[];
  /** The books that were taken out. */
  readonly removed: readonly string[];
};

/** What `copy` holds, read from what's stored at each place. */
function showShelf(copy: SharedCopy): Shelf {
  const { values, orders } = saidBy(copy);
  function isIn(entry: Path): boolean {
    return values.get(`${JSON.stringify(entry)} here`) === true;
  }
  const order = orders.get(JSON.stringify(['books'])) ?? [];
  return {
    details: {
      room: values.get(JSON.stringify(['room'])),
      shelf: values.get(JSON.stringify(['shelf'])),
    },
    order,
    books: order
      .filter((id) => isIn(bookAt(id)))
      .map((id) => ({
        id,
        title: values.get(JSON.stringify([...bookAt(id), 'title'])),
        readBy: READERS.filter((reader) => isIn(readerAt(id, reader))),
      })),
    removed: order.filter((id) => !isIn(bookAt(id))),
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

/** Where a book may be put: after the last the shelf has held, first, or after any it has held. */
function places({ order }: Shelf): readonly (string | null)[] {
  return [order.at(-1) ?? null, null, ...order];
}

/** One write, or several made together as one change. */
type ShelfEdit = Write | { readonly kind: 'together'; readonly writes: readonly Write[] };

describeMerging<ShelfEdit, Shelf>('a bookshelf', {
  // Its edits are writes as `record` takes them, which may put a book after any other.
  placesAnywhere: true,
  edit: (copy, phone, edit) => record(copy, phone, edit.kind === 'together' ? edit.writes : [edit]),
  show: showShelf,
  opening: [
    { kind: 'set', path: ['room'], value: 'Hall' },
    {
      kind: 'together',
      writes: [
        addBook('b1', null),
        setTitle('b1', 'Emma'),
        { kind: 'add', path: readerAt('b1', 'ana') },
      ],
    },
    { kind: 'together', writes: [addBook('b2', 'b1'), setTitle('b2', 'Dune')] },
  ],
  edits: {
    // A detail of the shelf, or a book's title.
    set: ({ shown, pick }) =>
      pick(['title', 'detail']) === 'title'
        ? setTitle(pick(shown.books).id, pick(TITLES))
        : { kind: 'set', path: [pick(['room', 'shelf'])], value: pick(TITLES) },
    // A reader of a book, which has no place; a new book, in a place; or a book that was taken
    // out, again. That one names no place, so it keeps the one it had: a place a phone names for
    // an item that has one may move the item, which sharedDocument.test.ts shows.
    add: ({ shown, pick, fresh }) => {
      const what = pick(['reader', 'book', 'again']);
      if (what === 'reader') {
        return { kind: 'add', path: readerAt(pick(shown.books).id, pick(READERS)) };
      }
      if (what === 'again') return { kind: 'add', path: bookAt(pick(shown.removed)) };
      return addBook(`book-${String(fresh)}`, pick(places(shown)));
    },
    // A reader, whether or not the phone shows them, or a book with all it holds.
    remove: ({ shown, pick }) => {
      const book = pick(shown.books).id;
      return {
        kind: 'remove',
        path: pick(['reader', 'book']) === 'reader' ? readerAt(book, pick(READERS)) : bookAt(book),
      };
    },
    together: ({ shown, pick, fresh }) => {
      const id = `book-${String(fresh)}`;
      const old = pick(shown.books).id;
      return {
        kind: 'together',
        writes: [
          { kind: 'set', path: ['room'], value: pick(TITLES) },
          // Put after none, and the next after it. Neither names the last the shelf has held:
          // the kit takes a book put after that one to end last, which only one of a change can.
          addBook(id, null),
          setTitle(id, 'First'),
          setTitle(id, pick(TITLES)),
          { kind: 'add', path: readerAt(id, pick(READERS)) },
          addBook(`${id}-next`, id),
          { kind: 'set', path: ['room'], value: pick(TITLES) },
          // The removal replaces the title written before it, and not the one after.
          setTitle(old, pick(TITLES)),
          { kind: 'remove', path: bookAt(old) },
          setTitle(old, pick(TITLES)),
        ],
      };
    },
  },
  always: {},
  settled: {},
});

// The kit gives every book an id of its own, as an app's random ids do. A phone that breaks that
// rule may move a book, but never hide one, or leave two copies different.
it('lists every item once, the same everywhere, when phones add the same ids in any order', () => {
  const ids = ['a', 'b', 'c', 'd', 'e'];
  const order = fc.shuffledSubarray(ids, { minLength: ids.length });
  fc.assert(
    fc.property(fc.array(order, { minLength: 2, maxLength: 4 }), (orders) => {
      const copies = orders.map((added, phone) =>
        added.reduce<SharedCopy>(
          // Each after the last its phone added, as a phone that lists them puts a new one.
          (copy, id, index) =>
            record(copy, `phone-${String(phone)}`, [addBook(id, added[index - 1] ?? null)])!,
          emptyCopy(),
        ),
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
