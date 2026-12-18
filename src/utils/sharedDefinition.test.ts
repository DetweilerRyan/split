import { describe, expect, expectTypeOf, it } from 'vitest';
import { z } from 'zod';

import * as shared from './sharedDefinition';
import {
  type SharedCopy,
  type Write,
  emptyCopy,
  messageFor,
  readCopy,
  receive,
  record,
} from './sharedDocument';

const bookId = z
  .string()
  .regex(/^[a-z]+$/)
  .brand<'BookId'>();
const readerId = z.string().min(1).brand<'ReaderId'>();
type BookId = z.infer<typeof bookId>;
type ReaderId = z.infer<typeof readerId>;

/** The longest of the titles written at once, so the answer doesn't hang on which phone wrote it. */
function longest(written: readonly [string, ...(readonly string[])]): string {
  return written.reduce((a, b) => (b.length > a.length ? b : a));
}

const library = shared.document({
  values: {
    name: shared.value(z.string().min(1), { resolve: shared.either, fallback: 'A library' }),
    floors: shared.value(z.int().min(1), { resolve: (all) => Math.max(...all), fallback: 1 }),
  },
  tables: {
    books: shared.row({
      id: bookId,
      given: { by: shared.value(z.string(), { resolve: shared.either, fallback: 'Anon' }) },
      values: {
        title: shared.value(z.string().min(1), { resolve: longest, fallback: 'Untitled' }),
      },
    }),
    readers: shared.row({ id: readerId, given: {}, values: {} }),
  },
  links: {
    // Whether a reader has read a book: yes, if any phone said so at once with one that said no.
    read: shared.link('books', 'readers', z.boolean(), {
      resolve: (all) => all.some(Boolean),
      fallback: false,
    }),
  },
});

/** Reads the library as a new reader does, with no memory of another copy. */
function read(copy: SharedCopy) {
  return library.reader()(copy);
}

function written(copy: SharedCopy, phone: string, writes: readonly Write[]): SharedCopy {
  const after = record(copy, phone, writes);
  if (after === null) throw new Error('The writes were refused.');
  return after;
}
function addBook(id: string, title: unknown, by: unknown = 'Austen'): Write {
  return { kind: 'addRow', table: 'books', id, given: { by }, values: { title } };
}
function setTitle(id: string, title: unknown): Write {
  return { kind: 'setRow', table: 'books', id, values: { title } };
}
/** `a` and `b` once each has heard the other. */
function synced(a: SharedCopy, b: SharedCopy): readonly [SharedCopy, SharedCopy] {
  return [receive(a, messageFor(b, {})), receive(b, messageFor(a, {}))];
}

const emma = bookId.parse('emma');
const ana = readerId.parse('ana');
const shelf = written(emptyCopy(), 'a', [
  { kind: 'setValues', values: { name: 'Hall', floors: 2 } },
  addBook('emma', 'Emma'),
  addBook('dune', 'Dune', 'Herbert'),
  { kind: 'addRow', table: 'readers', id: 'ana', given: {}, values: {} },
]);

describe('what a description types', () => {
  it('gives each value, row and link the type its schema reads, with nothing to check again', () => {
    type Library = shared.InferShown<typeof library>;
    const shown = read(shelf);

    expectTypeOf(shown).toEqualTypeOf<Library>();
    expectTypeOf(shown.values).toEqualTypeOf<{ readonly name: string; readonly floors: number }>();
    expectTypeOf(shown.tables.books).toEqualTypeOf<
      readonly {
        readonly id: BookId;
        readonly given: { readonly by: string };
        readonly values: { readonly title: string };
      }[]
    >();
    expectTypeOf(shown.tables.readers[0]?.id).toEqualTypeOf<ReaderId | undefined>();
    expectTypeOf(shown.links.read).toEqualTypeOf<(from: BookId, to: ReaderId) => boolean>();
  });

  it('refuses a name the description doesn’t have, and an id of the wrong table', () => {
    const shown = read(shelf);

    // @ts-expect-error -- `naem` isn't a value of the document.
    void shown.values.naem;
    // @ts-expect-error -- a row has no `titel`.
    void shown.tables.books[0]?.values.titel;
    // @ts-expect-error -- a reader's id isn't a book's.
    shown.links.read(ana, ana);
    expect(shown.links.read(emma, ana)).toBe(false);
  });

  it('refuses a description whose link names a table it lacks, or whose fallback isn’t the schema’s', () => {
    shared.document({
      values: {},
      tables: { books: shared.row({ id: bookId, given: {}, values: {} }) },
      links: {
        // @ts-expect-error -- there's no `shelves` table.
        on: shared.link('books', 'shelves', z.boolean(), {
          resolve: shared.either,
          fallback: false,
        }),
      },
    });
    // @ts-expect-error -- the fallback of a number is a number.
    shared.value(z.number(), { resolve: shared.either, fallback: 'none' });
    expect(true).toBe(true);
  });
});

