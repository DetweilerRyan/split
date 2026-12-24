import { assert, describe, expect, expectTypeOf, it } from 'vitest';

import { remembered } from './part';
import {
  type Infer,
  type Listed,
  type SharedCopy,
  type Writes,
  emptyCopy,
  joinCopies,
  loadCopy,
  messageFor,
  receive,
  shared,
  storable,
  versionOf,
} from './sharedDocument';

// What every part has, whatever it holds: `select`, `actions`, a reader, and its actions on a
// copy. A library of books stands for any description.

/** The copy an action made, which mustn't have refused. */
function made(copy: SharedCopy | null): SharedCopy {
  assert(copy !== null, 'The action refused.');
  return copy;
}

/** `copy` as a device stores it and reads it back: every object in it made anew. */
function reloaded(copy: SharedCopy): SharedCopy {
  const loaded = loadCopy(JSON.parse(JSON.stringify(storable(copy))));
  assert(loaded !== null, 'The stored copy can’t be read.');
  return loaded;
}

type BookId = string & { readonly book: true };
const bookId = shared
  .string()
  .regex(/^[a-z]+$/)
  .brand<BookId>();
const emma = 'emma' as BookId;
const dune = 'dune' as BookId;
const kim = 'kim' as BookId;

const book = shared
  .record({
    title: shared.string().min(1).fallback('Untitled'),
    by: shared.string().fallback('Anon'),
    readBy: shared.set(shared.string().min(1)),
  })
  .actions((one) => ({
    /** Refuses a title with nothing in it. */
    retitle: (title: string) => (title.trim() === '' ? null : one.title.set(title.trim())),
  }));

const library = shared
  .record({
    name: shared.string().min(1).fallback('A library'),
    floors: shared.number().int().min(1).fallback(1),
    address: shared.record({ street: shared.string().fallback(''), door: shared.number() }),
    books: shared.list(book, bookId),
  })
  .actions((doc, read) => ({
    /** Adds a book by a new author, or refuses one whose author is already on the shelf. */
    shelve: (id: BookId, title: string, by: string) =>
      read().books.some(({ value }) => value.by === by)
        ? null
        : doc.books.insert(id, { title, by }),
    /** Marks every book read by `reader`, and grows the library a floor. */
    readAll: (reader: string) =>
      shared.together(
        ...read().books.map(({ id }) => doc.books.at(id).readBy.add(reader)),
        doc.floors.set(read().floors + 1),
      ),
    /** Writes nothing. */
    idle: () => shared.together(),
  }));

const shelf = [
  (copy: SharedCopy) => library.on(copy, 'a').name.set('Hall'),
  (copy: SharedCopy) => library.on(copy, 'a').floors.set(2),
  (copy: SharedCopy) => library.on(copy, 'a').shelve(emma, 'Emma', 'Austen'),
  (copy: SharedCopy) => library.on(copy, 'a').shelve(dune, 'Dune', 'Herbert'),
].reduce((copy, act) => made(act(copy)), emptyCopy());

const emmaShown = { id: 'emma', value: { title: 'Emma', by: 'Austen', readBy: [] } };
const duneShown = { id: 'dune', value: { title: 'Dune', by: 'Herbert', readBy: [] } };
const shelfShown = {
  name: 'Hall',
  floors: 2,
  address: { street: '', door: undefined },
  books: [emmaShown, duneShown],
};

/** Each plain list and plain object in `value`, at any depth, that isn't frozen: by its path. */
function unfrozenIn(value: unknown, path = '$'): readonly string[] {
  if (typeof value !== 'object' || value === null) return [];
  const proto: unknown = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== Array.prototype) return [];
  const inside = Object.entries(value).flatMap(([key, part]) => unfrozenIn(part, `${path}.${key}`));
  return Object.isFrozen(value) ? inside : [path, ...inside];
}

describe('a part read from a copy', () => {
  it('shows what the copy holds, typed by the parts it’s made of', () => {
    const shown = library.read(shelf);

    expectTypeOf(shown).toEqualTypeOf<Infer<typeof library>>();
    expectTypeOf(shown).toEqualTypeOf<{
      readonly name: string;
      readonly floors: number;
      readonly address: { readonly street: string; readonly door: number | undefined };
      readonly books: readonly Listed<
        BookId,
        {
          readonly title: string;
          readonly by: string;
          readonly readBy: readonly string[];
        }
      >[];
    }>();
    expect(shown).toStrictEqual(shelfShown);
  });

  it('shows the same through a reader as read once', () => {
    expect(library.reader()(shelf)).toStrictEqual(library.read(shelf));
    expect(library.reader()(emptyCopy())).toStrictEqual({
      name: 'A library',
      floors: 1,
      address: { street: '', door: undefined },
      books: [],
    });
  });
});

