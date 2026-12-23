import { assert, describe, expect, expectTypeOf, it } from 'vitest';

import {
  type Listed,
  type SharedCopy,
  emptyCopy,
  messageFor,
  receive,
  shared,
  versionOf,
} from '@/utils/sharedDocument';

import { record } from './copy';
import { entryKey } from './state';
import type { Write } from './write';

// The parts that hold other parts: a record, a list and a set, each read here as a whole document
// or inside another.

/** The copy an action made, which mustn't have refused. */
function made(copy: SharedCopy | null): SharedCopy {
  assert(copy !== null, 'The action refused.');
  return copy;
}

/**
 * `copy` once `phone` has made `writes` with no description to check them, as a broken or hostile
 * phone does.
 */
function hostile(copy: SharedCopy, writes: readonly Write[], phone = 'hostile'): SharedCopy {
  return made(record(copy, phone, writes));
}

/** `a` and `b` once each has heard the other. */
function synced(a: SharedCopy, b: SharedCopy): readonly [SharedCopy, SharedCopy] {
  return [receive(a, messageFor(b, versionOf(a))), receive(b, messageFor(a, versionOf(b)))];
}

type BookId = string & { readonly book: true };
const bookId = shared
  .string()
  .regex(/^[a-z]+$/)
  .brand<BookId>();
const emma = 'emma' as BookId;
const dune = 'dune' as BookId;