describe('reading through a description', () => {
  it('gives what the copy holds, in list order', () => {
    const shown = read(shelf);

    expect(shown.values).toStrictEqual({ name: 'Hall', floors: 2 });
    expect(shown.tables.books).toStrictEqual([
      { id: 'emma', given: { by: 'Austen' }, values: { title: 'Emma' } },
      { id: 'dune', given: { by: 'Herbert' }, values: { title: 'Dune' } },
    ]);
    expect(shown.tables.readers).toStrictEqual([{ id: 'ana', given: {}, values: {} }]);
  });

  it('shows the fallback for a value nobody wrote, or that fails its schema, and keeps what’s stored', () => {
    const odd = written(emptyCopy(), 'a', [
      { kind: 'setValues', values: { name: '', floors: 'many' } },
      addBook('emma', 7, 9),
    ]);
    const shown = read(odd);

    expect(shown.values).toStrictEqual({ name: 'A library', floors: 1 });
    expect(shown.tables.books).toStrictEqual([
      { id: 'emma', given: { by: 'Anon' }, values: { title: 'Untitled' } },
    ]);
    expect(read(emptyCopy()).values).toStrictEqual({ name: 'A library', floors: 1 });
    // What failed its check is still stored, for an app that can read it.
    expect(JSON.stringify(odd.state)).toContain('"many"');
  });

  it('leaves out a row whose id isn’t one, and a removed row', () => {
    const copy = written(shelf, 'a', [
      addBook('Not An Id', 'x'),
      { kind: 'removeRow', table: 'books', id: 'dune' },
    ]);

    expect(read(copy).tables.books.map(({ id }) => id)).toStrictEqual(['emma']);
  });

  it('resolves writes made at once as each value says, the same on both copies', () => {
    const [left, right] = synced(
      written(shelf, 'b', [
        setTitle('emma', 'Emma, a novel'),
        { kind: 'setValues', values: { floors: 5 } },
      ]),
      written(shelf, 'c', [
        setTitle('emma', 'Emma!'),
        { kind: 'setValues', values: { floors: 3 } },
      ]),
    );

    for (const copy of [left, right]) {
      const shown = read(copy);
      // The longest title and the most floors, whichever phone's id sorts last.
      expect(shown.tables.books[0]?.values.title).toBe('Emma, a novel');
      expect(shown.values.floors).toBe(5);
    }
  });

  it('gives `either` the write `readCopy` shows, on both copies, whichever arrived first', () => {
    function named(text: string): Write {
      return { kind: 'setValues', values: { name: text } };
    }
    const [left, right] = synced(
      written(shelf, 'z', [named('Zed')]),
      written(shelf, 'b', [named('Bee')]),
    );

    for (const copy of [left, right]) {
      expect(read(copy).values.name).toBe('Zed');
      expect(readCopy(copy).values.name).toBe('Zed');
    }
  });

  it('hands a resolver the same writes in the same order on every copy', () => {
    const seen: (readonly number[])[] = [];
    const counted = shared.document({
      values: {
        floors: shared.value(z.number(), {
          resolve(all) {
            seen.push(all);
            return all[0];
          },
          fallback: 0,
        }),
      },
      tables: {},
      links: {},
    });
    function floors(count: number): Write {
      return { kind: 'setValues', values: { floors: count } };
    }
    const [left, right] = synced(
      written(shelf, 'z', [floors(9)]),
      written(shelf, 'b', [floors(4)]),
    );
    counted.reader()(left);
    counted.reader()(right);

    expect(seen).toStrictEqual([
      [4, 9],
      [4, 9],
    ]);
  });

  it('resolves only among writes that pass the schema', () => {
    const [left] = synced(
      written(shelf, 'b', [setTitle('emma', 'Emma!')]),
      // A longer title, but not one: it would win if it were counted.
      written(shelf, 'c', [setTitle('emma', { text: 'Emma, a very long title' })]),
    );

    expect(read(left).tables.books[0]?.values.title).toBe('Emma!');
  });

  it('resolves a link, and gives its fallback when it was never set', () => {
    const link: Write = {
      kind: 'setLink',
      link: 'read',
      from: { table: 'books', id: 'emma' },
      to: { table: 'readers', id: 'ana' },
      value: true,
    };
    const [left, right] = synced(
      written(shelf, 'b', [link]),
      written(shelf, 'c', [{ ...link, value: false }]),
    );

    expect(read(shelf).links.read(emma, ana)).toBe(false);
    expect(read(left).links.read(emma, ana)).toBe(true);
    expect(read(right).links.read(emma, ana)).toBe(true);
  });
});