describe('select', () => {
  type Label = { readonly id: BookId; readonly label: string };
  /** The library as a catalogue: each book numbered by its place, under the library's name. */
  type Catalogue = { readonly name: string; readonly books: readonly Label[] };
  const catalogue = library.select(({ name, books }): Catalogue => ({
    name,
    books: books.map(({ id, value }, index) => ({
      id,
      label: `${String(index + 1)}. ${value.title}`,
    })),
  }));

  it('shows what the pick makes of what the part showed, typed as the pick’s answer', () => {
    const seen = catalogue.read(shelf);

    expectTypeOf(seen).toEqualTypeOf<Catalogue>();
    expect(seen).toStrictEqual({
      name: 'Hall',
      books: [
        { id: 'emma', label: '1. Emma' },
        { id: 'dune', label: '2. Dune' },
      ],
    });
  });

  it('keeps the part’s actions as they were, typed and named the same', () => {
    expectTypeOf(catalogue.on(shelf, 'b')).toEqualTypeOf(library.on(shelf, 'b'));
    expect(Object.keys(catalogue.on(shelf, 'b'))).toStrictEqual(
      Object.keys(library.on(shelf, 'b')),
    );
  });

  it('writes through its actions what the part holds, not what the pick shows', () => {
    const retitled = made(catalogue.on(shelf, 'b').books.at(emma).retitle('Emma!'));
    const shelved = made(catalogue.on(retitled, 'b').shelve(kim, 'Kim', 'Kipling'));

    expect(catalogue.read(shelved).books).toStrictEqual([
      { id: 'emma', label: '1. Emma!' },
      { id: 'dune', label: '2. Dune' },
      { id: 'kim', label: '3. Kim' },
    ]);
    expect(library.read(shelved).books[2]).toStrictEqual({
      id: 'kim',
      value: { title: 'Kim', by: 'Kipling', readBy: [] },
    });
    // The action still reads the part, which shows each book's author, as the pick doesn't.
    expect(
      catalogue.on(shelved, 'b').shelve('persuasion' as BookId, 'Persuasion', 'Austen'),
    ).toBeNull();
  });

  it('picks from a part inside another, and leaves the parts beside it as they were', () => {
    const shouting = shared.record({
      name: shared
        .string()
        .fallback('')
        .select((name) => name.toUpperCase()),
      floors: shared.number().fallback(1),
      books: shared.list(
        book.select(({ title, by }) => `${title} by ${by}`),
        bookId,
      ),
    });
    const seen = shouting.read(shelf);

    expectTypeOf(seen).toEqualTypeOf<{
      readonly name: string;
      readonly floors: number;
      readonly books: readonly Listed<BookId, string>[];
    }>();
    expect(seen).toStrictEqual({
      name: 'HALL',
      floors: 2,
      books: [
        { id: 'emma', value: 'Emma by Austen' },
        { id: 'dune', value: 'Dune by Herbert' },
      ],
    });
  });

  it('keeps the actions of a part inside another, and fills a new one as the part is filled', () => {
    const lines = shared.list(
      book.select(({ title, by }) => `${title} by ${by}`),
      bookId,
    );
    const shouting = shared.record({ books: lines });
    const retitled = made(shouting.on(shelf, 'b').books.at(dune).retitle('Dune Messiah'));
    const added = made(shouting.on(retitled, 'b').books.insert(kim, { title: 'Kim' }));

    expect(shouting.read(added).books).toStrictEqual([
      { id: 'emma', value: 'Emma by Austen' },
      { id: 'dune', value: 'Dune Messiah by Herbert' },
      { id: 'kim', value: 'Kim by Anon' },
    ]);
  });

  it('picks from what an earlier pick gave', () => {
    const count = catalogue.select(({ books }) => books.length);
    const first = count.select((books) => (books === 0 ? 'none' : `${String(books)} books`));

    expectTypeOf(first.read(shelf)).toEqualTypeOf<string>();
    expect([count.read(shelf), first.read(shelf), first.read(emptyCopy())]).toStrictEqual([
      2,
      '2 books',
      'none',
    ]);
  });

  it('leaves the part it was said of as it was', () => {
    expect(library.read(shelf)).toStrictEqual(shelfShown);
  });

  it('runs once for a part whose stored value didn’t change, whatever changes around it', () => {
    let runs = 0;
    const counted = shared.record({
      address: shared.record({ street: shared.string().fallback('nowhere') }).select((address) => {
        runs += 1;
        return address.street;
      }),
      name: shared.string(),
    });
    const placed = made(counted.on(emptyCopy(), 'a').address.street.set('High Street'));
    const named = made(counted.on(placed, 'a').name.set('Hall'));
    const renamed = made(counted.on(named, 'b').name.set('Study'));
    const see = counted.reader();

    expect([see(placed), see(named), see(renamed), see(placed)]).toStrictEqual([
      { address: 'High Street', name: undefined },
      { address: 'High Street', name: 'Hall' },
      { address: 'High Street', name: 'Study' },
      { address: 'High Street', name: undefined },
    ]);
    expect(runs).toBe(1);

    const moved = made(counted.on(renamed, 'a').address.street.set('Low Road'));

    expect(see(moved)).toStrictEqual({ address: 'Low Road', name: 'Study' });
    expect(runs).toBe(2);
  });

  it('runs once for a copy read twice', () => {
    let runs = 0;
    const counted = library.select((stored) => {
      runs += 1;
      return stored.name;
    });
    const see = counted.reader();

    expect([see(shelf), see(shelf)]).toStrictEqual(['Hall', 'Hall']);
    expect(runs).toBe(1);
  });

  it('makes anew what it worked out from more than one part, when any of them changed', () => {
    const see = catalogue.reader();
    const before = see(shelf);
    // Emma goes, so Dune is now first: its book didn't change, and its number did.
    const after = see(made(catalogue.on(shelf, 'b').books.remove(emma)));

    expect(after.books).toStrictEqual([{ id: 'dune', label: '1. Dune' }]);
    expect(before.books[1]).toStrictEqual({ id: 'dune', label: '2. Dune' });
  });

  describe('what it gives a reader', () => {
    /** A reader of a number as `pick` shows it, and what it shows once the number is `n`. */
    function picking<Shown>(pick: (n: number) => Shown) {
      const part = shared.number().fallback(0).select(pick);
      const see = part.reader();
      return (n: number) => see(made(part.on(emptyCopy(), 'a').set(n)));
    }

    it('is the pick’s own object and list, when nothing shown before is kept in them', () => {
      const picked: object[] = [];
      const see = picking((n) => {
        const one = { n, list: [n] };
        picked.push(one, one.list);
        return one;
      });
      see(1);
      const after = see(2);

      expect(picked.at(-2)).toBe(after);
      expect(picked.at(-1)).toBe(after.list);
    });

    it('keeps a part that shows the same in an object that’s otherwise new', () => {
      const see = picking((n) => ({ n, same: { a: 1 }, list: [{ a: 1 }, { n }] }));
      const before = see(1);
      const after = see(2);

      expect(after).toStrictEqual({ n: 2, same: { a: 1 }, list: [{ a: 1 }, { n: 2 }] });
      expect(after.same).toBe(before.same);
      expect(after.list[0]).toBe(before.list[0]);
    });

    it('keeps as one an object the pick holds in two places, when all of it is new', () => {
      const see = picking((n) => {
        const one = { n, list: [n] };
        return { x: one, y: one, both: [one, one] };
      });
      see(1);
      const after = see(2);

      expect(after.x).toBe(after.y);
      expect(after.both[0]).toBe(after.x);
      expect(after.both[1]).toBe(after.x);
    });

    it('shows what a first read would when the pick holds an object in two places and part of it is kept', () => {
      const see = picking((n) => {
        const one = { n, same: { a: 1 } };
        return { x: one, y: one };
      });
      const before = see(1);
      const after = see(2);

      expect(after).toStrictEqual({ x: { n: 2, same: { a: 1 } }, y: { n: 2, same: { a: 1 } } });
      expect(after.x.same).toBe(before.x.same);
      expect(after.y.same).toBe(before.x.same);
    });
  });
});

