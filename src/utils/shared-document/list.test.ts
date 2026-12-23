import { assert, describe, expect, expectTypeOf, it } from 'vitest';

import { record } from './copy';
import {
  type Listed,
  type SharedCopy,
  emptyCopy,
  messageFor,
  receive,
  shared,
  versionOf,
} from './sharedDocument';
import { entryKey } from './state';
import type { Write } from './write';

// A list, read here as a whole document or inside another part. entry.test.ts has the rules it
// shares with a set.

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

  describe('an item put back with a list inside it', () => {
    const chapters = shared.list(shared.string().fallback('No heading'));
    const shelf = shared.list(shared.record({ chapters }));
    function headed(...ids: readonly string[]) {
      return ids.map((id) => ({ id, value: id.toUpperCase() }));
    }
    /** A book whose chapters a, b and c were put in by phone m, then the book taken out. */
    function takenOut(): SharedCopy {
      const held = made(
        shelf.on(emptyCopy(), 'm').insert('emma', { chapters: headed('a', 'b', 'c') }),
      );
      return made(shelf.on(held, 'm').remove('emma'));
    }
    function chaptersOf(copy: SharedCopy): readonly string[] {
      return (shelf.read(copy)[0]?.value.chapters ?? []).map(({ id }) => id);
    }

    it.each(['0a', 'zz'])(
      'keeps the order its chapters had, however they’re given, when phone %s puts it back',
      (phone) => {
        const back = made(
          shelf.on(takenOut(), phone).insert('emma', { chapters: headed('c', 'a', 'b') }),
        );

        // Nothing moves an item: one the list has held keeps its first place.
        expect(chaptersOf(back)).toStrictEqual(['a', 'b', 'c']);
      },
    );

    it('writes no place for a chapter that has one, and one for each that’s new', () => {
      const back = made(
        shelf.on(takenOut(), 'zz').insert('emma', { chapters: headed('n1', 'c', 'n2', 'a') }),
      );
      const places = back.log
        .at(-1)!
        .writes.flatMap((write) =>
          write.kind === 'add' && write.path.length === 3
            ? [[write.path.at(-1), 'after' in write ? write.after : 'no place']]
            : [],
        );

      // The new ones go after the last the list has held, in or out, each after the one before.
      expect(places).toStrictEqual([
        [['n1'], 'c'],
        [['c'], 'no place'],
        [['n2'], 'n1'],
        [['a'], 'no place'],
      ]);
      // The ones it held come first, in their old order and without `b`, then the new.
      expect(chaptersOf(back)).toStrictEqual(['a', 'c', 'n1', 'n2']);
    });

    it('shows the same on two copies where two phones each put it back at once', () => {
      const [left, right] = synced(
        made(shelf.on(takenOut(), '0a').insert('emma', { chapters: headed('c', 'b', 'x') })),
        made(shelf.on(takenOut(), 'zz').insert('emma', { chapters: headed('b', 'a', 'y') })),
      );

      expect(chaptersOf(left)).toStrictEqual(chaptersOf(right));
      // Each kept the places a, b and c had. The two new ones were each put after c at once.
      expect(chaptersOf(left).slice(0, 3)).toStrictEqual(['a', 'b', 'c']);
      expect(chaptersOf(left).slice(3).toSorted()).toStrictEqual(['x', 'y']);
      // No chapter has more than its one place, so none is in a ring.
      const stored = left.state.root.entries?.['id:emma']?.node?.parts?.chapters?.entries ?? {};

      expect(Object.values(stored).map((entry) => entry.placed?.after)).toStrictEqual([
        null,
        'a',
        'b',
        'c',
        'c',
      ]);
    });

    it('gives an id that’s given twice one place', () => {
      const twice = made(
        shelf.on(emptyCopy(), 'm').insert('emma', { chapters: headed('a', 'b', 'a') }),
      );
      const places = twice.log
        .at(-1)!
        .writes.filter(
          (write) => write.kind === 'add' && write.path.length === 3 && 'after' in write,
        );

      expect(places).toHaveLength(2);
      expect(chaptersOf(twice)).toStrictEqual(['a', 'b']);
    });
  });

  describe('an item taken out while another phone wrote inside an item of a list it holds', () => {
    const chapter = shared.record({ heading: shared.string().fallback('No heading') });
    function shelfOf(resolveInner: 'addWins' | 'removeWins') {
      const chapters = shared.list(chapter).resolve(shared[resolveInner]);
      return shared
        .list(shared.record({ title: shared.string().fallback('Untitled'), chapters }))
        .resolve(shared.addWins);
    }

    /** Both copies after phone b took Emma out as phone c changed a heading of hers. */
    function raced(shelf: ReturnType<typeof shelfOf>) {
      const base = made(
        shelf.on(emptyCopy(), 'a').insert('emma', {
          title: 'Emma',
          chapters: [
            { id: 'one', value: { heading: 'First' } },
            { id: 'two', value: { heading: 'Second' } },
          ],
        }),
      );
      return synced(
        made(shelf.on(base, 'b').remove('emma')),
        made(shelf.on(base, 'c').at('emma').chapters.at('one').heading.set('Changed at once')),
      );
    }

    it('keeps the inner item where both lists keep what’s written at once, holding only that write', () => {
      const shelf = shelfOf('addWins');
      const [left, right] = raced(shelf);

      // The removal replaced the chapter's own word that it's in, with the rest of the book.
      // What's left inside it speaks for it, as it does for the book.
      expect(shelf.read(left)).toStrictEqual([
        {
          id: 'emma',
          value: {
            title: 'Untitled',
            chapters: [{ id: 'one', value: { heading: 'Changed at once' } }],
          },
        },
      ]);
      expect(shelf.read(right)).toStrictEqual(shelf.read(left));
    });

    it('leaves the inner item out where its own list keeps a removal, though the outer keeps the item', () => {
      const shelf = shelfOf('removeWins');
      const [left, right] = raced(shelf);

      expect(shelf.read(left)).toStrictEqual([
        { id: 'emma', value: { title: 'Untitled', chapters: [] } },
      ]);
      expect(shelf.read(right)).toStrictEqual(shelf.read(left));
    });

    it('lets the inner item be written again once it shows, and refuses it where it doesn’t', () => {
      const [keeping, dropping] = [shelfOf('addWins'), shelfOf('removeWins')];
      const [kept] = raced(keeping);
      const [dropped] = raced(dropping);

      const again = made(keeping.on(kept, 'd').at('emma').chapters.at('one').heading.set('Again'));

      expect(keeping.read(again)[0]?.value.chapters).toStrictEqual([
        { id: 'one', value: { heading: 'Again' } },
      ]);
      expect(
        dropping.on(dropped, 'd').at('emma').chapters.at('one').heading.set('Again'),
      ).toBeNull();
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

    it('isn’t in the list when it was put in with no place, so it can be put in', () => {
      const copy = hostile(listing(['a']), [{ kind: 'add', path: [['b']] }]);

      // Not in, so nothing is written inside it or takes it out.
      expect(titles.on(copy, 'a').at('b').set('x')).toBeNull();
      expect(titles.on(copy, 'a').remove('b')).toBeNull();
      // And `insert` gives it the place it lacks.
      const put = made(titles.on(copy, 'a').insert('b', 'B'));

      expect(titles.read(put)).toStrictEqual([
        { id: 'a', value: 'A' },
        { id: 'b', value: 'B' },
      ]);
    });

    it('refuses a write inside an item of a list nothing was ever written to', () => {
      // Inside a record too, where nothing at all is stored at the list's place.
      const shelf = shared.record({ titles });

      expect(titles.on(emptyCopy(), 'a').at('a').set('x')).toBeNull();
      expect(titles.on(emptyCopy(), 'a').remove('a')).toBeNull();
      expect(shelf.on(emptyCopy(), 'a').titles.at('a').set('x')).toBeNull();
      expect(shelf.on(emptyCopy(), 'a').titles.remove('a')).toBeNull();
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
