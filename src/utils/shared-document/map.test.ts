import { assert, describe, expect, expectTypeOf, it } from 'vitest';

import { record } from './copy';
import {
  type Keyed,
  type SharedCopy,
  compact,
  emptyCopy,
  messageFor,
  receive,
  shared,
  versionOf,
} from './sharedDocument';
import type { Write } from './write';

// A map: parts under keys, in the order of the keys, read here as a whole document or inside
// another part.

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

/** `copy` once it has merged all `other` knows, sent as a whole state: every object in it made anew. */
function mergedWhole(copy: SharedCopy, other: SharedCopy): SharedCopy {
  return receive(copy, messageFor(compact(other), {}));
}

/** Each plain list and plain object in `value`, at any depth, that isn't frozen: by its path. */
function unfrozenIn(value: unknown, path = '$'): readonly string[] {
  if (typeof value !== 'object' || value === null) return [];
  const proto: unknown = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== Array.prototype) return [];
  const inside = Object.entries(value).flatMap(([key, part]) => unfrozenIn(part, `${path}.${key}`));
  return Object.isFrozen(value) ? inside : [path, ...inside];
}

type BookId = string & { readonly book: true };
const bookId = shared
  .string()
  .regex(/^[a-z]+$/)
  .brand<BookId>();
const emma = 'emma' as BookId;
const dune = 'dune' as BookId;