describe('actions', () => {
  it('adds each action beside the part’s own, typed by what it takes', () => {
    const act = library.on(shelf, 'b');

    expectTypeOf(act.shelve).toEqualTypeOf<
      (id: BookId, title: string, by: string) => SharedCopy | null
    >();
    expectTypeOf(act.readAll).toEqualTypeOf<(reader: string) => SharedCopy | null>();
    expectTypeOf(act.idle).toEqualTypeOf<() => SharedCopy | null>();
    expectTypeOf(act.name.set).toEqualTypeOf<(value: string) => SharedCopy | null>();
    expectTypeOf(act.books.at(emma).retitle).toEqualTypeOf<(title: string) => SharedCopy | null>();
    expectTypeOf(act.books.at(emma).readBy.add).toEqualTypeOf<
      (member: string) => SharedCopy | null
    >();
    expect(Object.keys(act)).toStrictEqual([
      'name',
      'floors',
      'address',
      'books',
      'shelve',
      'readAll',
      'idle',
    ]);
    expect(Object.keys(act.books.at(emma))).toStrictEqual(['title', 'by', 'readBy', 'retitle']);
  });

  it('refuses, at the type check, a name or a value the part doesn’t take', () => {
    const act = library.on(shelf, 'b');

    // @ts-expect-error -- a library has no `naem`.
    void act.naem;
    // @ts-expect-error -- a name is text.
    expect(act.name.set(7)).toBeNull();
    // @ts-expect-error -- shelving a book takes its author too.
    expect(act.shelve(kim, 'Kim')).not.toBeNull();
    // @ts-expect-error -- a book's id is branded, and bare text isn't one.
    expect(act.books.at('emma').retitle('Emma!')).not.toBeNull();
  });

  it('makes an action on the part it was added to, where the part sits', () => {
    const after = made(library.on(shelf, 'b').books.at(dune).retitle('  Dune Messiah '));

    expect(library.read(after).books).toStrictEqual([
      emmaShown,
      { id: 'dune', value: { title: 'Dune Messiah', by: 'Herbert', readBy: [] } },
    ]);
  });

  it('gives null when an action refuses', () => {
    const act = library.on(shelf, 'b');

    expect(act.books.at(dune).retitle('   ')).toBeNull();
    expect(act.shelve('persuasion' as BookId, 'Persuasion', 'Austen')).toBeNull();
    expect(act.books.at(kim).retitle('Kim')).toBeNull();
  });

  it('gives null when an action writes nothing', () => {
    expect(library.on(shelf, 'b').idle()).toBeNull();
  });

  it('gives null when a copy can’t hold what an action writes', () => {
    const anything = shared.unknown().actions((any) => ({
      setTwice: (value: unknown) => shared.together(any.set('fine'), any.set(value)),
    }));

    expect(anything.on(emptyCopy(), 'a').setTwice(undefined)).toBeNull();
    expect(anything.read(made(anything.on(emptyCopy(), 'a').setTwice('also fine')))).toBe(
      'also fine',
    );
  });

  it('gives an action what the copy shows of the part, as the part it was added to shows it', () => {
    const kipling = made(library.on(shelf, 'b').shelve(kim, 'Kim', 'Kipling'));

    expect(library.read(kipling).books.map(({ id }) => id)).toStrictEqual(['emma', 'dune', 'kim']);
    // Now that the copy shows Kipling on the shelf, the same action refuses.
    expect(
      library.on(kipling, 'b').shelve('jungle' as BookId, 'The Jungle Book', 'Kipling'),
    ).toBeNull();
  });

  it('gives an action what the part showed before a pick said after it', () => {
    const counter = shared
      .record({ count: shared.number().fallback(0) })
      .actions((doc, read) => ({ bump: () => doc.count.set(read().count + 1) }))
      .select(({ count }) => `count: ${String(count)}`);
    const twice = made(counter.on(made(counter.on(emptyCopy(), 'a').bump()), 'a').bump());

    expect(counter.read(twice)).toBe('count: 2');
  });

  it('gives an action what a pick said before it makes of the part', () => {
    const counter = shared
      .record({ count: shared.number().fallback(0) })
      .select(({ count }) => count * 10)
      .actions((doc, read) => {
        expectTypeOf(read).toEqualTypeOf<() => number>();
        return { bump: () => doc.count.set(read() + 1) };
      });
    const once = made(counter.on(emptyCopy(), 'a').bump());
    const twice = made(counter.on(once, 'a').bump());

    // 0 shows as 0, so 1 is set, which shows as 10, so 11 is set.
    expect([counter.read(once), counter.read(twice)]).toStrictEqual([10, 110]);
  });

  it('gives an item’s action what that item shows, and no other’s', () => {
    const tallies = shared.list(
      shared
        .number()
        .fallback(0)
        .actions((count, read) => ({ bump: () => count.set(read() + 1) })),
    );
    const two = made(
      tallies.on(made(tallies.on(emptyCopy(), 'a').insert('x', 5)), 'a').insert('y', 10),
    );

    expect(tallies.read(made(tallies.on(two, 'a').at('y').bump()))).toStrictEqual([
      { id: 'x', value: 5 },
      { id: 'y', value: 11 },
    ]);
  });

  it('gives an action a frozen value, though the item it reads has nothing stored', () => {
    const read: unknown[] = [];
    const notes = shared.list(
      shared
        .record({
          settings: shared.unknown().fallback({ hours: [9, 17] }),
          tags: shared.set(shared.string()),
          lines: shared.list(shared.string()),
        })
        .actions((_, shown) => ({
          peek: () => {
            read.push(shown());
            return null;
          },
        })),
    );
    const copy = made(notes.on(emptyCopy(), 'a').insert('x', {}));

    expect(notes.on(copy, 'a').at('x').peek()).toBeNull();
    expect(read).toStrictEqual([{ settings: { hours: [9, 17] }, tags: [], lines: [] }]);
    expect(unfrozenIn(read[0])).toStrictEqual([]);
    expect(Object.isFrozen(read[0])).toBe(true);
  });

  it('replaces an action of the same name, and is handed the one it replaces', () => {
    const trimmed = shared.string().actions((text) => ({
      set: (value: string) => text.set(value.trim()),
    }));
    const stepped = shared
      .number()
      .fallback(0)
      .actions((count, read) => ({ set: () => count.set(read() + 1) }));

    expectTypeOf(stepped.on(emptyCopy(), 'a').set).toEqualTypeOf<() => SharedCopy | null>();
    expect(Object.keys(trimmed.on(emptyCopy(), 'a'))).toStrictEqual(['set']);
    expect(trimmed.read(made(trimmed.on(emptyCopy(), 'a').set('  Emma ')))).toBe('Emma');
    expect(stepped.read(made(stepped.on(emptyCopy(), 'a').set()))).toBe(1);
  });

  it('hands a later make the actions added before it', () => {
    const loud = book.actions((one) => ({
      shout: () => one.retitle('LOUD'),
      whisper: () => one.title.set('quiet'),
    }));
    const copy = made(loud.on(emptyCopy(), 'a').shout());

    expect(Object.keys(loud.on(copy, 'a'))).toStrictEqual([
      'title',
      'by',
      'readBy',
      'retitle',
      'shout',
      'whisper',
    ]);
    expect(loud.read(copy).title).toBe('LOUD');
    expect(loud.read(made(loud.on(copy, 'a').whisper())).title).toBe('quiet');
    expect(Object.keys(book.on(copy, 'a'))).toStrictEqual(['title', 'by', 'readBy', 'retitle']);
  });

  it('records an action’s several writes as one change, which another copy takes whole', () => {
    const after = made(library.on(shelf, 'a').readAll('ana'));
    const message = messageFor(after, versionOf(shelf));
    const heard = receive(shelf, message);

    expect(versionOf(shelf)).toStrictEqual({ a: 4 });
    expect(versionOf(after)).toStrictEqual({ a: 5 });
    expect(after.log).toHaveLength(shelf.log.length + 1);
    expect(message).toMatchObject({ kind: 'changes', changes: [{ at: { phone: 'a', seq: 5 } }] });
    expect(after.log.at(-1)?.writes).toHaveLength(3);
    expect(library.read(heard)).toStrictEqual({
      name: 'Hall',
      floors: 3,
      address: { street: '', door: undefined },
      books: [
        { id: 'emma', value: { title: 'Emma', by: 'Austen', readBy: ['ana'] } },
        { id: 'dune', value: { title: 'Dune', by: 'Herbert', readBy: ['ana'] } },
      ],
    });
  });

  it('records none of an action’s writes when one of them refuses', () => {
    // No reader has a name with nothing in it, so each book refuses, and the floor isn't added.
    expect(library.on(shelf, 'b').readAll('')).toBeNull();
    expect(library.read(shelf).floors).toBe(2);
  });

  it('never changes the copy it’s given, whether the action is made or refuses', () => {
    const before = structuredClone(shelf);
    const shownBefore = library.read(shelf);
    const act = library.on(shelf, 'b');

    expect(act.readAll('ana')).not.toBeNull();
    expect(act.books.remove(emma)).not.toBeNull();
    expect(act.books.at(dune).retitle('')).toBeNull();
    expect(shelf).toStrictEqual(before);
    expect(library.read(shelf)).toStrictEqual(shownBefore);
  });

  it('makes each action on the copy it was asked for, though a later copy exists', () => {
    const act = library.on(shelf, 'b');
    const first = made(act.name.set('Study'));
    const second = made(act.floors.set(9));

    expect(library.read(first)).toStrictEqual({ ...shelfShown, name: 'Study' });
    expect(library.read(second)).toStrictEqual({ ...shelfShown, floors: 9 });
  });

  it('merges what two phones’ actions wrote', () => {
    const one = made(library.on(shelf, 'b').books.at(emma).retitle('Emma, a novel'));
    const other = made(library.on(shelf, 'c').readAll('ana'));
    const left = receive(one, messageFor(other, versionOf(one)));
    const right = receive(other, messageFor(one, versionOf(other)));
    const merged = {
      name: 'Hall',
      floors: 3,
      address: { street: '', door: undefined },
      books: [
        { id: 'emma', value: { title: 'Emma, a novel', by: 'Austen', readBy: ['ana'] } },
        { id: 'dune', value: { title: 'Dune', by: 'Herbert', readBy: ['ana'] } },
      ],
    };

    expect([library.read(left), library.read(right)]).toStrictEqual([merged, merged]);
  });
});