describe('what stays the same object', () => {
  it('gives the same object for a copy read twice', () => {
    const reading = library.reader();
    expect(reading(shelf)).toBe(reading(shelf));
  });

  it('keeps one reader’s memory apart from another’s, so each room keeps its own', () => {
    const [one, other] = [library.reader(), library.reader()];
    const before = one(shelf);
    other(written(emptyCopy(), 'z', [addBook('kim', 'Kim')]));

    expect(one(shelf)).toBe(before);
    // A row shows the same to both, since they share what each stored row shows.
    expect(other(shelf).tables.books[0]).toBe(before.tables.books[0]);
  });

  it('keeps every row but the one that changed, and every table but its own', () => {
    const read = library.reader();
    const before = read(shelf);
    const after = read(written(shelf, 'a', [setTitle('dune', 'Dune Messiah')]));

    expect(after.tables.books[0]).toBe(before.tables.books[0]);
    expect(after.tables.books[1]).not.toBe(before.tables.books[1]);
    expect(after.tables.books[1]?.given).toStrictEqual({ by: 'Herbert' });
    expect(after.tables.readers).toBe(before.tables.readers);
    expect(after.values).toBe(before.values);
  });

  it('keeps every table when only a link changed, and then only a value of the document', () => {
    const read = library.reader();
    const before = read(shelf);
    const linkedCopy = written(shelf, 'a', [
      {
        kind: 'setLink',
        link: 'read',
        from: { table: 'books', id: 'emma' },
        to: { table: 'readers', id: 'ana' },
        value: true,
      },
    ]);
    const linked = read(linkedCopy);
    const renamed = read(
      written(linkedCopy, 'a', [{ kind: 'setValues', values: { name: 'Study' } }]),
    );

    expect(linked).not.toBe(before);
    expect(linked.tables).toBe(before.tables);
    expect(linked.values).toBe(before.values);
    expect(linked.links.read(emma, ana)).toBe(true);
    expect(renamed.tables).toBe(before.tables);
    expect(renamed.values).not.toBe(before.values);
  });

  it('keeps everything when a change arrives that shows nothing new', () => {
    const read = library.reader();
    const before = read(shelf);
    // The same name again, from another phone: stored anew, and shown the same.
    const again = read(written(shelf, 'b', [{ kind: 'setValues', values: { name: 'Hall' } }]));

    expect(again.values).toBe(before.values);
    expect(again.tables).toBe(before.tables);
  });

  it('checks a stored value once, however often the copy changes around it', () => {
    let checks = 0;
    const counted = shared.document({
      values: {
        name: shared.value(
          z.string().refine(() => {
            checks += 1;
            return true;
          }),
          { resolve: shared.either, fallback: '' },
        ),
      },
      tables: {},
      links: {},
    });
    const readCounted = counted.reader();
    readCounted(shelf);
    readCounted(written(shelf, 'a', [addBook('kim', 'Kim')]));
    readCounted(written(shelf, 'b', [{ kind: 'setValues', values: { floors: 9 } }]));
    // Another reader of the same description shares what was checked.
    counted.reader()(shelf);

    expect(checks).toBe(1);
  });
});