describe('a map', () => {
  const titles = shared.map(shared.string(), shared.string().fallback('Untitled'));

  /** A copy in which `phone` put an entry under each of `keys`, in order, each holding its key in capitals. */
  function holding(keys: readonly string[], phone = 'm', copy = emptyCopy()): SharedCopy {
    return keys.reduce(
      (before, key) => made(titles.on(before, phone).set(key, key.toUpperCase())),
      copy,
    );
  }

  /** The keys `copy` shows, in order. */
  function keysIn(copy: SharedCopy): readonly string[] {
    return titles.read(copy).map(({ key }) => key);
  }

  const book = shared.record({
    title: shared.string().fallback('Untitled'),
    note: shared.string(),
  });
  const books = shared.map(shared.string(), book);
  const keeping = books.resolve(shared.addWins);

  it('shows no entries in a copy nobody has written to', () => {
    expectTypeOf(titles.read(emptyCopy())).toEqualTypeOf<readonly Keyed<string, string>[]>();
    expect(titles.read(emptyCopy())).toStrictEqual([]);
  });

  it('shows an entry under each key set, holding what it was given', () => {
    expect(titles.read(holding(['a', 'b']))).toStrictEqual([
      { key: 'a', value: 'A' },
      { key: 'b', value: 'B' },
    ]);
  });

  it('types keys, entries and actions by the parts it was made of', () => {
    const shelf = shared.map(bookId, book);
    const act = shelf.on(emptyCopy(), 'a');

    expectTypeOf(shelf.read(emptyCopy())).toEqualTypeOf<
      readonly Keyed<BookId, { readonly title: string; readonly note: string | undefined }>[]
    >();
    expectTypeOf(act.at).parameter(0).toEqualTypeOf<BookId>();
    expectTypeOf(act.at(emma).title.set).toEqualTypeOf<(value: string) => SharedCopy | null>();
    expectTypeOf(act.set).toEqualTypeOf<
      (
        key: BookId,
        initial: { readonly title?: string; readonly note?: string },
      ) => SharedCopy | null
    >();
    expectTypeOf(act.remove).toEqualTypeOf<(key: BookId) => SharedCopy | null>();
    expect(Object.keys(act)).toStrictEqual(['at', 'set', 'remove']);
  });

  describe('the order it shows its entries in', () => {
    it('is that of the keys’ code units for letters and digits, whichever was set first', () => {
      const keys = ['b', 'a', 'B', 'ä', '10', '9'];

      expect(keysIn(holding(keys))).toStrictEqual(['10', '9', 'B', 'a', 'b', 'ä']);
      expect(keysIn(holding(keys.toReversed()))).toStrictEqual(['10', '9', 'B', 'a', 'b', 'ä']);
    });

    it('is that of the keys themselves, not of the JSON text each is stored as', () => {
      const keys = ['New York', 'New', 'a"', 'a!', 'a', 'a\n', ''];

      // As stored, a key ends at a quote, which a space and `!` come before, and a new line is
      // written with a backslash: `"New York"` sorts before `"New"`, and `"a\n"` last.
      expect(keysIn(holding(keys))).toStrictEqual(['', 'New', 'New York', 'a', 'a\n', 'a!', 'a"']);
      expect(keysIn(holding(keys.toReversed()))).toStrictEqual(keysIn(holding(keys)));
    });

    it('is that of numbers’ size, not of the text they write as', () => {
      const counts = shared.map(shared.number(), shared.string());
      const keys = [2, 10, -1];
      const [one, other] = [keys, keys.toReversed()].map((order) =>
        order.reduce((copy, key) => made(counts.on(copy, 'a').set(key, 'x')), emptyCopy()),
      );

      assert(one !== undefined && other !== undefined);
      expectTypeOf(counts.read(one)).toEqualTypeOf<readonly Keyed<number, string | undefined>[]>();
      expect(counts.read(one).map(({ key }) => key)).toStrictEqual([-1, 2, 10]);
      expect(counts.read(other).map(({ key }) => key)).toStrictEqual([-1, 2, 10]);
    });

    it('puts false and true first, then numbers, then text, whichever was set first', () => {
      type Mixed = '1' | 'a' | 2 | 10 | boolean;
      const mixed = shared.map(shared.literal('1', 'a', 10, 2, true, false), shared.string());
      const keys: readonly Mixed[] = ['a', 10, true, '1', false, 2];
      /** The keys shown by a copy that set each of `order`, in order. */
      function keysOf(order: readonly Mixed[]): readonly Mixed[] {
        const copy = order.reduce<SharedCopy>(
          (before, key) => made(mixed.on(before, 'a').set(key, 'x')),
          emptyCopy(),
        );
        return mixed.read(copy).map(({ key }) => key);
      }

      expect(keysOf(keys)).toStrictEqual([false, true, 2, 10, '1', 'a']);
      expect(keysOf(keys.toReversed())).toStrictEqual([false, true, 2, 10, '1', 'a']);
    });

    it('puts false before true', () => {
      const flags = shared.map(shared.boolean(), shared.string());
      const both = made(
        flags.on(made(flags.on(emptyCopy(), 'a').set(true, 'yes')), 'a').set(false, 'no'),
      );

      expect(flags.read(both)).toStrictEqual([
        { key: false, value: 'no' },
        { key: true, value: 'yes' },
      ]);
    });

    it('is the same on both copies when two phones set different keys at once', () => {
      const [left, right] = synced(holding(['b', 'd'], 'z'), holding(['c', 'a'], 'b'));

      expect([keysIn(left), keysIn(right)]).toStrictEqual([
        ['a', 'b', 'c', 'd'],
        ['a', 'b', 'c', 'd'],
      ]);
    });
  });

  describe('its keys', () => {
    it('are two when one is the number 1 and the other the text 1', () => {
      const mixed = shared.map(shared.literal(1, '1'), shared.string());
      const both = made(
        mixed.on(made(mixed.on(emptyCopy(), 'a').set(1, 'number')), 'a').set('1', 'text'),
      );

      expect(mixed.read(both)).toStrictEqual([
        { key: 1, value: 'number' },
        { key: '1', value: 'text' },
      ]);
      expect(mixed.read(made(mixed.on(both, 'a').remove(1)))).toStrictEqual([
        { key: '1', value: 'text' },
      ]);
      expect(mixed.read(made(mixed.on(both, 'a').at('1').set('changed')))).toStrictEqual([
        { key: 1, value: 'number' },
        { key: '1', value: 'changed' },
      ]);
    });

    it.each(['__proto__', 'constructor', 'toString', 'hasOwnProperty'])(
      'may be %s, held as any other',
      (key) => {
        const copy = holding(['a', key]);
        const changed = made(titles.on(copy, 'm').at(key).set('Odd'));
        const [heard] = synced(emptyCopy(), changed);

        expect(new Set(keysIn(copy))).toStrictEqual(new Set(['a', key]));
        expect(titles.read(heard).find((entry) => entry.key === key)).toStrictEqual({
          key,
          value: 'Odd',
        });
        expect(keysIn(made(titles.on(changed, 'm').remove(key)))).toStrictEqual(['a']);
        expect(
          titles
            .on(holding(['a']), 'm')
            .at(key)
            .set('x'),
        ).toBeNull();
      },
    );

    it('are refused, to set, write under or take out, when they fail the checks keys are given', () => {
      const shelf = shared.map(shared.string().min(2), shared.string());
      const act = shelf.on(made(shelf.on(emptyCopy(), 'a').set('ok', 'fine')), 'a');

      expect([act.set('k', 'x'), act.remove('k'), act.at('k').set('x')]).toStrictEqual([
        null,
        null,
        null,
      ]);
      expect([
        act.set(7 as unknown as string, 'x'),
        act.remove(7 as unknown as string),
        act.at(7 as unknown as string).set('x'),
      ]).toStrictEqual([null, null, null]);
      expect(act.at('ok').set('changed')).not.toBeNull();
    });

    it('are refused when they’re a number that isn’t one, and minus 0 is 0', () => {
      const counts = shared.map(shared.number(), shared.string());
      const act = counts.on(emptyCopy(), 'a');

      expect([
        act.set(Number.NaN, 'x'),
        act.set(Number.POSITIVE_INFINITY, 'x'),
        act.remove(Number.NaN),
      ]).toStrictEqual([null, null, null]);
      expect(counts.read(made(act.set(-0, 'zero')))).toStrictEqual([{ key: 0, value: 'zero' }]);
    });

    it('are refused when they’re too long for a copy to hold', () => {
      expect(titles.on(emptyCopy(), 'a').set('x'.repeat(199), 'x')).toBeNull();
      expect(titles.on(emptyCopy(), 'a').set('x'.repeat(198), 'x')).not.toBeNull();
    });

    it('are typed as their brand, by the checks that earn it', () => {
      const shelf = shared.map(bookId, shared.string());
      const copy = made(shelf.on(emptyCopy(), 'a').set(emma, 'Emma'));

      expectTypeOf(shelf.read(copy)).toEqualTypeOf<readonly Keyed<BookId, string | undefined>[]>();
      expect(shelf.read(copy)).toStrictEqual([{ key: 'emma', value: 'Emma' }]);
      expect(shelf.on(copy, 'a').set('Emma' as BookId, 'x')).toBeNull();
      expect(
        shelf
          .on(copy, 'a')
          .at('Emma' as BookId)
          .set('x'),
      ).toBeNull();
    });

    it('are held as a brand’s parse gives them, so two spellings of one reach one entry', () => {
      type Tag = string & { readonly tag: true };
      const tidied = shared.map(
        shared.string().brand((text): Tag | null => {
          const tidy = text.trim().toLowerCase();
          return tidy === '' ? null : (tidy as Tag);
        }),
        shared.string(),
      );
      const once = made(tidied.on(emptyCopy(), 'a').set(' Fiction ' as Tag, 'first'));
      const twice = made(tidied.on(once, 'a').set('fiction' as Tag, 'second'));
      const changed = made(
        tidied
          .on(twice, 'a')
          .at('FICTION' as Tag)
          .set('third'),
      );

      expect(tidied.read(once)).toStrictEqual([{ key: 'fiction', value: 'first' }]);
      expect(tidied.read(twice)).toStrictEqual([{ key: 'fiction', value: 'second' }]);
      expect(tidied.read(changed)).toStrictEqual([{ key: 'fiction', value: 'third' }]);
      expect(tidied.read(made(tidied.on(changed, 'a').remove(' fiction' as Tag)))).toStrictEqual(
        [],
      );
      expect(tidied.on(emptyCopy(), 'a').set('   ' as Tag, 'x')).toBeNull();
      // One a hostile phone stored as the parse wouldn't give it isn't an entry.
      expect(tidied.read(hostile(once, [{ kind: 'add', path: [['" Fiction "']] }]))).toStrictEqual([
        { key: 'fiction', value: 'first' },
      ]);
    });
  });

  describe('what a hostile phone stored', () => {
    it.each([
      ['a number', '7'],
      ['true', 'true'],
      ['null', 'null'],
      ['a list', '["a"]'],
      ['text that isn’t JSON', 'raw'],
      ['JSON that isn’t written as a key is', ' "b"'],
      ['text written with an escape it doesn’t need', String.raw`"\u0062"`],
    ])('isn’t shown under %s where keys are text', (_, stored) => {
      const copy = hostile(holding(['a']), [
        { kind: 'add', path: [[stored]] },
        { kind: 'set', path: [[stored]], value: 'Stored all the same' },
      ]);

      expect(titles.read(copy)).toStrictEqual([{ key: 'a', value: 'A' }]);
    });

    it('refuses a key that wouldn’t read back as itself, in every action', () => {
      const endless = shared.map(shared.literal(Infinity, -Infinity, 5), shared.string());
      const growing = shared.map(
        shared.string().brand((text) => `${text}!`),
        shared.string(),
      );
      const held = made(endless.on(emptyCopy(), 'a').set(5, 'five'));

      // JSON writes an infinity as null, which is no key of this map.
      expect(endless.on(held, 'a').set(Infinity, 'plus')).toBeNull();
      expect(endless.on(held, 'a').at(-Infinity).set('minus')).toBeNull();
      expect(endless.on(held, 'a').remove(Infinity)).toBeNull();
      expect(endless.read(held)).toStrictEqual([{ key: 5, value: 'five' }]);
      // Stored under "k!!", this key would read back as "k!!!".
      expect(growing.on(emptyCopy(), 'a').set('k!', 'x')).toBeNull();
    });

    it('shows an entry nothing put in, for a value stored inside it, only where putting in wins', () => {
      // A write with no description, inside an entry no phone ever set. It speaks for the entry
      // as what's left inside a removed one does, and against it stands only that nothing put it in.
      const copy = hostile(holding(['a']), [{ kind: 'set', path: [['"b"']], value: 'Slipped in' }]);
      const keeping = titles.resolve(shared.addWins);

      expect(titles.read(copy)).toStrictEqual([{ key: 'a', value: 'A' }]);
      expect(titles.on(copy, 'm').at('b').set('x')).toBeNull();
      expect(keeping.read(copy)).toStrictEqual([
        { key: 'a', value: 'A' },
        { key: 'b', value: 'Slipped in' },
      ]);
      // And there it can be taken out like any other.
      const out = made(keeping.on(copy, 'm').remove('b'));

      expect(keeping.read(out)).toStrictEqual([{ key: 'a', value: 'A' }]);
    });

    it('isn’t shown, written to or taken out under a key that fails the checks keys are given', () => {
      const shelf = shared.map(bookId, shared.string());
      const bad = 'Not A Key' as BookId;
      const copy = hostile(made(shelf.on(emptyCopy(), 'a').set(emma, 'Emma')), [
        { kind: 'add', path: [[JSON.stringify(bad)]] },
        { kind: 'set', path: [[JSON.stringify(bad)]], value: 'Stored all the same' },
      ]);
      const act = shelf.on(copy, 'a');

      expect(shelf.read(copy)).toStrictEqual([{ key: 'emma', value: 'Emma' }]);
      expect([act.at(bad).set('x'), act.remove(bad), act.set(bad, 'x')]).toStrictEqual([
        null,
        null,
        null,
      ]);
    });

    it('isn’t shown as an entry when nothing put it in', () => {
      const copy = hostile(holding(['a']), [
        { kind: 'set', path: [['"ghost"']], value: 'Boo' },
        { kind: 'remove', path: [['"gone"']] },
      ]);

      expect(titles.read(copy)).toStrictEqual([{ key: 'a', value: 'A' }]);
      expect(titles.on(copy, 'a').at('ghost').set('x')).toBeNull();
      expect(titles.on(copy, 'a').remove('ghost')).toBeNull();
    });

    it('shows as the entry’s fallback when what it holds fails the entry’s checks', () => {
      const copy = hostile(holding(['a']), [{ kind: 'set', path: [['"a"']], value: 7 }]);

      expect(titles.read(copy)).toStrictEqual([{ key: 'a', value: 'Untitled' }]);
    });
  });

  describe('the actions of one entry', () => {
    it('write inside the entry under the key, and no other', () => {
      const copy = made(
        titles
          .on(holding(['a', 'b']), 'z')
          .at('b')
          .set('Bee'),
      );

      expect(titles.read(copy)).toStrictEqual([
        { key: 'a', value: 'A' },
        { key: 'b', value: 'Bee' },
      ]);
    });

    it('refuse under a key that was never set, or was taken out', () => {
      const copy = made(titles.on(holding(['a', 'b']), 'm').remove('a'));

      expect(titles.on(copy, 'm').at('never').set('x')).toBeNull();
      expect(titles.on(copy, 'm').at('a').set('A again')).toBeNull();
      expect(titles.on(emptyCopy(), 'm').at('a').set('A')).toBeNull();
    });

    it('refuse what the entry’s own checks refuse', () => {
      const named = shared.map(shared.string(), shared.string().min(1));
      const copy = made(named.on(emptyCopy(), 'a').set('a', 'A'));

      expect(named.on(copy, 'a').at('a').set('')).toBeNull();
      expect(named.on(copy, 'a').set('b', '')).toBeNull();
    });

    it('refuse every write beneath an entry of a list that was taken out', () => {
      const shelves = shared.list(shared.record({ books: titles }));
      const filled = made(
        shelves.on(emptyCopy(), 'a').insert('top', { books: [{ key: 'emma', value: 'Emma' }] }),
      );
      const inside = shelves.on(made(shelves.on(filled, 'a').remove('top')), 'a').at('top').books;
      const within = shelves.on(filled, 'a').at('top').books;

      expect([
        inside.at('emma').set('Emma!'),
        inside.set('dune', 'Dune'),
        inside.set('emma', 'Emma'),
        inside.remove('emma'),
      ]).toStrictEqual([null, null, null, null]);
      expect([
        within.at('emma').set('Emma!'),
        within.set('dune', 'Dune'),
        within.set('emma', 'Emma'),
        within.remove('emma'),
      ]).not.toContain(null);
    });

    it('refuse beneath an entry that’s out, though another phone set a key inside it at once', () => {
      const shelves = shared.map(shared.string(), shared.record({ books: titles }));
      const base = made(shelves.on(emptyCopy(), 'a').set('top', {}));
      const [left] = synced(
        made(shelves.on(base, 'b').remove('top')),
        made(shelves.on(base, 'c').at('top').books.set('emma', 'Emma')),
      );
      const inside = shelves.on(left, 'b').at('top').books;

      expect(shelves.read(left)).toStrictEqual([]);
      expect([
        inside.at('emma').set('Emma!'),
        inside.remove('emma'),
        inside.set('dune', 'Dune'),
      ]).toStrictEqual([null, null, null]);
    });
  });

  describe('taking an entry out', () => {
    it('takes out the entry under the key, with what it holds, and leaves the rest', () => {
      const copy = made(titles.on(holding(['a', 'b', 'c']), 'z').remove('b'));

      expect(titles.read(copy)).toStrictEqual([
        { key: 'a', value: 'A' },
        { key: 'c', value: 'C' },
      ]);
    });

    it('refuses a key that was never set, and one that’s out already', () => {
      const copy = made(titles.on(holding(['a', 'b']), 'm').remove('a'));

      expect(titles.on(copy, 'm').remove('never')).toBeNull();
      expect(titles.on(copy, 'm').remove('a')).toBeNull();
      expect(titles.on(emptyCopy(), 'm').remove('a')).toBeNull();
    });
  });

  describe('setting a key that’s in', () => {
    /** A copy with one book under `k`, and it once phone b has set the key again with a title only. */
    function replaced() {
      const first = made(books.on(emptyCopy(), 'a').set('k', { title: 'Emma', note: 'Lent out' }));
      return { first, again: made(books.on(first, 'b').set('k', { title: 'Dune' })) };
    }

    it('puts the new entry in place of the old: a part the new one leaves out shows its fallback', () => {
      const { first, again } = replaced();

      expect(books.read(first)).toStrictEqual([
        { key: 'k', value: { title: 'Emma', note: 'Lent out' } },
      ]);
      expect(books.read(again)).toStrictEqual([
        { key: 'k', value: { title: 'Dune', note: undefined } },
      ]);
    });

    it('leaves none of the old entry’s writes stored', () => {
      const { first, again } = replaced();

      expect(JSON.stringify(first.state)).toContain('"Lent out"');
      expect(JSON.stringify(again.state)).not.toContain('"Lent out"');
      expect(JSON.stringify(again.state)).not.toContain('"Emma"');
      expect(again.state.root).toStrictEqual({
        entries: {
          'id:"k"': {
            here: [{ value: true, at: ['b', 1, 0] }],
            node: { parts: { title: { cell: [{ value: 'Dune', at: ['b', 1, 1] }] } } },
          },
        },
      });
    });

    it('replaces the old entry on a copy that hears of it later, too', () => {
      const { first, again } = replaced();
      const noted = made(books.on(first, 'a').at('k').note.set('Back'));
      const [left, right] = synced(again, first);

      expect([books.read(left), books.read(right)]).toStrictEqual([
        [{ key: 'k', value: { title: 'Dune', note: undefined } }],
        [{ key: 'k', value: { title: 'Dune', note: undefined } }],
      ]);
      // What a phone wrote inside without hearing of the new entry stays beside it.
      expect(books.read(synced(again, noted)[0])).toStrictEqual([
        { key: 'k', value: { title: 'Dune', note: 'Back' } },
      ]);
    });

    it('is refused when what the entry is given fails the entry’s checks', () => {
      const { first } = replaced();

      expect(books.on(first, 'b').set('k', { title: 7 as unknown as string })).toBeNull();
      expect(books.read(first)).toStrictEqual([
        { key: 'k', value: { title: 'Emma', note: 'Lent out' } },
      ]);
    });
  });

  describe('a key two phones set at once', () => {
    it('shows the same on both copies, each part by the write of the phone whose id sorts last', () => {
      const [left, right] = synced(
        made(books.on(emptyCopy(), 'b').set('k', { title: 'From b', note: 'B’s note' })),
        made(books.on(emptyCopy(), 'c').set('k', { title: 'From c' })),
      );
      // Neither entry replaced the other, so a part only one of them gave shows as that one gave it.
      const merged = [{ key: 'k', value: { title: 'From c', note: 'B’s note' } }];

      expect([books.read(left), books.read(right)]).toStrictEqual([merged, merged]);
    });

    it('shows one entry, by the item’s own resolver', () => {
      const longest = shared.map(
        shared.string(),
        shared.string().resolve((all) => all.reduce((a, b) => (b.length > a.length ? b : a))),
      );
      const [left, right] = synced(
        made(longest.on(emptyCopy(), 'b').set('k', 'The longer one')),
        made(longest.on(emptyCopy(), 'c').set('k', 'Short')),
      );
      const merged = [{ key: 'k', value: 'The longer one' }];

      expect([longest.read(left), longest.read(right)]).toStrictEqual([merged, merged]);
    });
  });

  describe('a key set by one phone and taken out at once by another', () => {
    /** Both copies, after phone b took `k` out and phone c set it again, with a title only. */
    function raced(): readonly [SharedCopy, SharedCopy] {
      const base = made(books.on(emptyCopy(), 'a').set('k', { title: 'Emma', note: 'Lent out' }));
      return synced(
        made(books.on(base, 'b').remove('k')),
        made(books.on(base, 'c').set('k', { title: 'Dune' })),
      );
    }

    it('is out by default, on both copies', () => {
      const [left, right] = raced();

      expect([books.read(left), books.read(right)]).toStrictEqual([[], []]);
    });

    it('is in where adding wins, holding only what the set wrote', () => {
      const [left, right] = raced();
      const kept = [{ key: 'k', value: { title: 'Dune', note: undefined } }];

      expect([keeping.read(left), keeping.read(right)]).toStrictEqual([kept, kept]);
    });

    it('refuses writes inside by default, and is set again by a phone that heard both', () => {
      const [left] = raced();

      expect(books.on(left, 'a').at('k').note.set('x')).toBeNull();
      expect(books.on(left, 'a').remove('k')).toBeNull();
      expect(books.read(made(books.on(left, 'a').set('k', { note: 'Settled' })))).toStrictEqual([
        { key: 'k', value: { title: 'Untitled', note: 'Settled' } },
      ]);
    });
  });

  describe('an entry taken out while another phone wrote inside it', () => {
    /** Both copies, after phone b took `k` out and phone c retitled it. */
    function raced() {
      const base = made(books.on(emptyCopy(), 'a').set('k', { title: 'Emma', note: 'Lent out' }));
      const [left, right] = synced(
        made(books.on(base, 'b').remove('k')),
        made(books.on(base, 'c').at('k').title.set('Emma, a novel')),
      );
      return { base, left, right };
    }

    it('stays out by default, on both copies', () => {
      const { left, right } = raced();

      expect([books.read(left), books.read(right)]).toStrictEqual([[], []]);
    });

    it('shows again where adding wins, holding only the racing write', () => {
      const { left, right } = raced();
      const kept = [{ key: 'k', value: { title: 'Emma, a novel', note: undefined } }];

      expect([keeping.read(left), keeping.read(right)]).toStrictEqual([kept, kept]);
    });

    it('stays out where adding wins when nothing was written inside it at once', () => {
      const gone = made(keeping.on(raced().base, 'b').remove('k'));

      expect(keeping.read(gone)).toStrictEqual([]);
      expect(keeping.on(gone, 'b').at('k').note.set('Back')).toBeNull();
    });
  });

  describe('an entry written in while what holds its map was taken out', () => {
    const lentOut = [{ key: 'k', value: { title: 'Emma', note: 'Lent out' } }];

    /**
     * A list of rooms that each hold `inner`, by `outer`'s rule, and both copies of it after phone
     * b took the one room out and phone c, not hearing so, made `edit` in the room's map.
     */
    function racedInList(
      inner: typeof books,
      outer: typeof shared.addWins,
      edit: (map: ReturnType<(typeof books)['on']>) => SharedCopy | null,
    ) {
      const rooms = shared
        .list(shared.record({ name: shared.string().fallback('?'), books: inner }))
        .resolve(outer);
      const base = made(
        rooms.on(emptyCopy(), 'a').insert('hall', { name: 'Hall', books: lentOut }),
      );
      const [left, right] = synced(
        made(rooms.on(base, 'b').remove('hall')),
        made(edit(rooms.on(base, 'c').at('hall').books)),
      );
      return { rooms, left, right };
    }

    it('stays out by default, in a room that shows again with nothing in it', () => {
      const { rooms, left, right } = racedInList(books, shared.addWins, (map) =>
        map.at('k').title.set('Emma, a novel'),
      );
      const emptied = [{ id: 'hall', value: { name: '?', books: [] } }];
      const inside = rooms.on(left, 'd').at('hall').books;

      expect([rooms.read(left), rooms.read(right)]).toStrictEqual([emptied, emptied]);
      expect([inside.at('k').note.set('x'), inside.remove('k')]).toStrictEqual([null, null]);
      // The write that brought the room back is still stored, and a new entry replaces it.
      expect(JSON.stringify(left.state)).toContain('"Emma, a novel"');
      expect(rooms.read(made(inside.set('k', { note: 'Settled' })))).toStrictEqual([
        {
          id: 'hall',
          value: {
            name: '?',
            books: [{ key: 'k', value: { title: 'Untitled', note: 'Settled' } }],
          },
        },
      ]);
    });

    it('shows again where adding wins, holding only the racing write', () => {
      const { rooms, left, right } = racedInList(keeping, shared.addWins, (map) =>
        map.at('k').title.set('Emma, a novel'),
      );
      const kept = [
        {
          id: 'hall',
          value: {
            name: '?',
            books: [{ key: 'k', value: { title: 'Emma, a novel', note: undefined } }],
          },
        },
      ];

      expect([rooms.read(left), rooms.read(right)]).toStrictEqual([kept, kept]);
      expect(rooms.on(left, 'd').at('hall').books.at('k').note.set('Back')).not.toBeNull();
    });

    it('is out with its room, whichever way it resolves, where taking out wins above it', () => {
      const { rooms, left, right } = racedInList(keeping, shared.removeWins, (map) =>
        map.at('k').title.set('Emma, a novel'),
      );

      expect([rooms.read(left), rooms.read(right)]).toStrictEqual([[], []]);
      expect(rooms.on(left, 'd').at('hall').books.set('n', {})).toBeNull();
    });

    it.each([
      ['by default', books],
      ['where adding wins', keeping],
    ])(
      'is in %s when it was set without hearing so, and the entries the removal heard are gone',
      (_, inner) => {
        const { rooms, left, right } = racedInList(inner, shared.addWins, (map) =>
          map.set('n', { title: 'New' }),
        );
        const kept = [
          {
            id: 'hall',
            value: { name: '?', books: [{ key: 'n', value: { title: 'New', note: undefined } }] },
          },
        ];

        expect([rooms.read(left), rooms.read(right)]).toStrictEqual([kept, kept]);
      },
    );

    it.each([
      ['stays out by default', books, []],
      [
        'shows again where adding wins',
        keeping,
        [{ key: 'k', value: { title: 'Emma, a novel', note: undefined } }],
      ],
    ])('%s under a key of a map where adding wins that was taken out', (_, inner, shown) => {
      const shelves = shared
        .map(shared.string(), shared.record({ books: inner }))
        .resolve(shared.addWins);
      const base = made(shelves.on(emptyCopy(), 'a').set('top', { books: lentOut }));
      const [left, right] = synced(
        made(shelves.on(base, 'b').remove('top')),
        made(shelves.on(base, 'c').at('top').books.at('k').title.set('Emma, a novel')),
      );
      const kept = [{ key: 'top', value: { books: shown } }];

      expect([shelves.read(left), shelves.read(right)]).toStrictEqual([kept, kept]);
    });
  });

  it('starts an entry again when a phone that heard it was taken out sets its key', () => {
    const first = made(books.on(emptyCopy(), 'a').set('k', { title: 'Emma', note: 'Lent out' }));
    const gone = made(books.on(first, 'b').remove('k'));
    const back = made(books.on(gone, 'c').set('k', { note: 'Bought again' }));

    expect(books.read(gone)).toStrictEqual([]);
    expect(books.read(back)).toStrictEqual([
      { key: 'k', value: { title: 'Untitled', note: 'Bought again' } },
    ]);
  });

  describe('inside another part', () => {
    const shelves = shared.map(shared.string(), shared.map(bookId, shared.string()));

    it('holds a map under each key of a map, each filled from the entries given', () => {
      const copy = made(
        shelves.on(emptyCopy(), 'a').set('top', [
          { key: emma, value: 'Emma' },
          { key: dune, value: 'Dune' },
        ]),
      );
      const added = made(
        shelves
          .on(copy, 'a')
          .at('top')
          .set('kim' as BookId, 'Kim'),
      );
      const changed = made(shelves.on(added, 'a').at('top').at(emma).set('Emma!'));

      expectTypeOf(shelves.read(copy)).toEqualTypeOf<
        readonly Keyed<string, readonly Keyed<BookId, string | undefined>[]>[]
      >();
      expect(shelves.read(copy)).toStrictEqual([
        {
          key: 'top',
          value: [
            { key: 'dune', value: 'Dune' },
            { key: 'emma', value: 'Emma' },
          ],
        },
      ]);
      expect(versionOf(copy)).toStrictEqual({ a: 1 });
      expect(shelves.read(made(shelves.on(changed, 'a').at('top').remove(dune)))).toStrictEqual([
        {
          key: 'top',
          value: [
            { key: 'emma', value: 'Emma!' },
            { key: 'kim', value: 'Kim' },
          ],
        },
      ]);
    });

    it('holds no entries when given none', () => {
      const copy = made(shelves.on(emptyCopy(), 'a').set('top', []));

      expect(shelves.read(copy)).toStrictEqual([{ key: 'top', value: [] }]);
    });

    it('refuses a new entry when a key inside it fails the checks keys are given', () => {
      expect(
        shelves.on(emptyCopy(), 'a').set('top', [
          { key: emma, value: 'Emma' },
          { key: 'Not A Key' as BookId, value: 'x' },
        ]),
      ).toBeNull();
    });

    it('is filled from the entries given when it sits in a new item of a list', () => {
      const rooms = shared.list(shared.record({ name: shared.string(), books }));
      const copy = made(
        rooms.on(emptyCopy(), 'a').insert('hall', {
          name: 'Hall',
          books: [
            { key: 'b', value: { title: 'Dune' } },
            { key: 'a', value: { title: 'Emma', note: 'Lent out' } },
          ],
        }),
      );

      expect(rooms.read(copy)).toStrictEqual([
        {
          id: 'hall',
          value: {
            name: 'Hall',
            books: [
              { key: 'a', value: { title: 'Emma', note: 'Lent out' } },
              { key: 'b', value: { title: 'Dune', note: undefined } },
            ],
          },
        },
      ]);
      expect(versionOf(copy)).toStrictEqual({ a: 1 });
      expect(
        rooms.on(emptyCopy(), 'a').insert('hall', {
          books: [{ key: 'a', value: { title: 7 as unknown as string } }],
        }),
      ).toBeNull();
    });
  });

  it('keeps a list’s items in the places they had when its key is set again, and puts new ones after', () => {
    const shelves = shared.map(shared.string(), shared.list(shared.string()));
    const first = made(
      shelves.on(emptyCopy(), 'a').set('top', [
        { id: 'emma', value: 'Emma' },
        { id: 'dune', value: 'Dune' },
      ]),
    );
    const again = made(
      shelves.on(first, 'b').set('top', [
        { id: 'lee', value: 'Lee' },
        { id: 'dune', value: 'Dune!' },
        { id: 'kim', value: 'Kim' },
        { id: 'emma', value: 'Emma!' },
      ]),
    );
    const [heard] = synced(emptyCopy(), again);
    const kept = [
      {
        key: 'top',
        value: [
          { id: 'emma', value: 'Emma!' },
          { id: 'dune', value: 'Dune!' },
          { id: 'lee', value: 'Lee' },
          { id: 'kim', value: 'Kim' },
        ],
      },
    ];

    // The new ones go after every one the list has held, in the order they're given in.
    expect([shelves.read(again), shelves.read(heard)]).toStrictEqual([kept, kept]);
  });

  it('takes the last of two entries it’s filled with under one key, whole', () => {
    const rooms = shared.list(books);
    const copy = made(
      rooms.on(emptyCopy(), 'a').insert('hall', [
        { key: 'k', value: { title: 'Emma', note: 'Lent out' } },
        { key: 'k', value: { title: 'Dune' } },
      ]),
    );

    expect(rooms.read(copy)).toStrictEqual([
      { id: 'hall', value: [{ key: 'k', value: { title: 'Dune', note: undefined } }] },
    ]);
  });

  describe('what a reader keeps', () => {
    /** A reader of books, the copy it starts from, and what it shows of it. */
    function reading() {
      const base = made(
        books
          .on(made(books.on(emptyCopy(), 'a').set('b', { title: 'Bleak House' })), 'a')
          .set('c', { title: 'Cranford' }),
      );
      const see = books.reader();
      return { base, see, before: see(base) };
    }

    it('is each entry when a key that sorts before it is set', () => {
      const { base, see, before } = reading();
      const after = see(made(books.on(base, 'z').set('a', { title: 'Adam Bede' })));

      expect(after.map(({ key }) => key)).toStrictEqual(['a', 'b', 'c']);
      expect(after[1]).toBe(before[0]);
      expect(after[2]).toBe(before[1]);
    });

    it('is each entry but the one written in, and each after one that’s taken out', () => {
      const { base, see, before } = reading();
      const changed = see(made(books.on(base, 'z').at('c').note.set('Lent out')));
      const gone = see(made(books.on(base, 'z').remove('b')));

      expect(changed[0]).toBe(before[0]);
      expect(changed[1]).toStrictEqual({
        key: 'c',
        value: { title: 'Cranford', note: 'Lent out' },
      });
      expect(gone).toHaveLength(1);
      expect(gone[0]).toBe(before[1]);
    });

    it('is each entry when a whole state arrives that holds a new key before them', () => {
      const { base, see, before } = reading();
      const elsewhere = made(books.on(base, 'z').set('a', { title: 'Adam Bede' }));
      const merged = mergedWhole(base, elsewhere);
      const after = see(merged);

      // The merge made every stored entry anew, so each is read again, and matched by its key.
      expect(merged.state.root.entries?.['id:"b"']).not.toBe(base.state.root.entries?.['id:"b"']);
      expect(after.map(({ key }) => key)).toStrictEqual(['a', 'b', 'c']);
      expect(after[1]).toBe(before[0]);
      expect(after[2]).toBe(before[1]);
    });

    it('is the whole list when a whole state arrives that shows nothing new', () => {
      const { base, see, before } = reading();

      expect(see(mergedWhole(base, base))).toBe(before);
    });

    it('is frozen, at any depth, with or without entries', () => {
      const { base, see, before } = reading();
      const after = see(made(books.on(base, 'z').set('a', { title: 'Adam Bede' })));

      expect(unfrozenIn(before)).toStrictEqual([]);
      expect(unfrozenIn(after)).toStrictEqual([]);
      expect(unfrozenIn(books.read(emptyCopy()))).toStrictEqual([]);
      expect(Object.isFrozen(books.read(emptyCopy()))).toBe(true);
      expect(() => {
        Object.assign(after[0] ?? {}, { key: 'x' });
      }).toThrow(TypeError);
    });
  });

  it('shows what a pick makes of its entries, and keeps its actions', () => {
    const byKey = books.select((entries): Readonly<Record<string, string>> =>
      Object.fromEntries(entries.map(({ key, value }) => [key, value.title])),
    );
    const copy = made(
      byKey
        .on(made(byKey.on(emptyCopy(), 'a').set('b', { title: 'Bleak House' })), 'a')
        .set('a', {}),
    );

    expectTypeOf(byKey.read(copy)).toEqualTypeOf<Readonly<Record<string, string>>>();
    expect(byKey.read(copy)).toStrictEqual({ a: 'Untitled', b: 'Bleak House' });
    expect(Object.keys(byKey.on(copy, 'a'))).toStrictEqual(['at', 'set', 'remove']);
    expect(byKey.read(made(byKey.on(copy, 'a').at('a').title.set('Adam Bede')))).toStrictEqual({
      a: 'Adam Bede',
      b: 'Bleak House',
    });
  });

  it('gives a map that resolves otherwise, and leaves the one it was said of as it was', () => {
    const copy = made(keeping.on(emptyCopy(), 'a').set('k', { title: 'Emma' }));

    expectTypeOf(keeping.read(copy)).toEqualTypeOf(books.read(copy));
    expect(keeping.read(copy)).toStrictEqual(books.read(copy));
    expect(Object.keys(keeping.on(copy, 'a'))).toStrictEqual(['at', 'set', 'remove']);
  });
});