describe('a description deeper than a copy takes', () => {
  /** The actions of a list at any depth, typed loosely: the depth is a number no type follows. */
  type Nest = {
    readonly at: (id: string) => Nest;
    readonly insert: (id: string, initial: unknown) => SharedCopy | null;
  };

  /** Lists inside lists, `lists` deep, with text in the innermost item. */
  function nested(lists: number) {
    let part: unknown = shared.string();
    for (let n = 0; n < lists; n += 1) {
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the depth is a number, so no type can follow it.
      part = shared.list(part as ReturnType<typeof shared.string>);
    }
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- as above.
    const built = part as ReturnType<typeof shared.string>;
    /** The copy once each list down to the innermost holds an item, or null where one refused. */
    function filled(): SharedCopy | null {
      let copy: SharedCopy | null = emptyCopy();
      for (let depth = 1; depth <= lists && copy !== null; depth += 1) {
        // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- as above.
        let at = built.on(copy, 'p') as unknown as Nest;
        for (let n = 1; n < depth; n += 1) at = at.at('i');
        copy = at.insert('i', depth === lists ? 'text' : []);
      }
      return copy;
    }
    return { built, filled };
  }

  it('writes at the twelfth step, the deepest a copy takes', () => {
    const { built, filled } = nested(12);
    const copy = filled();

    expect(copy).not.toBeNull();
    let shown: unknown = built.read(made(copy));
    for (let n = 0; n < 12; n += 1) shown = (shown as readonly Listed<string, unknown>[])[0]?.value;

    expect(shown).toBe('text');
  });

  it('throws for a write a step deeper, where refusing would blame the value', () => {
    const { filled } = nested(13);

    expect(() => filled()).toThrow(/more than 12 parts and entries deep/);
  });
});