describe('a record', () => {
  const place = shared.record({
    name: shared.string().min(1).fallback('A library'),
    floors: shared.number().int().min(1).fallback(1),
    motto: shared.string(),
    address: shared.record({ street: shared.string().fallback(''), door: shared.number() }),
  });

  it('shows every named part of a copy nobody has written to, each as its fallback', () => {
    const shown = place.read(emptyCopy());

    expectTypeOf(shown).toEqualTypeOf<{
      readonly name: string;
      readonly floors: number;
      readonly motto: string | undefined;
      readonly address: { readonly street: string; readonly door: number | undefined };
    }>();
    expect(shown).toStrictEqual({
      name: 'A library',
      floors: 1,
      motto: undefined,
      address: { street: '', door: undefined },
    });
  });

  it('gives each part’s actions under its name, typed as the part’s', () => {
    const act = place.on(emptyCopy(), 'a');

    expectTypeOf(act.name.set).toEqualTypeOf<(value: string) => SharedCopy | null>();
    expectTypeOf(act.address.door.set).toEqualTypeOf<(value: number) => SharedCopy | null>();
    expect(Object.keys(act)).toStrictEqual(['name', 'floors', 'motto', 'address']);
    expect(Object.keys(act.address)).toStrictEqual(['street', 'door']);
  });

  it('writes one part, and leaves every other as it was', () => {
    const named = made(place.on(emptyCopy(), 'a').name.set('Hall'));
    const numbered = made(place.on(named, 'a').address.door.set(7));

    expect(place.read(named)).toStrictEqual({
      name: 'Hall',
      floors: 1,
      motto: undefined,
      address: { street: '', door: undefined },
    });
    expect(place.read(numbered)).toStrictEqual({
      name: 'Hall',
      floors: 1,
      motto: undefined,
      address: { street: '', door: 7 },
    });
  });

  it('refuses through a part what the part refuses', () => {
    const act = place.on(emptyCopy(), 'a');

    expect(act.name.set('')).toBeNull();
    expect(act.floors.set(1.5)).toBeNull();
    expect(act.address.door.set(Number.NaN)).toBeNull();
  });

  it('merges parts two phones wrote at once, each on its own', () => {
    const [left, right] = synced(
      made(place.on(emptyCopy(), 'b').name.set('Hall')),
      made(place.on(emptyCopy(), 'c').address.street.set('High Street')),
    );
    const merged = {
      name: 'Hall',
      floors: 1,
      motto: undefined,
      address: { street: 'High Street', door: undefined },
    };

    expect([place.read(left), place.read(right)]).toStrictEqual([merged, merged]);
  });

  it('shows the same whatever a hostile phone stored beside its parts, or in place of them', () => {
    const copy = hostile(made(place.on(emptyCopy(), 'a').name.set('Hall')), [
      { kind: 'set', path: [], value: 'not a record' },
      { kind: 'set', path: ['extra'], value: 1 },
      { kind: 'add', path: [['emma']], after: null },
      { kind: 'set', path: ['address'], value: 'nowhere' },
      { kind: 'set', path: ['motto', 'inside'], value: 'x' },
      { kind: 'add', path: ['floors', ['emma']] },
    ]);

    expect(place.read(copy)).toStrictEqual({
      name: 'Hall',
      floors: 1,
      motto: undefined,
      address: { street: '', door: undefined },
    });
  });

  it.each(['constructor', 'toString', 'valueOf', 'hasOwnProperty'])(
    'reads and writes a part named %s',
    (name) => {
      const odd = shared.record({ [name]: shared.string().fallback('none') });
      const copy = made(odd.on(emptyCopy(), 'a')[name]?.set('x') ?? null);

      expect(odd.read(emptyCopy())).toStrictEqual({ [name]: 'none' });
      expect(odd.read(copy)).toStrictEqual({ [name]: 'x' });
    },
  );

  it.each([
    ['with an underscore', 'first_name'],
    ['that starts with a capital', 'Name'],
    ['that starts with a digit', '1st'],
    ['with a letter that isn’t a to z', 'café'],
    ['of __proto__', '__proto__'],
    ['of 41 characters', 'x'.repeat(41)],
    ['with nothing in it', ''],
  ])('throws, where it’s described, for a part with a name %s', (_, name) => {
    expect(() => shared.record({ [name]: shared.string() })).toThrow(
      new Error(
        `A record's part can't be named ${JSON.stringify(name)}: use up to 40 letters and digits, the first a lower-case letter.`,
      ),
    );
  });

  it('throws for one name no copy takes among others that are fine, however deep it’s used', () => {
    expect(() =>
      shared.record({
        name: shared.string(),
        first_name: shared.string(),
        floors: shared.number(),
      }),
    ).toThrow(/can't be named "first_name"/);
    expect(() =>
      shared.record({ shelves: shared.list(shared.record({ Name: shared.string() })) }),
    ).toThrow(/can't be named "Name"/);
  });

  it.each(['a', 'a1B', 'x'.repeat(40)])('takes a part named %s, and writes to it', (name) => {
    const fine = shared.record({ [name]: shared.string() });
    const copy = made(fine.on(emptyCopy(), 'a')[name]?.set('x') ?? null);

    expect(fine.read(copy)).toStrictEqual({ [name]: 'x' });
  });

  it('shows no parts when it names none', () => {
    const none = shared.record({});

    expect(none.read(emptyCopy())).toStrictEqual({});
    expect(none.on(emptyCopy(), 'a')).toStrictEqual({});
  });

  describe('filled as a new item of a list', () => {
    const books = shared.list(
      shared.record({
        title: shared.string().min(1).fallback('Untitled'),
        by: shared.string().fallback('Anon'),
        pages: shared.number(),
        cover: shared.record({ colour: shared.string().fallback('plain') }),
      }),
    );

    it('sets only the parts given, however deep', () => {
      const copy = made(
        books.on(emptyCopy(), 'a').insert('emma', { title: 'Emma', cover: { colour: 'red' } }),
      );

      expect(books.read(copy)).toStrictEqual([
        {
          id: 'emma',
          value: { title: 'Emma', by: 'Anon', pages: undefined, cover: { colour: 'red' } },
        },
      ]);
      expect(copy.log.at(-1)?.writes).toStrictEqual([
        { kind: 'add', path: [['emma']], after: null },
        { kind: 'set', path: [['emma'], 'title'], value: 'Emma' },
        { kind: 'set', path: [['emma'], 'cover', 'colour'], value: 'red' },
      ]);
    });

    it('sets nothing when given no parts', () => {
      const copy = made(books.on(emptyCopy(), 'a').insert('emma', {}));

      expect(books.read(copy)).toStrictEqual([
        {
          id: 'emma',
          value: { title: 'Untitled', by: 'Anon', pages: undefined, cover: { colour: 'plain' } },
        },
      ]);
      expect(copy.log.at(-1)?.writes).toStrictEqual([
        { kind: 'add', path: [['emma']], after: null },
      ]);
    });

    it('refuses a new one when a part given fails its check, however deep', () => {
      const act = books.on(emptyCopy(), 'a');

      expect(act.insert('emma', { title: '', by: 'Austen' })).toBeNull();
      expect(act.insert('emma', { title: 'Emma', pages: Number.NaN })).toBeNull();
      expect(
        act.insert('emma', { title: 'Emma', cover: { colour: 7 as unknown as string } }),
      ).toBeNull();
    });
  });
});

describe('a list', () => {
  const titles = shared.list(shared.string().fallback('Untitled'));

  /** A copy in which `phone` put each of `ids` in, in order, each holding its id in capitals. */
  function listing(ids: readonly string[], phone = 'm', copy = emptyCopy()): SharedCopy {
    return ids.reduce(
      (before, id) => made(titles.on(before, phone).insert(id, id.toUpperCase())),
      copy,
    );
  }

  /** The ids `copy` lists, in order. */
  function idsIn(copy: SharedCopy): readonly string[] {
    return titles.read(copy).map(({ id }) => id);
  }

  it('shows no items in a copy nobody has written to', () => {
    expectTypeOf(titles.read(emptyCopy())).toEqualTypeOf<readonly Listed<string, string>[]>();
    expect(titles.read(emptyCopy())).toStrictEqual([]);
  });

  it('puts each new item at the end, holding what it was given', () => {
    expect(titles.read(listing(['a', 'b', 'c']))).toStrictEqual([
      { id: 'a', value: 'A' },
      { id: 'b', value: 'B' },
      { id: 'c', value: 'C' },
    ]);
  });

  it.each(['b', 'm', 'z'])(
    'puts a new item at the end whether phone %s sorts before, is, or sorts after the phone that put the rest in',
    (phone) => {
      const copy = made(titles.on(listing(['a', 'b', 'c'], 'm'), phone).insert('x', 'X'));

      expect(idsIn(copy)).toStrictEqual(['a', 'b', 'c', 'x']);
      expect(copy.log.at(-1)?.writes[0]).toStrictEqual({
        kind: 'add',
        path: [['x']],
        after: 'c',
      });
    },
  );

  it('takes no place to put an item in: a new one goes at the end', () => {
    const act = titles.on(listing(['a', 'b']), 'm');

    // @ts-expect-error -- a list has no order every phone agrees on to put an item into.
    const copy = made(act.insert('x', 'X', { after: null }));

    expect(idsIn(copy)).toStrictEqual(['a', 'b', 'x']);
  });

  it('refuses an id that’s in already, and leaves what it holds', () => {
    const copy = listing(['a', 'b']);

    expect(titles.on(copy, 'm').insert('a', 'again')).toBeNull();
    expect(titles.on(copy, 'z').insert('b', 'again')).toBeNull();
    expect(titles.read(copy)).toStrictEqual([
      { id: 'a', value: 'A' },
      { id: 'b', value: 'B' },
    ]);
  });

  it('refuses an id that fails the checks ids are given', () => {
    const shelf = shared.list(shared.string(), bookId);
    const act = shelf.on(emptyCopy(), 'a');

    expect(act.insert('Emma' as BookId, 'Emma')).toBeNull();
    expect(act.insert('' as BookId, 'Emma')).toBeNull();
    expect(shelf.read(made(act.insert(emma, 'Emma')))).toStrictEqual([
      { id: 'emma', value: 'Emma' },
    ]);
  });

  it('refuses an id that its brand’s parse reads as other text', () => {
    const shelf = shared.list(
      shared.string(),
      shared.string().brand((id) => id.toLowerCase()),
    );
    const act = shelf.on(emptyCopy(), 'a');

    expect(act.insert('EMMA', 'Emma')).toBeNull();
    expect(shelf.read(made(act.insert('emma', 'Emma')))).toStrictEqual([
      { id: 'emma', value: 'Emma' },
    ]);
  });

  it('refuses an id with nothing in it, or longer than a copy holds', () => {
    const act = titles.on(emptyCopy(), 'a');

    expect(act.insert('', 'x')).toBeNull();
    expect(act.insert('x'.repeat(201), 'x')).toBeNull();
    expect(act.insert('x'.repeat(200), 'x')).not.toBeNull();
  });

  it('refuses a new item when what it’s given fails the item’s checks', () => {
    const named = shared.list(shared.string().min(1));

    expect(named.on(emptyCopy(), 'a').insert('a', '')).toBeNull();
  });

  it('types ids, items and actions by the parts it was made of', () => {
    const shelf = shared.list(shared.record({ title: shared.string() }), bookId);
    const act = shelf.on(emptyCopy(), 'a');

    expectTypeOf(shelf.read(emptyCopy())).toEqualTypeOf<
      readonly Listed<BookId, { readonly title: string | undefined }>[]
    >();
    expectTypeOf(act.at).parameter(0).toEqualTypeOf<BookId>();
    expectTypeOf(act.at(emma).title.set).toEqualTypeOf<(value: string) => SharedCopy | null>();
    expectTypeOf(act.insert).toEqualTypeOf<
      (id: BookId, initial: { readonly title?: string }) => SharedCopy | null
    >();
    expectTypeOf(act.remove).toEqualTypeOf<(id: BookId) => SharedCopy | null>();
    expect(Object.keys(act)).toStrictEqual(['at', 'insert', 'remove']);
  });

  describe('the actions of one item', () => {
    it('write inside the item named, and no other', () => {
      const copy = made(
        titles
          .on(listing(['a', 'b']), 'z')
          .at('b')
          .set('Bee'),
      );

      expect(titles.read(copy)).toStrictEqual([
        { id: 'a', value: 'A' },
        { id: 'b', value: 'Bee' },
      ]);
    });

    it('refuse for an item that was never put in', () => {
      expect(
        titles
          .on(listing(['a']), 'm')
          .at('b')
          .set('B'),
      ).toBeNull();
      expect(titles.on(emptyCopy(), 'm').at('a').set('A')).toBeNull();
    });

    it('refuse for an item that was taken out', () => {
      const copy = made(titles.on(listing(['a', 'b']), 'm').remove('a'));

      expect(titles.on(copy, 'm').at('a').set('A again')).toBeNull();
      expect(titles.on(copy, 'm').at('b').set('Bee')).not.toBeNull();
    });

    it('refuse what the item’s own checks refuse', () => {
      const named = shared.list(shared.string().min(1));
      const copy = made(named.on(emptyCopy(), 'a').insert('a', 'A'));

      expect(named.on(copy, 'a').at('a').set('')).toBeNull();
    });

    it('refuse every write beneath an item that was taken out, however deep', () => {
      const shelves = shared.list(
        shared.record({
          name: shared.string(),
          books: shared.list(shared.string()),
          tags: shared.set(shared.string()),
        }),
      );
      const filled = made(
        shelves.on(emptyCopy(), 'a').insert('top', {
          name: 'Top',
          books: [{ id: 'emma', value: 'Emma' }],
          tags: ['fiction'],
        }),
      );
      const inside = shelves.on(made(shelves.on(filled, 'a').remove('top')), 'a').at('top');

      expect([
        inside.name.set('Bottom'),
        inside.books.at('emma').set('Emma!'),
        inside.books.insert('dune', 'Dune'),
        inside.books.insert('emma', 'Emma'),
        inside.books.remove('emma'),
        inside.tags.add('classic'),
        inside.tags.remove('fiction'),
      ]).toStrictEqual([null, null, null, null, null, null, null]);
      // Each was made where the item is in.
      const within = shelves.on(filled, 'a').at('top');

      expect([
        within.name.set('Bottom'),
        within.books.at('emma').set('Emma!'),
        within.books.insert('dune', 'Dune'),
        within.books.remove('emma'),
        within.tags.add('classic'),
        within.tags.remove('fiction'),
      ]).not.toContain(null);
    });
  });

  it('refuses every write beneath an item that’s out, though another phone put one inside it at once', () => {
    const shelves = shared.list(shared.record({ books: shared.list(shared.string()) }));
    const base = made(shelves.on(emptyCopy(), 'a').insert('top', {}));
    const [left] = synced(
      made(shelves.on(base, 'b').remove('top')),
      made(shelves.on(base, 'c').at('top').books.insert('emma', 'Emma')),
    );
    const inside = shelves.on(left, 'b').at('top').books;

    expect(shelves.read(left)).toStrictEqual([]);
    expect([
      inside.at('emma').set('Emma!'),
      inside.remove('emma'),
      inside.insert('dune', 'Dune'),
    ]).toStrictEqual([null, null, null]);
  });

  describe('taking an item out', () => {
    it('takes out the item named, with what it holds, and keeps the rest in order', () => {
      const copy = made(titles.on(listing(['a', 'b', 'c']), 'z').remove('b'));

      expect(titles.read(copy)).toStrictEqual([
        { id: 'a', value: 'A' },
        { id: 'c', value: 'C' },
      ]);
    });

    it('refuses one that was never in, and one that’s out already', () => {
      const copy = made(titles.on(listing(['a', 'b']), 'm').remove('a'));

      expect(titles.on(copy, 'm').remove('never')).toBeNull();
      expect(titles.on(copy, 'm').remove('a')).toBeNull();
      expect(titles.on(emptyCopy(), 'm').remove('a')).toBeNull();
    });

    it('takes an item out on every copy when two phones took it out at once', () => {
      const base = listing(['a', 'b']);
      const [left, right] = synced(
        made(titles.on(base, 'b').remove('a')),
        made(titles.on(base, 'c').remove('a')),
      );

      expect([idsIn(left), idsIn(right)]).toStrictEqual([['b'], ['b']]);
    });
  });

  describe('items put in by phones that hadn’t heard each other', () => {
    it('are in the same order on both copies: by phone, after the item both followed', () => {
      const base = listing(['a']);
      const [left, right] = synced(listing(['p', 'q'], 'c', base), listing(['r'], 'b', base));

      expect([idsIn(left), idsIn(right)]).toStrictEqual([
        ['a', 'r', 'p', 'q'],
        ['a', 'r', 'p', 'q'],
      ]);
    });

    it('are both in an empty list, in the same order on both copies', () => {
      const [left, right] = synced(listing(['p'], 'z'), listing(['q'], 'b'));

      expect([idsIn(left), idsIn(right)]).toStrictEqual([
        ['q', 'p'],
        ['q', 'p'],
      ]);
    });

    it('are one item when they share an id, holding what either phone gave it', () => {
      const base = listing(['a']);
      const [left, right] = synced(
        made(titles.on(base, 'b').insert('x', 'from b')),
        made(titles.on(base, 'c').insert('x', 'from c')),
      );
      const merged = [
        { id: 'a', value: 'A' },
        { id: 'x', value: 'from c' },
      ];

      expect([titles.read(left), titles.read(right)]).toStrictEqual([merged, merged]);
    });
  });

  describe('an item taken out while another phone wrote inside it', () => {
    const book = shared.record({
      title: shared.string().fallback('Untitled'),
      note: shared.string(),
    });
    const books = shared.list(book);
    const keeping = shared.list(book).resolve(shared.addWins);
    const untouched = { id: 'dune', value: { title: 'Dune', note: undefined } };

    /** Two books, before phone b took Emma out and phone c retitled it, and both copies after. */
    function raced() {
      const first = made(
        books.on(emptyCopy(), 'a').insert('emma', { title: 'Emma', note: 'Lent out' }),
      );
      const base = made(books.on(first, 'a').insert('dune', { title: 'Dune' }));
      const [left, right] = synced(
        made(books.on(base, 'b').remove('emma')),
        made(books.on(base, 'c').at('emma').title.set('Emma, a novel')),
      );
      return { base, left, right };
    }

    it('stays out by default, on both copies', () => {
      const { left, right } = raced();

      expect([books.read(left), books.read(right)]).toStrictEqual([[untouched], [untouched]]);
    });

    it('shows again where adding wins, in its place, holding only the racing write', () => {
      const { left, right } = raced();
      const kept = [{ id: 'emma', value: { title: 'Emma, a novel', note: undefined } }, untouched];

      expect([keeping.read(left), keeping.read(right)]).toStrictEqual([kept, kept]);
    });

    it('refuses writes inside it by default, and takes them where adding wins', () => {
      const { left } = raced();

      expect(books.on(left, 'b').at('emma').note.set('Back')).toBeNull();
      expect(books.on(left, 'b').remove('emma')).toBeNull();
      expect(keeping.on(left, 'b').at('emma').note.set('Back')).not.toBeNull();
      expect(keeping.on(left, 'b').insert('emma', {})).toBeNull();
    });

    it('goes out where adding wins too, once a phone that heard the write takes it out', () => {
      const gone = made(keeping.on(raced().left, 'd').remove('emma'));

      expect(keeping.read(gone)).toStrictEqual([untouched]);
    });

    it('stays out where adding wins when nothing was written inside it at once', () => {
      const gone = made(keeping.on(raced().base, 'b').remove('emma'));

      expect(keeping.read(gone)).toStrictEqual([untouched]);
      expect(keeping.on(gone, 'b').at('emma').note.set('Back')).toBeNull();
    });
  });

  describe('an item taken out by one phone and put back at once by another', () => {
    /** Both copies, after phone b took `a` out and phone c took it out and put it back. */
    function raced(): readonly [SharedCopy, SharedCopy] {
      const base = listing(['a', 'b']);
      return synced(
        made(titles.on(base, 'b').remove('a')),
        made(titles.on(made(titles.on(base, 'c').remove('a')), 'c').insert('a', 'A again')),
      );
    }

    it('is out by default, on both copies', () => {
      const [left, right] = raced();

      expect([idsIn(left), idsIn(right)]).toStrictEqual([['b'], ['b']]);
    });

    it('is in where adding wins, on both copies', () => {
      const [left, right] = raced();
      const keeping = titles.resolve(shared.addWins);
      const kept = [
        { id: 'a', value: 'A again' },
        { id: 'b', value: 'B' },
      ];

      expect([keeping.read(left), keeping.read(right)]).toStrictEqual([kept, kept]);
    });

    it('is in by default once a phone that heard both puts it in', () => {
      const back = made(titles.on(raced()[0], 'd').insert('a', 'A, settled'));

      expect(titles.read(back)).toStrictEqual([
        { id: 'a', value: 'A, settled' },
        { id: 'b', value: 'B' },
      ]);
    });
  });

  describe('an item put back after it was taken out', () => {
    const book = shared.record({
      title: shared.string().fallback('Untitled'),
      note: shared.string(),
      tags: shared.set(shared.string()),
    });
    const books = shared.list(book);

    it('starts empty of what the phone that took it out had heard', () => {
      const first = made(
        books
          .on(emptyCopy(), 'a')
          .insert('emma', { title: 'Emma', note: 'Lent out', tags: ['fiction'] }),
      );
      const gone = made(books.on(first, 'b').remove('emma'));
      const back = made(books.on(gone, 'c').insert('emma', { note: 'Bought again' }));

      expect(books.read(back)).toStrictEqual([
        { id: 'emma', value: { title: 'Untitled', note: 'Bought again', tags: [] } },
      ]);
    });

    /** Where `copy` stores that the item `id` was placed, which nothing may change. */
    function placedOf(copy: SharedCopy, id: string) {
      return copy.state.root.entries?.[entryKey(id)]?.placed;
    }

    // The list's own items are phone m's: the phone that puts one back sorts before it, is it,
    // or sorts after it.
    describe.each(['b', 'm', 'z'])('by phone %s', (phone) => {
      it.each([
        ['the middle', ['a', 'b', 'c'], 'b', { after: 'a', at: ['m', 2, 0] }],
        ['first place', ['a', 'b', 'c'], 'a', { after: null, at: ['m', 1, 0] }],
        ['last place', ['a', 'b', 'c'], 'c', { after: 'b', at: ['m', 3, 0] }],
        [
          'first place, with an id that sorts last',
          ['c', 'b', 'a'],
          'c',
          { after: null, at: ['m', 1, 0] },
        ],
        [
          'last place, with an id that sorts first',
          ['c', 'b', 'a'],
          'a',
          { after: 'b', at: ['m', 3, 0] },
        ],
      ])('goes back in %s, where it was, and writes no new place', (_, ids, id, placed) => {
        const full = listing(ids, 'm');
        const gone = made(titles.on(full, 'm').remove(id));
        const back = made(titles.on(gone, phone).insert(id, 'Back'));

        expect(idsIn(gone)).toStrictEqual(ids.filter((each) => each !== id));
        expect(idsIn(back)).toStrictEqual(ids);
        expect(titles.read(back).find((each) => each.id === id)?.value).toBe('Back');
        expect([placedOf(full, id), placedOf(gone, id), placedOf(back, id)]).toStrictEqual([
          placed,
          placed,
          placed,
        ]);
        expect(back.log.at(-1)?.writes[0]).toStrictEqual({ kind: 'add', path: [[id]] });
      });

      it('is in its place on a copy that hears of it only then, and on one that hears all at once', () => {
        const full = listing(['a', 'b', 'c'], 'm');
        const gone = made(titles.on(full, 'm').remove('b'));
        const back = made(titles.on(gone, phone).insert('b', 'Back'));
        const behind = receive(full, messageFor(back, versionOf(full)));
        const fresh = receive(emptyCopy(), messageFor(back, {}));

        expect([idsIn(behind), idsIn(fresh)]).toStrictEqual([
          ['a', 'b', 'c'],
          ['a', 'b', 'c'],
        ]);
        expect(placedOf(behind, 'b')).toStrictEqual({ after: 'a', at: ['m', 2, 0] });
      });

      it('goes back in its place when another phone puts it back at once', () => {
        const gone = made(titles.on(listing(['a', 'b', 'c'], 'm'), 'm').remove('b'));
        const [left, right] = synced(
          made(titles.on(gone, phone).insert('b', 'Back')),
          made(titles.on(gone, 'k').insert('b', 'Back too')),
        );

        expect([idsIn(left), idsIn(right)]).toStrictEqual([
          ['a', 'b', 'c'],
          ['a', 'b', 'c'],
        ]);
        expect(placedOf(left, 'b')).toStrictEqual({ after: 'a', at: ['m', 2, 0] });
      });
    });
  });

  it('puts a new item after the last the list has held, though that one was taken out', () => {
    const gone = made(titles.on(listing(['a', 'b'], 'm'), 'm').remove('b'));
    // From a phone that sorts first: put after `a`, it would go before `b` once that's back.
    const added = made(titles.on(gone, 'b').insert('c', 'C'));
    const back = made(titles.on(added, 'z').insert('b', 'B again'));

    expect(idsIn(added)).toStrictEqual(['a', 'c']);
    expect(idsIn(back)).toStrictEqual(['a', 'b', 'c']);
  });

  describe('what a hostile phone stored', () => {
    it('isn’t shown, written to, taken out or put in under an id that fails the checks ids are given', () => {
      const shelf = shared.list(shared.record({ title: shared.string() }), bookId);
      const bad = 'Not An Id' as BookId;
      const copy = hostile(made(shelf.on(emptyCopy(), 'a').insert(emma, { title: 'Emma' })), [
        { kind: 'add', path: [[bad]], after: null },
        { kind: 'set', path: [[bad], 'title'], value: 'Stored all the same' },
      ]);
      const act = shelf.on(copy, 'a');

      expect(shelf.read(copy)).toStrictEqual([{ id: 'emma', value: { title: 'Emma' } }]);
      expect([
        act.at(bad).title.set('x'),
        act.remove(bad),
        act.insert(bad, { title: 'x' }),
      ]).toStrictEqual([null, null, null]);
      // The item beside it is reached as ever.
      expect(act.at(emma).title.set('Emma!')).not.toBeNull();
      expect(act.remove(emma)).not.toBeNull();
    });

    it('isn’t shown, written to, taken out or put in under an id a brand’s parse reads as other text', () => {
      const shelf = shared.list(
        shared.string(),
        shared.string().brand((id) => id.toLowerCase()),
      );
      const copy = hostile(emptyCopy(), [
        { kind: 'add', path: [['EMMA']], after: null },
        { kind: 'set', path: [['EMMA']], value: 'In capitals' },
      ]);
      const act = shelf.on(copy, 'a');

      expect(shelf.read(copy)).toStrictEqual([]);
      expect([act.at('EMMA').set('x'), act.remove('EMMA'), act.insert('EMMA', 'x')]).toStrictEqual([
        null,
        null,
        null,
      ]);
      expect(shelf.read(made(act.insert('emma', 'In small letters')))).toStrictEqual([
        { id: 'emma', value: 'In small letters' },
      ]);
    });

    it('still gives a new item the last place, after an item stored under an id that isn’t one', () => {
      const shelf = shared.list(shared.string(), bookId);
      const copy = hostile(made(shelf.on(emptyCopy(), 'm').insert(emma, 'Emma')), [
        { kind: 'add', path: [['Not An Id']], after: 'emma' },
      ]);
      const [left, right] = synced(
        made(shelf.on(copy, 'b').insert(dune, 'Dune')),
        made(shelf.on(copy, 'z').insert('kim' as BookId, 'Kim')),
      );

      expect(
        [shelf.read(left), shelf.read(right)].map((shown) => shown.map(({ id }) => id)),
      ).toStrictEqual([
        ['emma', 'dune', 'kim'],
        ['emma', 'dune', 'kim'],
      ]);
    });

    it('isn’t shown as an item when nothing put it in', () => {
      const copy = hostile(listing(['a']), [
        { kind: 'set', path: [['ghost']], value: 'Boo' },
        { kind: 'remove', path: [['gone']] },
      ]);

      expect(idsIn(copy)).toStrictEqual(['a']);
      expect(titles.on(copy, 'a').at('ghost').set('x')).toBeNull();
    });

    it('isn’t shown as an item when it was put in with no place, as a set’s member is', () => {
      const copy = hostile(listing(['a']), [{ kind: 'add', path: [['"member"']] }]);

      expect(idsIn(copy)).toStrictEqual(['a']);
    });

    it('shows as the item’s fallback when what it holds fails the item’s checks', () => {
      const copy = hostile(listing(['a']), [{ kind: 'set', path: [['a']], value: 7 }]);

      expect(titles.read(copy)).toStrictEqual([{ id: 'a', value: 'Untitled' }]);
    });

    it('shows one item under each id, though a brand’s parse would read another id as the same', () => {
      const shelf = shared.list(
        shared.string(),
        shared.string().brand((id) => id.toLowerCase()),
      );
      const copy = hostile(emptyCopy(), [
        { kind: 'add', path: [['EMMA']], after: null },
        { kind: 'set', path: [['EMMA']], value: 'In capitals' },
        { kind: 'add', path: [['emma']], after: null },
        { kind: 'set', path: [['emma']], value: 'In small letters' },
      ]);

      expect(shelf.read(copy)).toStrictEqual([{ id: 'emma', value: 'In small letters' }]);
    });
  });

  it.each(['__proto__', 'constructor', 'toString', 'hasOwnProperty'])(
    'holds an item whose id is %s as any other',
    (id) => {
      const copy = made(titles.on(listing(['a']), 'm').insert(id, 'Odd'));
      const changed = made(titles.on(copy, 'm').at(id).set('Odder'));
      const [heard] = synced(emptyCopy(), changed);

      expect(titles.read(copy)).toStrictEqual([
        { id: 'a', value: 'A' },
        { id, value: 'Odd' },
      ]);
      expect(titles.read(heard)).toStrictEqual([
        { id: 'a', value: 'A' },
        { id, value: 'Odder' },
      ]);
      expect(idsIn(made(titles.on(changed, 'm').remove(id)))).toStrictEqual(['a']);
      expect(
        titles
          .on(listing(['a']), 'm')
          .at(id)
          .set('x'),
      ).toBeNull();
    },
  );

  describe('filled as a new item of another list', () => {
    const shelves = shared.list(shared.list(shared.string(), bookId));

    it('holds the items given, in their order', () => {
      const copy = made(
        shelves.on(emptyCopy(), 'a').insert('top', [
          { id: emma, value: 'Emma' },
          { id: dune, value: 'Dune' },
        ]),
      );

      expect(shelves.read(copy)).toStrictEqual([
        {
          id: 'top',
          value: [
            { id: 'emma', value: 'Emma' },
            { id: 'dune', value: 'Dune' },
          ],
        },
      ]);
      expect(versionOf(copy)).toStrictEqual({ a: 1 });
    });

    it('holds none when given none', () => {
      const copy = made(shelves.on(emptyCopy(), 'a').insert('top', []));

      expect(shelves.read(copy)).toStrictEqual([{ id: 'top', value: [] }]);
    });

    it('refuses the new item when an id inside it fails the checks ids are given', () => {
      expect(
        shelves.on(emptyCopy(), 'a').insert('top', [
          { id: emma, value: 'Emma' },
          { id: 'Not An Id' as BookId, value: 'x' },
        ]),
      ).toBeNull();
    });

    it('writes to an item of a list inside an item', () => {
      const copy = made(shelves.on(emptyCopy(), 'a').insert('top', [{ id: emma, value: 'Emma' }]));
      const added = made(shelves.on(copy, 'a').at('top').insert(dune, 'Dune'));
      const changed = made(shelves.on(added, 'a').at('top').at(emma).set('Emma!'));

      expect(shelves.read(changed)).toStrictEqual([
        {
          id: 'top',
          value: [
            { id: 'emma', value: 'Emma!' },
            { id: 'dune', value: 'Dune' },
          ],
        },
      ]);
      expect(shelves.read(made(shelves.on(changed, 'a').at('top').remove(emma)))).toStrictEqual([
        { id: 'top', value: [{ id: 'dune', value: 'Dune' }] },
      ]);
    });
  });

  it('gives a list that resolves otherwise, and leaves the one it was said of as it was', () => {
    const keeping = titles.resolve(shared.addWins);
    const copy = made(keeping.on(emptyCopy(), 'a').insert('a', 'A'));

    expectTypeOf(keeping.read(copy)).toEqualTypeOf<readonly Listed<string, string>[]>();
    expect(keeping.read(copy)).toStrictEqual([{ id: 'a', value: 'A' }]);
    expect(titles.read(copy)).toStrictEqual([{ id: 'a', value: 'A' }]);
  });
});

describe('a set', () => {
  const tags = shared.set(shared.string().min(1));

  /** A copy in which `phone` put each of `members` in, in order. */
  function holding(members: readonly string[], phone = 'm', copy = emptyCopy()): SharedCopy {
    return members.reduce((before, member) => made(tags.on(before, phone).add(member)), copy);
  }

  it('shows no members in a copy nobody has written to', () => {
    expectTypeOf(tags.read(emptyCopy())).toEqualTypeOf<readonly string[]>();
    expect(tags.read(emptyCopy())).toStrictEqual([]);
  });

  it('shows a member once it’s put in, and not once it’s taken out', () => {
    const copy = holding(['fiction', 'classic']);
    const act = tags.on(copy, 'z');

    expectTypeOf(act.add).toEqualTypeOf<(member: string) => SharedCopy | null>();
    expectTypeOf(act.remove).toEqualTypeOf<(member: string) => SharedCopy | null>();
    expect(tags.read(copy)).toStrictEqual(['classic', 'fiction']);
    expect(tags.read(made(act.remove('classic')))).toStrictEqual(['fiction']);
    expect(Object.keys(act)).toStrictEqual(['add', 'remove']);
  });

  it('shows a member again once it’s put back', () => {
    const gone = made(tags.on(holding(['fiction']), 'm').remove('fiction'));

    expect(tags.read(made(tags.on(gone, 'z').add('fiction')))).toStrictEqual(['fiction']);
  });

  it('shows its members in one order, whichever was put in first', () => {
    const members = ['b', 'a', 'B', 'c', 'aa'];

    expect(tags.read(holding(members))).toStrictEqual(['B', 'a', 'aa', 'b', 'c']);
    expect(tags.read(holding(members.toReversed()))).toStrictEqual(['B', 'a', 'aa', 'b', 'c']);
  });

  it('shows numbers in one order, whichever was put in first', () => {
    const counts = shared.set(shared.number());
    const members = [2, 10, -1, 9];
    const [one, other] = [members, members.toReversed()].map((order) =>
      order.reduce((copy, member) => made(counts.on(copy, 'a').add(member)), emptyCopy()),
    );

    assert(one !== undefined && other !== undefined);
    expect(counts.read(one)).toStrictEqual(counts.read(other));
    expect(counts.read(one).toSorted((a, b) => a - b)).toStrictEqual([-1, 2, 9, 10]);
  });

  it('shows a member once, however often it’s put in', () => {
    const [left, right] = synced(holding(['a', 'a', 'b'], 'x'), holding(['a', 'c'], 'y'));

    expect([tags.read(left), tags.read(right)]).toStrictEqual([
      ['a', 'b', 'c'],
      ['a', 'b', 'c'],
    ]);
  });

  it('holds the number 1 and the text 1 as two members', () => {
    const mixed = shared.set(shared.literal(1, '1'));
    const both = made(mixed.on(made(mixed.on(emptyCopy(), 'a').add('1')), 'a').add(1));

    expect(mixed.read(both)).toHaveLength(2);
    expect(new Set(mixed.read(both))).toStrictEqual(new Set([1, '1']));
    expect(mixed.read(made(mixed.on(both, 'a').remove(1)))).toStrictEqual(['1']);
    expect(mixed.read(made(mixed.on(both, 'a').remove('1')))).toStrictEqual([1]);
  });

  it('holds true, false and numbers as members', () => {
    const flags = shared.set(shared.boolean());
    const counts = shared.set(shared.number().int());
    const flagged = made(flags.on(made(flags.on(emptyCopy(), 'a').add(true)), 'a').add(false));
    const counted = made(counts.on(made(counts.on(emptyCopy(), 'a').add(0)), 'a').add(7));

    expectTypeOf(flags.read(flagged)).toEqualTypeOf<readonly boolean[]>();
    expect(new Set(flags.read(flagged))).toStrictEqual(new Set([true, false]));
    expect(new Set(counts.read(counted))).toStrictEqual(new Set([0, 7]));
  });

  it('refuses a member that fails the member’s checks, to put in or to take out', () => {
    const act = tags.on(holding(['a']), 'm');

    expect(act.add('')).toBeNull();
    expect(act.remove('')).toBeNull();
    expect(act.add(7 as unknown as string)).toBeNull();
    expect(act.remove(7 as unknown as string)).toBeNull();
  });

  it('refuses a number that isn’t one, which no set holds', () => {
    const counts = shared.set(shared.number());
    const act = counts.on(emptyCopy(), 'a');

    expect([
      act.add(Number.NaN),
      act.add(Number.POSITIVE_INFINITY),
      act.remove(Number.NaN),
    ]).toStrictEqual([null, null, null]);
  });

  it('refuses a member too long for a copy to hold', () => {
    expect(tags.on(emptyCopy(), 'a').add('x'.repeat(199))).toBeNull();
    expect(tags.on(emptyCopy(), 'a').add('x'.repeat(198))).not.toBeNull();
  });

  it.each([
    ['a number', '7'],
    ['true', 'true'],
    ['null', 'null'],
    ['a list', '["a"]'],
    ['text that fails the member’s checks', '""'],
    ['text that isn’t JSON', 'fiction'],
    ['JSON that isn’t written as a member is', ' "fiction"'],
    ['text written with an escape it doesn’t need', String.raw`"\u0061"`],
  ])('doesn’t show %s that a hostile phone put in', (_, key) => {
    const copy = hostile(holding(['a']), [{ kind: 'add', path: [[key]] }]);

    expect(tags.read(copy)).toStrictEqual(['a']);
  });

  it('doesn’t show a member a hostile phone stored a value under and never put in', () => {
    const copy = hostile(holding(['a']), [
      { kind: 'set', path: [['"ghost"']], value: true },
      { kind: 'remove', path: [['"gone"']] },
    ]);

    expect(tags.read(copy)).toStrictEqual(['a']);
  });

  describe('a member put in and taken out by phones that hadn’t heard each other', () => {
    /** Both copies, after phone c took `a` out and phone b put it in again. */
    function raced(): readonly [SharedCopy, SharedCopy] {
      const base = holding(['a', 'b']);
      return synced(made(tags.on(base, 'c').remove('a')), made(tags.on(base, 'b').add('a')));
    }

    it('is in by default, on both copies', () => {
      const [left, right] = raced();

      expect([tags.read(left), tags.read(right)]).toStrictEqual([
        ['a', 'b'],
        ['a', 'b'],
      ]);
    });

    it('is out where removing wins, on both copies', () => {
      const [left, right] = raced();
      const strict = tags.resolve(shared.removeWins);

      expectTypeOf(strict.read(left)).toEqualTypeOf<readonly string[]>();
      expect([strict.read(left), strict.read(right)]).toStrictEqual([['b'], ['b']]);
    });

    it('is out by default once a phone that heard both takes it out', () => {
      expect(tags.read(made(tags.on(raced()[0], 'a').remove('a')))).toStrictEqual(['b']);
    });

    it('is in where removing wins once a phone that heard both puts it in', () => {
      const strict = tags.resolve(shared.removeWins);

      expect(strict.read(made(strict.on(raced()[0], 'a').add('a')))).toStrictEqual(['a', 'b']);
    });
  });

  describe('of a branded text', () => {
    type Tag = string & { readonly tag: true };
    /** A tag from text: trimmed and in small letters, or null when nothing is left. */
    function parseTag(text: string): Tag | null {
      const tidy = text.trim().toLowerCase();
      return tidy === '' ? null : (tidy as Tag);
    }
    const tidied = shared.set(shared.string().brand(parseTag));

    it('shows each member as the brand, by the checks that earn it', () => {
      const lettered = shared.set(bookId);
      const copy = made(lettered.on(emptyCopy(), 'a').add(emma));

      expectTypeOf(lettered.read(copy)).toEqualTypeOf<readonly BookId[]>();
      expectTypeOf(lettered.on(copy, 'a').add).parameter(0).toEqualTypeOf<BookId>();
      expect(lettered.read(copy)).toStrictEqual(['emma']);
      expect(lettered.on(copy, 'a').add('Emma' as BookId)).toBeNull();
    });

    it('holds a member as its parse gives it, so two spellings of one are one member', () => {
      const once = made(tidied.on(emptyCopy(), 'a').add(' Fiction ' as Tag));
      const twice = made(tidied.on(once, 'a').add('fiction' as Tag));

      expectTypeOf(tidied.read(twice)).toEqualTypeOf<readonly Tag[]>();
      expect(tidied.read(once)).toStrictEqual(['fiction']);
      expect(tidied.read(twice)).toStrictEqual(['fiction']);
      expect(tidied.read(made(tidied.on(twice, 'a').remove('FICTION' as Tag)))).toStrictEqual([]);
    });

    it('refuses what its parse refuses', () => {
      expect(tidied.on(emptyCopy(), 'a').add('   ' as Tag)).toBeNull();
    });

    it('doesn’t show a member a hostile phone stored as its parse wouldn’t give it', () => {
      const copy = hostile(made(tidied.on(emptyCopy(), 'a').add('fiction' as Tag)), [
        { kind: 'add', path: [['" Fiction "']] },
        { kind: 'add', path: [['"CLASSIC"']] },
      ]);

      expect(tidied.read(copy)).toStrictEqual(['fiction']);
    });
  });

  it.each(['__proto__', 'constructor', 'toString', 'hasOwnProperty'])(
    'holds the member %s as any other',
    (member) => {
      const copy = holding(['a', member]);
      const [heard] = synced(emptyCopy(), copy);

      expect(new Set(tags.read(copy))).toStrictEqual(new Set(['a', member]));
      expect(tags.read(heard)).toStrictEqual(tags.read(copy));
      expect(tags.read(made(tags.on(copy, 'm').remove(member)))).toStrictEqual(['a']);
      expect(tags.read(holding(['a']))).toStrictEqual(['a']);
    },
  );

  describe('filled as a new item of a list', () => {
    const shelves = shared.list(tags);

    it('holds the members given', () => {
      const copy = made(shelves.on(emptyCopy(), 'a').insert('top', ['fiction', 'classic']));

      expect(shelves.read(copy)).toStrictEqual([{ id: 'top', value: ['classic', 'fiction'] }]);
      expect(versionOf(copy)).toStrictEqual({ a: 1 });
    });

    it('refuses the new item when a member given fails the member’s checks', () => {
      expect(shelves.on(emptyCopy(), 'a').insert('top', ['fiction', ''])).toBeNull();
    });

    it('puts a member in and takes one out inside an item', () => {
      const copy = made(shelves.on(emptyCopy(), 'a').insert('top', ['fiction']));
      const added = made(shelves.on(copy, 'a').at('top').add('classic'));

      expect(shelves.read(made(shelves.on(added, 'a').at('top').remove('fiction')))).toStrictEqual([
        { id: 'top', value: ['classic'] },
      ]);
    });
  });
});
