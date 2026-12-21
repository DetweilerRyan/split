import { assert, describe, expect, expectTypeOf, it } from 'vitest';
import { z } from 'zod';

import * as shared from './sharedDefinition';
import {
  type SharedCopy,
  type Write,
  emptyCopy,
  joinCopies,
  loadCopy,
  messageFor,
  readCopy,
  receive,
  record,
  storable,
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
      actions: (book) => ({
        retitle: (title: string) => (title === '' ? null : book.set({ title })),
        pulp: () => book.remove(),
      }),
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
  actions: (doc) => ({
    /** Adds a book by a new author, or refuses one whose author is already on the shelf. */
    shelve: (id: BookId, title: string, by: string) =>
      doc.shown.tables.books.some((book) => book.given.by === by)
        ? null
        : [doc.tables.books.add(id, { by }, { title })],
    /** Marks every book read by `reader`, and grows the library a floor. */
    readAll: (reader: ReaderId) => [
      ...doc.shown.tables.books.map((book) => doc.links.read(book.id, reader, true)),
      doc.set({ floors: doc.shown.values.floors + 1 }),
    ],
    rewrite: (id: BookId, title: string) => [doc.tables.books.row(id).set({ title })],
  }),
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

  it('gives `either` a write of null, as `readCopy` shows it', () => {
    expect(shared.either(['a', null])).toBeNull();
    expect(shared.either([null, 'a'])).toBe('a');
    expect(shared.either([false])).toBe(false);
  });

  it('resolves a write its schema reads as undefined, and doesn’t take it for no write', () => {
    const blank = shared.value(z.string().optional().catch(undefined), {
      resolve: (all) => (all.length === 2 ? 'both' : 'one'),
      fallback: 'never written',
    });

    expect(blank.shown([5, 'a'])).toBe('both');
    expect(blank.shown([])).toBe('never written');
  });

  it.each(['constructor', 'toString', 'valueOf', 'hasOwnProperty'])(
    'reads a value, a row’s value and what a row is given named %s',
    (name) => {
      const text = shared.value(z.string(), { resolve: shared.either, fallback: 'none' });
      const odd = shared.document({
        values: { [name]: text },
        tables: {
          books: shared.row({ id: bookId, given: { [name]: text }, values: { [name]: text } }),
        },
        links: {},
      });
      const unset = written(emptyCopy(), 'a', [
        { kind: 'addRow', table: 'books', id: 'emma', given: {}, values: {} },
      ]);
      const set = written(emptyCopy(), 'a', [
        { kind: 'setValues', values: { [name]: 'x' } },
        {
          kind: 'addRow',
          table: 'books',
          id: 'emma',
          given: { [name]: 'y' },
          values: { [name]: 'z' },
        },
      ]);

      expect(odd.reader()(unset)).toMatchObject({
        values: { [name]: 'none' },
        tables: { books: [{ given: { [name]: 'none' }, values: { [name]: 'none' } }] },
      });
      expect(odd.reader()(set)).toMatchObject({
        values: { [name]: 'x' },
        tables: { books: [{ given: { [name]: 'y' }, values: { [name]: 'z' } }] },
      });
    },
  );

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

  it('keeps every row and value when a copy is merged with one loaded from storage', () => {
    const settings = z.object({ open: z.boolean(), hours: z.array(z.number()) });
    const place = shared.document({
      values: {
        settings: shared.value(settings, {
          resolve: shared.either,
          fallback: { open: false, hours: [] },
        }),
      },
      tables: {
        books: shared.row({
          id: bookId,
          given: { by: shared.value(z.string(), { resolve: shared.either, fallback: 'Anon' }) },
          values: { title: shared.value(z.string(), { resolve: shared.either, fallback: '' }) },
        }),
      },
      links: {},
    });
    const copy = written(shelf, 'a', [
      { kind: 'setValues', values: { settings: { open: true, hours: [9, 17] } } },
    ]);
    const see = place.reader();
    const before = see(copy);
    // What a device stored comes back as new objects throughout, and so does a join with it.
    const stored = loadCopy(structuredClone<unknown>(copy));
    assert(stored !== null);
    const joined = joinCopies(copy, stored);
    const after = see(joined);

    expect(joined.state.tables.books).not.toBe(copy.state.tables.books);
    expect(after.tables.books[0]).toBe(before.tables.books[0]);
    expect(after.tables.books).toBe(before.tables.books);
    expect(after.tables).toBe(before.tables);
    expect(after.values).toBe(before.values);
    // And again from the joined copy, with nothing compared twice.
    expect(see(written(joined, 'a', [setTitle('dune', 'Dune Messiah')])).tables.books[0]).toBe(
      before.tables.books[0],
    );
  });

  it('keeps the parts of a value that show the same when another part changed', () => {
    const settings = z.object({ open: z.boolean(), hours: z.array(z.number()) });
    const place = shared.document({
      values: {
        settings: shared.value(settings, {
          resolve: shared.either,
          fallback: { open: false, hours: [] },
        }),
      },
      tables: {},
      links: {},
    });
    const see = place.reader();
    function set(open: boolean, hours: readonly number[]) {
      const values = { settings: { open, hours } };
      return see(written(emptyCopy(), 'a', [{ kind: 'setValues', values }]));
    }
    const before = set(true, [9, 17]);
    const shut = set(false, [9, 17]);
    const later = set(false, [9, 18]);

    expect(shut.values.settings).toStrictEqual({ open: false, hours: [9, 17] });
    expect(shut.values.settings).not.toBe(before.values.settings);
    expect(shut.values.settings.hours).toBe(before.values.settings.hours);
    expect(later.values.settings.hours).toStrictEqual([9, 18]);
    expect(later.values.settings.hours).not.toBe(shut.values.settings.hours);
  });

  it('gives a value anew when it lost a part, though every part it has left shows the same', () => {
    const place = shared.document({
      values: {
        sign: shared.value(z.object({ text: z.string(), colour: z.string().optional() }), {
          resolve: shared.either,
          fallback: { text: '' },
        }),
      },
      tables: {},
      links: {},
    });
    const see = place.reader();
    function set(sign: object) {
      return see(written(emptyCopy(), 'a', [{ kind: 'setValues', values: { sign } }]));
    }
    set({ text: 'Open', colour: 'red' });

    expect(set({ text: 'Open' }).values.sign).toStrictEqual({ text: 'Open' });
  });

  it('gives a row anew when it shows something else, and a value that isn’t a plain object as it is', () => {
    const see = library.reader();
    const before = see(shelf);
    const stored = loadCopy(
      structuredClone<unknown>(written(shelf, 'a', [setTitle('dune', 'Dune II')])),
    );
    assert(stored !== null);
    const after = see(stored);

    expect(after.tables.books[0]).toBe(before.tables.books[0]);
    expect(after.tables.books[1]).toStrictEqual({
      id: 'dune',
      given: { by: 'Herbert' },
      values: { title: 'Dune II' },
    });
    expect(after.tables.books[1]?.given).toBe(before.tables.books[1]?.given);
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

describe('what a reader gives is frozen', () => {
  /** Each plain list and plain object in `value`, at any depth, that isn't frozen: by its path. */
  function unfrozenIn(value: unknown, path = '$'): readonly string[] {
    if (typeof value !== 'object' || value === null) return [];
    const proto: unknown = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== Array.prototype) return [];
    const inside = Object.entries(value).flatMap(([key, part]) =>
      unfrozenIn(part, `${path}.${key}`),
    );
    return Object.isFrozen(value) ? inside : [path, ...inside];
  }

  const settings = z.object({ open: z.boolean(), hours: z.array(z.number()) });
  const place = shared.document({
    values: {
      settings: shared.value(settings, {
        resolve: shared.either,
        fallback: { open: false, hours: [] },
      }),
      raw: shared.value(z.unknown(), { resolve: shared.either, fallback: undefined }),
    },
    tables: {
      books: shared.row({
        id: bookId,
        given: { by: shared.value(z.string(), { resolve: shared.either, fallback: 'Anon' }) },
        values: { title: shared.value(z.string(), { resolve: shared.either, fallback: '' }) },
      }),
    },
    links: {},
  });
  const filled = written(shelf, 'a', [
    {
      kind: 'setValues',
      values: { settings: { open: true, hours: [9, 17] }, raw: { deep: [{ er: 1 }] } },
    },
  ]);

  it('freezes the document, its values, each list, each row and what’s inside each', () => {
    const shown = place.reader()(filled);

    expect(unfrozenIn(shown)).toStrictEqual([]);
    expect(Object.isFrozen(shown.tables.books)).toBe(true);
    expect(Object.isFrozen(shown.tables.books[0]?.values)).toBe(true);
    expect(Object.isFrozen(shown.values.settings.hours)).toBe(true);
    expect(() => {
      Object.assign(shown.values.settings, { open: false });
    }).toThrow(TypeError);
  });

  it('freezes a fallback, and a document nobody has written to', () => {
    const shown = place.reader()(emptyCopy());

    expect(unfrozenIn(shown)).toStrictEqual([]);
    expect(Object.isFrozen(shown.values.settings.hours)).toBe(true);
  });

  it('freezes what a change or a merge made anew, and what it kept', () => {
    const see = place.reader();
    see(filled);
    const changed = see(written(filled, 'a', [setTitle('dune', 'Dune II')]));
    const stored = loadCopy(structuredClone<unknown>(filled));
    assert(stored !== null);

    expect(unfrozenIn(changed)).toStrictEqual([]);
    expect(unfrozenIn(see(joinCopies(filled, stored)))).toStrictEqual([]);
  });

  it('freezes all a `show` step gives, on a first read and when part of it is rebuilt', () => {
    const seen = place.show(({ values, tables }) => ({
      open: values.settings.open,
      note: { hours: values.settings.hours, list: [{ a: 1 }] },
      titles: tables.books.map(({ id, values: { title } }) => ({ id, title, tags: [title] })),
    }));
    const see = seen.reader();
    const first = see(filled);
    const rebuilt = see(written(filled, 'a', [setTitle('dune', 'Dune II')]));

    expect(unfrozenIn(first)).toStrictEqual([]);
    expect(unfrozenIn(rebuilt)).toStrictEqual([]);
    expect(rebuilt.titles[0]).toBe(first.titles[0]);
    expect(() => {
      Object.assign(rebuilt.titles[1] ?? {}, { title: 'x' });
    }).toThrow(TypeError);
  });

  it('leaves a value that isn’t plain as it is, and freezes what’s beside it', () => {
    const seen = place.show(() => ({ link: new URL('https://a.example/'), beside: { a: 1 } }));
    const shown = seen.reader()(filled);

    expect(Object.isFrozen(shown.link)).toBe(false);
    expect(Object.isFrozen(shown.beside)).toBe(true);
    expect(Object.isFrozen(shown)).toBe(true);
  });

  it('freezes what’s inside a part `show` froze only on top', () => {
    const seen = place.show(() => Object.freeze({ inner: { list: [{ a: 1 }] } }));
    const shown = seen.reader()(filled);

    expect(unfrozenIn(shown)).toStrictEqual([]);
    expect(Object.isFrozen(shown.inner.list[0])).toBe(true);
  });

  it('freezes a link’s value, and its fallback, so neither it nor the copy can be changed', () => {
    const linked = shared.document({
      values: {},
      tables: {
        books: shared.row({ id: bookId, given: {}, values: {} }),
      },
      links: {
        notes: shared.link('books', 'books', z.unknown(), {
          resolve: shared.either,
          fallback: { none: [0] },
        }),
      },
    });
    const [emma, dune] = [bookId.parse('emma'), bookId.parse('dune')];
    const copy = written(emptyCopy(), 'a', [
      { kind: 'addRow', table: 'books', id: emma, given: {}, values: {} },
      { kind: 'addRow', table: 'books', id: dune, given: {}, values: {} },
      {
        kind: 'setLink',
        link: 'notes',
        from: { table: 'books', id: emma },
        to: { table: 'books', id: dune },
        value: { deep: [1] },
      },
    ]);
    const { links } = linked.reader()(copy);

    expect(unfrozenIn(links.notes(emma, dune))).toStrictEqual([]);
    expect(unfrozenIn(links.notes(dune, emma))).toStrictEqual([]);
    expect(Object.isFrozen(links.notes(emma, dune))).toBe(true);
    expect(JSON.stringify(copy.state)).toContain('{"deep":[1]}');
  });

  it('gives a URL that isn’t the copy’s own, and the same one each time, wherever it’s held', () => {
    const linked = shared.document({
      values: {
        site: shared.value(z.instanceof(URL).nullable(), {
          resolve: shared.either,
          fallback: null,
        }),
      },
      tables: {
        books: shared.row({
          id: bookId,
          given: {
            site: shared.value(z.instanceof(URL).nullable(), {
              resolve: shared.either,
              fallback: null,
            }),
          },
          values: {
            site: shared.value(z.instanceof(URL).nullable(), {
              resolve: shared.either,
              fallback: null,
            }),
          },
        }),
      },
      links: {},
    });
    const site = new URL('https://a.example/menu');
    const emma = bookId.parse('emma');
    const copy = written(emptyCopy(), 'a', [
      { kind: 'setValues', values: { site } },
      { kind: 'addRow', table: 'books', id: emma, given: { site }, values: { site } },
    ]);
    const before = JSON.stringify(storable(copy));
    const see = linked.reader();
    const shown = see(copy);
    const [book] = shown.tables.books;
    const given = [shown.values.site, book?.given.site, book?.values.site];
    const later = see(written(copy, 'a', [{ kind: 'setValues', values: { other: 1 } }]));

    expect(later.values.site).toBe(shown.values.site);
    expect(later.tables.books[0]).toBe(book);
    for (const each of given) {
      assert(each instanceof URL);
      each.pathname = '/changed';
    }
    expect(JSON.stringify(storable(copy))).toBe(before);
    // The copy still holds what was written. What was changed is this phone's lent one, which
    // every reader of the description shares, so it shows changed here and is never sent.
    expect(readCopy(copy).values.site).toStrictEqual(new URL('https://a.example/menu'));
  });

  it('freezes a value that holds itself, on a first read', () => {
    const seen = place.show(() => {
      const loop: { self?: unknown; list: unknown[] } = { list: [] };
      loop.self = loop;
      loop.list.push(loop);
      return loop;
    });
    const shown = seen.reader()(filled);

    expect(Object.isFrozen(shown)).toBe(true);
    expect(Object.isFrozen(shown.list)).toBe(true);
  });
});

describe('a list whose items have ids', () => {
  type Card = { readonly id: string | number; readonly face: string };
  /** A reader of a document that shows the cards `deal` makes of its one number. */
  function dealing<Item>(deal: (n: number) => readonly Item[]) {
    const dealt = shared
      .document({
        values: { n: shared.value(z.number(), { resolve: shared.either, fallback: 0 }) },
        tables: {},
        links: {},
      })
      .show(({ values }) => deal(values.n));
    const see = dealt.reader();
    return (n: number) => see(written(emptyCopy(), 'a', [{ kind: 'setValues', values: { n } }]));
  }
  function cards(...ids: readonly (string | number)[]): readonly Card[] {
    return ids.map((id) => ({ id, face: `card ${String(id)}` }));
  }

  it('keeps each item after one that was removed', () => {
    const see = dealing((n) => cards('a', 'b', 'c').slice(n));
    const [, b, c] = see(0);
    const after = see(1);

    expect(after).toStrictEqual(cards('b', 'c'));
    expect(after[0]).toBe(b);
    expect(after[1]).toBe(c);
  });

  it('keeps each item after one that was added before the end, and when they change places', () => {
    const see = dealing(
      (n) => [cards('b', 'c'), cards('a', 'b', 'c'), cards('c', 'a', 'b')][n] ?? [],
    );
    const [b, c] = see(0);
    const [a, ...rest] = see(1);
    const moved = see(2);

    expect(rest).toStrictEqual([b, c]);
    expect(rest[0]).toBe(b);
    expect(moved).toStrictEqual(cards('c', 'a', 'b'));
    expect([moved[0], moved[1], moved[2]].map((each) => [c, a, b].includes(each))).toStrictEqual([
      true,
      true,
      true,
    ]);
    expect(moved[0]).toBe(c);
  });

  it('gives an item anew when it shows something else under the same id', () => {
    const see = dealing((n) => [{ id: 'a', face: n === 0 ? 'up' : 'down' }, ...cards('b')]);
    const [, b] = see(0);
    const after = see(1);

    expect(after[0]).toStrictEqual({ id: 'a', face: 'down' });
    expect(after[1]).toBe(b);
  });

  it('matches by number ids, and tells 1 from the text 1', () => {
    const see = dealing((n) => (n === 0 ? cards(0, 1, '1') : cards(1, '1')));
    const [, one, text] = see(0);
    const after = see(1);

    expect(after[0]).toBe(one);
    expect(after[1]).toBe(text);
  });

  it('matches by place when two items share an id, and still gives what a fresh read would', () => {
    const see = dealing((n) => (n === 0 ? cards('a', 'b', 'b') : cards('b', 'b')));
    const before = see(0);
    const after = see(1);

    expect(after).toStrictEqual(cards('b', 'b'));
    // By place: the first is compared with what was first, which showed something else.
    expect(after[0]).not.toBe(before[1]);
    expect(after[1]).toBe(before[1]);
  });

  it('matches by place when an item has no id of its own, or one that isn’t text or a number', () => {
    const inherited: Card = Object.assign(Object.create({ id: 'a' }) as Card, { face: 'card a' });
    const odd = dealing((n) => [inherited, ...cards('b')].slice(n));
    const nested = dealing((n) =>
      [
        { id: { n: 1 }, face: 'x' },
        { id: { n: 2 }, face: 'y' },
      ].slice(n),
    );
    const [, b] = odd(0);
    const [, y] = nested(0);

    expect(odd(1)).toStrictEqual(cards('b'));
    expect(odd(1)[0]).not.toBe(b);
    expect(nested(1)[0]).not.toBe(y);
    expect(nested(1)).toStrictEqual([{ id: { n: 2 }, face: 'y' }]);
  });

  it('keeps the whole list when it lists the same items', () => {
    const see = dealing(() => cards('a', 'b'));

    expect(see(1)).toBe(see(0));
  });

  it('matches by place when only the new list has two items that share an id, or one with none', () => {
    for (const odd of [{ id: 'a', n: 9 }, { n: 9 }]) {
      const lists = [
        [
          { id: 'a', n: 1 },
          { id: 'b', n: 2 },
        ],
        [{ id: 'b', n: 2 }, { id: 'a', n: 1 }, odd],
      ];
      const see = dealing((n) => lists[n] ?? []);
      const before = see(0);
      const after = see(1);

      expect(after).toStrictEqual(lists[1]);
      // By place, so neither matches: by id, each would be the one before.
      expect(after[0]).not.toBe(before[1]);
      expect(after[1]).not.toBe(before[0]);
    }
  });
});

describe('what a reader never gives', () => {
  /** A reader of a document with one number, shown as `seen` makes of it. */
  function reading<Seen>(seen: (n: number) => Seen) {
    const numbered = shared
      .document({
        values: { n: shared.value(z.number(), { resolve: shared.either, fallback: 0 }) },
        tables: {},
        links: {},
      })
      .show(({ values }) => seen(values.n));
    const see = numbered.reader();
    return (n: number) => see(written(emptyCopy(), 'a', [{ kind: 'setValues', values: { n } }]));
  }

  it('keeps as one an object that a new result holds in two places, when all of it is new', () => {
    const see = reading((n) => {
      const one = { n, list: [n] };
      return { x: one, y: one, both: [one, one] };
    });
    see(1);
    const after = see(2);

    expect(after.x).toBe(after.y);
    expect(after.both[0]).toBe(after.x);
    expect(after.both[1]).toBe(after.x);
  });

  it('gives back the object and the list `show` made, when none of the last is kept in them', () => {
    const made: object[] = [];
    const see = reading((n) => {
      const one = { n, list: [n] };
      made.push(one, one.list);
      return one;
    });
    see(1);
    const after = see(2);

    expect(made.at(-2)).toBe(after);
    expect(made.at(-1)).toBe(after.list);
  });

  it('keeps a part of an object that’s otherwise new, and a part of a list', () => {
    const see = reading((n) => ({ n, same: { a: 1 }, list: [{ a: 1 }, { n }] }));
    const before = see(1);
    const after = see(2);

    expect(after).toStrictEqual({ n: 2, same: { a: 1 }, list: [{ a: 1 }, { n: 2 }] });
    expect(after.same).toBe(before.same);
    expect(after.list[0]).toBe(before.list[0]);
  });

  it('keeps a date or a URL that’s the same one, though another object, and gives one that differs', () => {
    const see = reading((n) => ({
      n,
      on: Temporal.PlainDate.from('2026-12-19'),
      at: new URL('https://a.example/'),
      moved: Temporal.PlainDate.from('2026-12-19').add({ days: n }),
      text: n === 1 ? Temporal.PlainDate.from('2026-12-19') : '2026-12-19',
    }));
    const before = see(1);
    const after = see(2);

    expect(after.on).toBe(before.on);
    expect(after.at).toBe(before.at);
    expect(after.moved).not.toBe(before.moved);
    expect(after.moved).toStrictEqual(Temporal.PlainDate.from('2026-12-21'));
    expect(after.text).toBe('2026-12-19');
  });

  it('gives 0 for minus 0, or the other way, in an object or a list', () => {
    const see = reading((n) => ({ rounded: Math.round(n), list: [Math.round(n)] }));
    see(0.4);
    const after = see(-0.4);

    expect(Object.is(after.rounded, -0)).toBe(true);
    expect(Object.is(after.list[0], -0)).toBe(true);
  });

  it('gives 0 for minus 0 in an object that holds nothing else', () => {
    const see = reading((n) => ({ rounded: Math.round(n) }));
    see(0.4);

    expect(Object.is(see(-0.4).rounded, -0)).toBe(true);
  });

  it('keeps what holds a number that isn’t one, which equals nothing', () => {
    const see = reading((n) => ({ ratio: n / n, list: [n / n] }));

    expect(see(0)).toBe(see(0));
    expect(see(0).ratio).toBeNaN();
  });

  it('gives a list with a gap where the new one has a value', () => {
    // oxlint-disable-next-line no-sparse-arrays -- a gap is what's being told from a value.
    const see = reading((n) => (n === 0 ? [, 1] : [5, 1]));
    see(0);

    expect(see(1)).toStrictEqual([5, 1]);
    expect(0 in see(0)).toBe(false);
  });

  it('gives a list with a gap where the new one has undefined there', () => {
    // oxlint-disable-next-line no-sparse-arrays -- a gap is what's being told from undefined.
    const see = reading((n) => (n === 0 ? [, 1] : [undefined, 1]));
    see(0);

    expect(0 in see(1)).toBe(true);
  });

  it('gives a plain list for one that carries more than its items, or is of another kind', () => {
    // A kind of list of its own, as a class that extends Array makes.
    const stack = Object.create(Array.prototype) as object;
    const found = reading((n) => /\d/.exec(n === 0 ? 'xa1' : 'b1'));
    const tagged = reading((n) => Object.assign([1], { tag: n }));
    const stacked = reading((n) =>
      n === 0 ? [1] : (Object.setPrototypeOf([1], stack) as unknown),
    );
    found(0);
    tagged(1);
    stacked(0);

    expect(found(1)?.input).toBe('b1');
    expect(tagged(2).tag).toBe(2);
    expect(Object.getPrototypeOf(stacked(1))).toBe(stack);
  });

  it('gives a list that differs only under a symbol or a hidden key', () => {
    const mark = Symbol('mark');
    const marked = reading((n) => Object.assign([1], { [mark]: n }));
    const hidden = reading((n) => Object.defineProperty([1], 'n', { value: n }));
    marked(1);
    hidden(1);

    expect(marked(2)[mark]).toBe(2);
    expect(Object.getOwnPropertyDescriptor(hidden(2), 'n')?.value).toBe(2);
  });

  it('gives a list with no prototype as it is', () => {
    const see = reading((n) => (n === 0 ? [1] : (Object.setPrototypeOf([1], null) as unknown)));
    see(0);

    expect(Object.getPrototypeOf(see(1))).toBeNull();
  });

  it('gives a getter as a getter', () => {
    const see = reading((n) => ({
      n,
      get twice() {
        return n * 2;
      },
    }));
    see(1);

    expect(typeof Object.getOwnPropertyDescriptor(see(2), 'twice')?.get).toBe('function');
  });

  it('gives an object’s keys in the earlier order', () => {
    const see = reading((n) => (n === 0 ? { a: 1, b: 2 } : { b: 2, a: 1 }));
    see(0);

    expect(Object.keys(see(1))).toStrictEqual(['b', 'a']);
  });

  it('gives an earlier object for one that differs under a symbol or a hidden key', () => {
    const mark = Symbol('mark');
    const see = reading((n) => ({ a: 1, [mark]: n }));
    const hidden = reading((n) => Object.defineProperty({ a: 1 }, 'n', { value: n }));
    see(1);
    hidden(1);

    expect(see(2)[mark]).toBe(2);
    expect(Object.getOwnPropertyDescriptor(hidden(2), 'n')?.value).toBe(2);
  });

  it('gives an object with a prototype for one with none, or a class’s for a plain one', () => {
    const see = reading((n) =>
      n === 0 ? { a: 1 } : Object.assign(Object.create(null) as object, { a: 1 }),
    );
    const instance = reading((n) =>
      n === 0 ? { href: 'https://a.example/' } : new URL('https://a.example/'),
    );
    see(0);
    instance(0);

    expect(Object.getPrototypeOf(see(1))).toBeNull();
    expect(instance(1)).toBeInstanceOf(URL);
  });
});

describe('actions', () => {
  const dune = bookId.parse('dune');

  it('types each action by its part, made by a phone on a copy', () => {
    const books = library.rows.books(shelf, 'a', emma);

    expectTypeOf(library.rows.books).parameter(2).toEqualTypeOf<BookId>();
    expectTypeOf(books.retitle).toEqualTypeOf<(title: string) => SharedCopy | null>();
    expectTypeOf(books.pulp).toEqualTypeOf<() => SharedCopy | null>();
    expectTypeOf(library.act(shelf, 'a').readAll).toEqualTypeOf<
      (reader: ReaderId) => SharedCopy | null
    >();
    // @ts-expect-error -- readers have no actions.
    void library.rows.readers(shelf, 'a', ana).retitle;
    // @ts-expect-error -- a title is text.
    books.retitle(7);
    // @ts-expect-error -- a reader's id isn't a book's.
    library.rows.books(shelf, 'a', ana);
    expect(Object.keys(books)).toStrictEqual(['retitle', 'pulp']);
  });

  it('refuses, at the type check, a write of a name or a type the description lacks', () => {
    shared.row({
      id: bookId,
      given: {},
      values: { title: shared.value(z.string(), { resolve: shared.either, fallback: '' }) },
      actions: (book) => ({
        // @ts-expect-error -- a book has no `titel`.
        misspelt: () => book.set({ titel: 'x' }),
        // @ts-expect-error -- a title is text.
        mistyped: () => book.set({ title: 7 }),
        fine: () => book.set({ title: 'x' }),
      }),
    });
    expect(true).toBe(true);
  });

  it('makes a row’s action on the row named, and leaves the copy it was given alone', () => {
    const after = library.rows.books(shelf, 'b', dune).retitle('Dune Messiah');

    assert(after !== null);
    expect(read(after).tables.books.map(({ values }) => values.title)).toStrictEqual([
      'Emma',
      'Dune Messiah',
    ]);
    expect(read(shelf).tables.books[1]?.values.title).toBe('Dune');
  });

  it('changes nothing when an action refuses', () => {
    const persuasion = bookId.parse('persuasion');

    expect(library.rows.books(shelf, 'b', dune).retitle('')).toBeNull();
    expect(library.act(shelf, 'b').shelve(persuasion, 'Persuasion', 'Austen')).toBeNull();
  });

  it('removes a row for good', () => {
    const after = library.rows.books(shelf, 'b', dune).pulp();

    assert(after !== null);
    expect(read(after).tables.books.map(({ id }) => id)).toStrictEqual(['emma']);
  });

  it('gives a document’s action what the copy shows, and records all its writes as one change', () => {
    const after = library.act(shelf, 'b').readAll(ana);

    assert(after !== null);
    const shown = read(after);
    expect([shown.links.read(emma, ana), shown.links.read(dune, ana)]).toStrictEqual([true, true]);
    expect(shown.values.floors).toBe(3);
    expect(after.log).toHaveLength(shelf.log.length + 1);
  });

  it('adds a row with what it’s given and its values, and writes to a row by its table', () => {
    const kim = bookId.parse('kim');
    const added = library.act(shelf, 'b').shelve(kim, 'Kim', 'Kipling');
    assert(added !== null);
    const rewritten = library.act(added, 'b').rewrite(kim, 'Kim, again');
    assert(rewritten !== null);

    expect(read(rewritten).tables.books[2]).toStrictEqual({
      id: 'kim',
      given: { by: 'Kipling' },
      values: { title: 'Kim, again' },
    });
  });

  it('gives null when the copy doesn’t take the writes, as for a row that’s gone', () => {
    const gone = library.rows.books(shelf, 'b', dune).pulp();
    assert(gone !== null);

    expect(library.rows.books(gone, 'b', dune).retitle('Dune Messiah')).toBeNull();
  });

  it('merges what two phones’ actions wrote', () => {
    const one = library.rows.books(shelf, 'b', emma).retitle('Emma, a novel');
    const other = library.act(shelf, 'c').readAll(ana);
    assert(one !== null && other !== null);
    const [left, right] = synced(one, other);

    for (const copy of [left, right]) {
      expect(read(copy).tables.books[0]?.values.title).toBe('Emma, a novel');
      expect(read(copy).links.read(emma, ana)).toBe(true);
    }
  });
});

describe('show', () => {
  type Listed = { readonly id: BookId; readonly label: string };
  /** The library as a catalogue: each book numbered by its place, under the library's name. */
  type Catalogue = { readonly name: string; readonly books: readonly Listed[] };
  const catalogue = library.show(({ values, tables }): Catalogue => {
    const books = tables.books.map((book, index) => {
      return { id: book.id, label: `${index + 1}. ${book.values.title}` };
    });
    return { name: values.name, books };
  });

  it('shows what’s worked out from more than one value, typed', () => {
    const seen = catalogue.reader()(shelf);

    expectTypeOf(seen).toEqualTypeOf<shared.InferShown<typeof catalogue>>();
    expectTypeOf(seen).toEqualTypeOf<Catalogue>();
    expect(seen).toStrictEqual({
      name: 'Hall',
      books: [
        { id: 'emma', label: '1. Emma' },
        { id: 'dune', label: '2. Dune' },
      ],
    });
  });

  it('gives the same object for a copy read twice, and keeps what a change didn’t reach', () => {
    const see = catalogue.reader();
    const before = see(shelf);
    expect(see(shelf)).toBe(before);
    const after = see(written(shelf, 'a', [setTitle('dune', 'Dune Messiah')]));

    expect(after.books[0]).toBe(before.books[0]);
    expect(after.books[1]).toStrictEqual({ id: 'dune', label: '2. Dune Messiah' });
  });

  it('keeps the whole list when a change shows nothing new in it', () => {
    const see = catalogue.reader();
    const before = see(shelf);
    const after = see(written(shelf, 'a', [{ kind: 'setValues', values: { name: 'Study' } }]));

    expect(after.name).toBe('Study');
    expect(after.books).toBe(before.books);
  });

  it('makes a row anew when something else it was made from changed', () => {
    const see = catalogue.reader();
    const before = see(shelf);
    // Emma goes, so Dune is now first: its row didn't change, and its number did.
    const after = see(written(shelf, 'a', [{ kind: 'removeRow', table: 'books', id: 'emma' }]));

    expect(after.books).toStrictEqual([{ id: 'dune', label: '1. Dune' }]);
    expect(before.books[1]).toStrictEqual({ id: 'dune', label: '2. Dune' });
  });

  it('runs once for a copy read twice', () => {
    let runs = 0;
    const counted = library.show((stored) => {
      runs += 1;
      return stored.values.name;
    });
    const see = counted.reader();
    see(shelf);
    see(shelf);

    expect(runs).toBe(1);
  });

  it('keeps the description’s actions', () => {
    const after = catalogue.rows.books(shelf, 'b', emma).retitle('Emma!');

    assert(after !== null);
    expect(catalogue.reader()(after).books[0]?.label).toBe('1. Emma!');
    expect(catalogue.act(shelf, 'b').readAll(ana)).not.toBeNull();
  });
});