describe('together', () => {
  const one: Writes = Object.freeze([{ kind: 'set', path: ['name'], value: 'Hall' } as const]);
  const two: Writes = Object.freeze([
    { kind: 'set', path: ['floors'], value: 2 } as const,
    { kind: 'remove', path: ['books', ['emma']] } as const,
  ]);

  it('gives every write, in the order given', () => {
    expect(shared.together(one, two)).toStrictEqual([...one, ...two]);
    expect(shared.together(two, one, two)).toStrictEqual([...two, ...one, ...two]);
    expect(shared.together(one)).toStrictEqual(one);
  });

  it('gives no writes for none, and passes over a part that wrote nothing', () => {
    expect(shared.together()).toStrictEqual([]);
    expect(shared.together([], one, [])).toStrictEqual(one);
  });

  it.each([
    ['first', [null, one, two]],
    ['in the middle', [one, null, two]],
    ['last', [one, two, null]],
    ['the only one', [null]],
  ] as const)('gives null when the part that refused is %s', (_, parts) => {
    expect(shared.together(...parts)).toBeNull();
  });
});

describe('what a part made of a stored thing', () => {
  /** What makes a new object each time, and counts how often. */
  function counting() {
    const made = { runs: 0 };
    return { made, make: () => ({ run: (made.runs += 1), list: [{}] }) };
  }

  it('is made once, and is the same object each time after', () => {
    const [part, stored] = [{}, {}];
    const { made, make } = counting();
    const first = remembered(part, stored, make);

    expect(remembered(part, stored, make)).toBe(first);
    expect(first).toStrictEqual({ run: 1, list: [{}] });
    expect(made.runs).toBe(1);
  });

  it('is kept apart for each part, and for each stored thing', () => {
    const [part, other, stored, changed] = [{}, {}, {}, {}];
    const { made, make } = counting();
    const first = remembered(part, stored, make);

    expect(remembered(other, stored, make)).not.toBe(first);
    expect(remembered(part, changed, make)).not.toBe(first);
    expect(remembered(part, stored, make)).toBe(first);
    expect(made.runs).toBe(3);
  });

  it('is made each time when nothing is stored, and frozen all the same', () => {
    const part = {};
    const { made, make } = counting();
    const first = remembered(part, undefined, make);

    expect(remembered(part, undefined, make)).not.toBe(first);
    expect(made.runs).toBe(2);
    expect(first).toStrictEqual({ run: 1, list: [{}] });
    expect(unfrozenIn(first)).toStrictEqual([]);
  });

  it('is frozen, at any depth', () => {
    const { make } = counting();

    expect(unfrozenIn(remembered({}, {}, make))).toStrictEqual([]);
  });
});

describe('what stays the same object', () => {
  it('gives the same object for a copy read twice', () => {
    const see = library.reader();

    expect(see(shelf)).toBe(see(shelf));
  });

  it('gives the same object for a copy read again after another', () => {
    const see = library.reader();
    const before = see(shelf);
    see(made(library.on(shelf, 'b').name.set('Study')));

    expect(see(shelf)).toBe(before);
  });

  it('keeps one reader’s place apart from another’s', () => {
    const [one, other] = [library.reader(), library.reader()];
    const before = one(shelf);
    other(made(library.on(emptyCopy(), 'z').books.insert(kim, { title: 'Kim' })));

    expect(one(shelf)).toBe(before);
    expect(other(shelf)).toStrictEqual(shelfShown);
  });

  it('keeps every item but the one that changed, and every part but those above it', () => {
    const see = library.reader();
    const before = see(shelf);
    const after = see(made(library.on(shelf, 'b').books.at(dune).retitle('Dune Messiah')));

    expect(after).not.toBe(before);
    expect(after.address).toBe(before.address);
    expect(after.books).not.toBe(before.books);
    expect(after.books[0]).toBe(before.books[0]);
    expect(after.books[1]).not.toBe(before.books[1]);
    expect(after.books[1]?.value.readBy).toBe(before.books[1]?.value.readBy);
    expect(after.books[1]).toStrictEqual({
      id: 'dune',
      value: { title: 'Dune Messiah', by: 'Herbert', readBy: [] },
    });
  });

  it('keeps the list and every record when a change elsewhere shows nothing new in them', () => {
    const see = library.reader();
    const before = see(shelf);
    const after = see(made(library.on(shelf, 'b').name.set('Study')));

    expect(after.name).toBe('Study');
    expect(after.books).toBe(before.books);
    expect(after.address).toBe(before.address);
  });

  it('keeps each item when another phone’s item arrives before it', () => {
    const see = library.reader();
    const before = see(shelf);
    // Phone 0 put Kim first in a list it saw as empty, and its id sorts before phone a's.
    const elsewhere = made(library.on(emptyCopy(), '0').books.insert(kim, { title: 'Kim' }));
    const after = see(receive(shelf, messageFor(elsewhere, versionOf(shelf))));

    expect(after.books.map(({ id }) => id)).toStrictEqual(['kim', 'emma', 'dune']);
    expect(after.books[1]).toBe(before.books[0]);
    expect(after.books[2]).toBe(before.books[1]);
  });

  it('keeps each item when one is put in after it', () => {
    const see = library.reader();
    const before = see(shelf);
    const after = see(made(library.on(shelf, 'b').books.insert(kim, { title: 'Kim' })));

    expect(after.books.map(({ id }) => id)).toStrictEqual(['emma', 'dune', 'kim']);
    expect(after.books[0]).toBe(before.books[0]);
    expect(after.books[1]).toBe(before.books[1]);
  });

  it('keeps each item after one that was taken out', () => {
    const see = library.reader();
    const before = see(shelf);
    const after = see(made(library.on(shelf, 'b').books.remove(emma)));

    expect(after.books).toHaveLength(1);
    expect(after.books[0]).toBe(before.books[1]);
  });

  it('keeps each member list of a set that shows the same', () => {
    const see = library.reader();
    const before = see(made(library.on(shelf, 'b').books.at(emma).readBy.add('ana')));
    const after = see(made(library.on(shelf, 'c').books.at(emma).readBy.add('ana')));

    expect(after.books[0]?.value.readBy).toStrictEqual(['ana']);
    expect(after.books[0]?.value.readBy).toBe(before.books[0]?.value.readBy);
  });

  it('keeps everything when a change arrives that shows nothing new', () => {
    const see = library.reader();
    const before = see(shelf);
    // The same name again, from another phone: stored anew, and shown the same.
    const again = made(library.on(shelf, 'b').name.set('Hall'));

    expect(again.state.root).not.toBe(shelf.state.root);
    expect(see(again)).toBe(before);
  });

  it('keeps everything when the copy is merged with one loaded from storage', () => {
    const see = library.reader();
    const before = see(shelf);
    // What a device stored comes back as new objects throughout, and so does a join with it.
    const joined = joinCopies(shelf, reloaded(shelf));

    expect(joined.state.root).not.toBe(shelf.state.root);
    expect(see(joined)).toBe(before);
    // And again from the joined copy, with nothing compared twice.
    const after = see(made(library.on(joined, 'a').books.at(dune).retitle('Dune Messiah')));

    expect(after.books[0]).toBe(before.books[0]);
    expect(after.address).toBe(before.address);
  });

  it('gives a part anew when a copy loaded from storage shows something else in it', () => {
    const see = library.reader();
    const before = see(shelf);
    const after = see(reloaded(made(library.on(shelf, 'a').books.at(dune).retitle('Dune II'))));

    expect(after.books[0]).toBe(before.books[0]);
    expect(after.books[1]).toStrictEqual({
      id: 'dune',
      value: { title: 'Dune II', by: 'Herbert', readBy: [] },
    });
    expect(after.books[1]?.value.readBy).toBe(before.books[1]?.value.readBy);
  });

  it('keeps a date that’s the same one, though storage made it anew', () => {
    const dated = shared.record({ opened: shared.plainDate(), name: shared.string() });
    const copy = made(dated.on(emptyCopy(), 'a').opened.set(Temporal.PlainDate.from('2026-12-19')));
    const see = dated.reader();
    const before = see(copy);
    const loaded = reloaded(copy);
    const after = see(made(dated.on(loaded, 'b').name.set('Hall')));

    expect(dated.read(loaded).opened).not.toBe(before.opened);
    expect(String(after.opened)).toBe('2026-12-19');
    expect(after.opened).toBe(before.opened);
  });

  describe('inside a value stored whole', () => {
    const place = shared.record({ settings: shared.unknown() });
    /** What a reader shows as the settings, once they're set to `settings`. */
    function setting() {
      const see = place.reader();
      return (settings: unknown) =>
        see(made(place.on(emptyCopy(), 'a').settings.set(settings))).settings;
    }

    it('keeps the parts that show the same when another part changed', () => {
      const set = setting();
      const before = set({ open: true, hours: [9, 17] });
      const shut = set({ open: false, hours: [9, 17] });
      const later = set({ open: false, hours: [9, 18] });

      assert(typeof before === 'object' && before !== null && 'hours' in before);
      assert(typeof shut === 'object' && shut !== null && 'hours' in shut);
      assert(typeof later === 'object' && later !== null && 'hours' in later);
      expect(shut).toStrictEqual({ open: false, hours: [9, 17] });
      expect(shut).not.toBe(before);
      expect(shut.hours).toBe(before.hours);
      expect(later.hours).toStrictEqual([9, 18]);
      expect(later.hours).not.toBe(shut.hours);
    });

    it('gives a value anew when it lost a part, though every part it has left shows the same', () => {
      const set = setting();
      set({ text: 'Open', colour: 'red' });

      expect(set({ text: 'Open' })).toStrictEqual({ text: 'Open' });
    });
  });
});

describe('what a reader gives is frozen', () => {
  const place = shared.record({
    settings: shared.unknown().fallback({ open: false, hours: [] }),
    raw: shared.unknown(),
    books: shared.list(book, bookId),
  });
  const filled = made(
    place
      .on(made(place.on(shelf, 'a').settings.set({ open: true, hours: [9, 17] })), 'a')
      .raw.set({ deep: [{ er: 1 }] }),
  );

  it('freezes the document, each record, each list, each item and what’s inside each', () => {
    const shown = place.reader()(filled);

    expect(shown).toStrictEqual({
      settings: { open: true, hours: [9, 17] },
      raw: { deep: [{ er: 1 }] },
      books: [emmaShown, duneShown],
    });
    expect(unfrozenIn(shown)).toStrictEqual([]);
    expect(Object.isFrozen(shown.books)).toBe(true);
    expect(Object.isFrozen(shown.books[0]?.value.readBy)).toBe(true);
    expect(() => {
      Object.assign(shown.books[0]?.value ?? {}, { title: 'x' });
    }).toThrow(TypeError);
  });

  it('freezes a fallback, and a document nobody has written to', () => {
    const shown = place.reader()(emptyCopy());

    expect(shown).toStrictEqual({
      settings: { open: false, hours: [] },
      raw: undefined,
      books: [],
    });
    expect(unfrozenIn(shown)).toStrictEqual([]);
  });

  it('freezes what a single read gives', () => {
    expect(unfrozenIn(place.read(filled))).toStrictEqual([]);
    expect(unfrozenIn(place.read(emptyCopy()))).toStrictEqual([]);
    expect(Object.isFrozen(place.read(filled))).toBe(true);
  });

  it('freezes what a change or a merge made anew, and what it kept', () => {
    const see = place.reader();
    see(filled);
    const changed = see(made(place.on(filled, 'a').books.at(dune).retitle('Dune II')));

    expect(unfrozenIn(changed)).toStrictEqual([]);
    expect(unfrozenIn(see(joinCopies(filled, reloaded(filled))))).toStrictEqual([]);
  });

  it('freezes all a pick gives, on a first read and when part of it is made anew', () => {
    const seen = place.select(({ settings, books }) => ({
      settings,
      note: { list: [{ a: 1 }] },
      titles: books.map(({ id, value: { title } }) => ({ id, title, tags: [title] })),
    }));
    const see = seen.reader();
    const first = see(filled);
    const rebuilt = see(made(seen.on(filled, 'a').books.at(dune).retitle('Dune II')));

    expect(unfrozenIn(first)).toStrictEqual([]);
    expect(unfrozenIn(rebuilt)).toStrictEqual([]);
    expect(rebuilt.titles[0]).toBe(first.titles[0]);
    expect(rebuilt.titles[1]).toStrictEqual({ id: 'dune', title: 'Dune II', tags: ['Dune II'] });
    expect(() => {
      Object.assign(rebuilt.titles[1] ?? {}, { title: 'x' });
    }).toThrow(TypeError);
  });

  it('leaves a value that isn’t plain as it is, and freezes what’s beside it', () => {
    const seen = place.select(() => ({ link: new URL('https://a.example/'), beside: { a: 1 } }));
    const shown = seen.reader()(filled);

    expect(Object.isFrozen(shown.link)).toBe(false);
    expect(Object.isFrozen(shown.beside)).toBe(true);
    expect(Object.isFrozen(shown)).toBe(true);
  });

  it('freezes what’s inside an object the pick froze only on top', () => {
    const seen = place.select(() => Object.freeze({ inner: { list: [{ a: 1 }] } }));
    const shown = seen.reader()(filled);

    expect(unfrozenIn(shown)).toStrictEqual([]);
    expect(Object.isFrozen(shown.inner.list[0])).toBe(true);
  });

  it('freezes a value that holds itself, on a first read', () => {
    const seen = place.select(() => {
      const loop: { self?: unknown; list: unknown[] } = { list: [] };
      loop.self = loop;
      loop.list.push(loop);
      return loop;
    });
    const shown = seen.reader()(filled);

    expect(Object.isFrozen(shown)).toBe(true);
    expect(Object.isFrozen(shown.list)).toBe(true);
    expect(shown.self).toBe(shown);
  });
});

describe('one part in more than one place', () => {
  const name = shared.string().min(1).fallback('?');
  const person = shared
    .record({ name, nick: name })
    .actions((one) => ({
      call: (as: string) => shared.together(one.name.set(as), one.nick.set(as)),
    }))
    .select((shown) => `${shown.name} (${shown.nick})`);
  const pair = shared.record({ left: person, right: person, all: shared.list(person) });

  it('reads and writes each place on its own, in one description', () => {
    const first = made(pair.on(emptyCopy(), 'a').left.name.set('Ana'));
    const second = made(pair.on(first, 'a').right.nick.set('Bo'));
    const third = made(pair.on(second, 'a').all.insert('x', { name: 'Cy' }));
    const fourth = made(pair.on(third, 'a').all.at('x').call('Di'));
    const see = pair.reader();

    expect([see(first), see(second), see(third), see(fourth)]).toStrictEqual([
      { left: 'Ana (?)', right: '? (?)', all: [] },
      { left: 'Ana (?)', right: '? (Bo)', all: [] },
      { left: 'Ana (?)', right: '? (Bo)', all: [{ id: 'x', value: 'Cy (?)' }] },
      { left: 'Ana (?)', right: '? (Bo)', all: [{ id: 'x', value: 'Di (Di)' }] },
    ]);
  });

  it('reads each place on its own when both hold the same', () => {
    const both = made(
      pair.on(made(pair.on(emptyCopy(), 'a').left.call('Ana')), 'a').right.call('Ana'),
    );
    const changed = made(pair.on(both, 'a').left.call('Bo'));
    const see = pair.reader();

    expect([see(both), see(changed)]).toStrictEqual([
      { left: 'Ana (Ana)', right: 'Ana (Ana)', all: [] },
      { left: 'Bo (Bo)', right: 'Ana (Ana)', all: [] },
    ]);
  });

  it('reads each place on its own in two descriptions of one copy', () => {
    const one = shared.record({ boss: person });
    const two = shared.record({ boss: shared.record({ name: shared.number() }), clerk: person });
    const copy = made(
      two.on(made(one.on(emptyCopy(), 'a').boss.call('Ana')), 'a').clerk.call('Bo'),
    );

    expect(one.read(copy)).toStrictEqual({ boss: 'Ana (Ana)' });
    expect(two.read(copy)).toStrictEqual({ boss: { name: undefined }, clerk: 'Bo (Bo)' });
    expect(person.read(copy)).toBe('? (?)');
  });

  it('reads one copy as each of two parts made alike, each by its own rules', () => {
    const loud = shared.record({
      name: shared
        .string()
        .fallback('?')
        .select((n) => n.toUpperCase()),
    });
    const quiet = shared.record({
      name: shared
        .string()
        .fallback('?')
        .select((n) => n.toLowerCase()),
    });
    const copy = made(loud.on(emptyCopy(), 'a').name.set('Ana'));

    expect([loud.read(copy), quiet.read(copy), loud.read(copy)]).toStrictEqual([
      { name: 'ANA' },
      { name: 'ana' },
      { name: 'ANA' },
    ]);
  });
});
