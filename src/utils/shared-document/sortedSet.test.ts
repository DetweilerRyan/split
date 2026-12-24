import { assert, describe, expect, expectTypeOf, it } from 'vitest';

import { record } from './copy';
import {
  type Listed,
  type SharedCopy,
  compact,
  emptyCopy,
  messageFor,
  receive,
  shared,
  versionOf,
} from './sharedDocument';
import type { Write } from './write';

// A sorted set: items each under an id, in an order worked out from what each shows, read here as
// a whole document or inside another part.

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

describe('a sorted set', () => {
  const player = shared.record({
    name: shared.string().fallback('?'),
    score: shared.number().fallback(0),
  });
  const board = shared.sortedSet(player, ({ score }) => score);
  const keeping = board.resolve(shared.addWins);

  /** A copy in which `phone` put in each of `scores`, an id and its score, in order. */
  function scoring(
    scores: readonly (readonly [string, number])[],
    phone = 'm',
    copy = emptyCopy(),
  ): SharedCopy {
    return scores.reduce(
      (before, [id, score]) =>
        made(board.on(before, phone).add(id, { name: id.toUpperCase(), score })),
      copy,
    );
  }

  /** The ids `copy` shows, in order. */
  function idsIn(copy: SharedCopy): readonly string[] {
    return board.read(copy).map(({ id }) => id);
  }

  it('shows no items in a copy nobody has written to', () => {
    expectTypeOf(board.read(emptyCopy())).toEqualTypeOf<
      readonly Listed<string, { readonly name: string; readonly score: number }>[]
    >();
    expect(board.read(emptyCopy())).toStrictEqual([]);
  });

  it('types ids, items and actions by the parts it was made of', () => {
    const shelf = shared.sortedSet(player, ({ name }) => name, bookId);
    const act = shelf.on(emptyCopy(), 'a');

    expectTypeOf(shelf.read(emptyCopy())).toEqualTypeOf<
      readonly Listed<BookId, { readonly name: string; readonly score: number }>[]
    >();
    expectTypeOf(act.at).parameter(0).toEqualTypeOf<BookId>();
    expectTypeOf(act.at(emma).score.set).toEqualTypeOf<(value: number) => SharedCopy | null>();
    expectTypeOf(act.add).toEqualTypeOf<
      (
        id: BookId,
        initial: { readonly name?: string; readonly score?: number },
      ) => SharedCopy | null
    >();
    expectTypeOf(act.remove).toEqualTypeOf<(id: BookId) => SharedCopy | null>();
    expect(Object.keys(act)).toStrictEqual(['at', 'add', 'remove']);
  });

  it('refuses, at the type check, to sort by what isn’t a number or text', () => {
    // @ts-expect-error -- true and false have no place among numbers and text.
    const byFlag = shared.sortedSet(player, ({ score }) => score > 0);
    // @ts-expect-error -- an object has no order.
    const byItem = shared.sortedSet(player, (shown) => shown);
    // @ts-expect-error -- nor has nothing.
    const byNothing = shared.sortedSet(shared.string(), (shown) => shown);

    expect([byFlag, byItem, byNothing].map((each) => typeof each.read)).toStrictEqual([
      'function',
      'function',
      'function',
    ]);
  });

  describe('the order it shows its items in', () => {
    it('is that of the number each is sorted by, whichever was put in first', () => {
      const scores = [
        ['c', 30],
        ['a', -5],
        ['b', 7.5],
        ['d', 0],
      ] as const;

      expect(board.read(scoring(scores))).toStrictEqual([
        { id: 'a', value: { name: 'A', score: -5 } },
        { id: 'd', value: { name: 'D', score: 0 } },
        { id: 'b', value: { name: 'B', score: 7.5 } },
        { id: 'c', value: { name: 'C', score: 30 } },
      ]);
      expect(idsIn(scoring(scores.toReversed()))).toStrictEqual(['a', 'd', 'b', 'c']);
    });

    it('is that of the text each is sorted by, code unit by code unit', () => {
      const byName = shared.sortedSet(shared.string().fallback(''), (name) => name);
      const names = ['b', 'a', 'B', 'ä', '10', '9', 'New York', 'New', ''];
      const [one, other] = [names, names.toReversed()].map((order) =>
        order.reduce(
          (copy, name, index) => made(byName.on(copy, 'a').add(`id-${String(index)}`, name)),
          emptyCopy(),
        ),
      );

      assert(one !== undefined && other !== undefined);
      expect(byName.read(one).map(({ value }) => value)).toStrictEqual([
        '',
        '10',
        '9',
        'B',
        'New',
        'New York',
        'a',
        'b',
        'ä',
      ]);
      expect(byName.read(other).map(({ value }) => value)).toStrictEqual(
        byName.read(one).map(({ value }) => value),
      );
    });

    it('is that of their ids among items that sort alike', () => {
      const scores = [
        ['b', 1],
        ['B', 1],
        ['a', 1],
        ['10', 1],
        ['9', 1],
        ['z', 0],
      ] as const;

      expect(idsIn(scoring(scores))).toStrictEqual(['z', '10', '9', 'B', 'a', 'b']);
      expect(idsIn(scoring(scores.toReversed()))).toStrictEqual(['z', '10', '9', 'B', 'a', 'b']);
    });

    it('is that of their ids among items sorted by the same text', () => {
      const byName = shared.sortedSet(shared.string().fallback(''), (name) => name);
      const named: readonly (readonly [string, string])[] = [
        ['b', 'same'],
        ['c', 'other'],
        ['a', 'same'],
        ['B', 'same'],
      ];
      /** The ids shown by a copy that put each of `order`, an id and its name, in. */
      function idsOf(order: readonly (readonly [string, string])[]): readonly string[] {
        const copy = order.reduce(
          (before, [id, name]) => made(byName.on(before, 'a').add(id, name)),
          emptyCopy(),
        );
        return byName.read(copy).map(({ id }) => id);
      }

      expect(idsOf(named)).toStrictEqual(['c', 'B', 'a', 'b']);
      expect(idsOf(named.toReversed())).toStrictEqual(['c', 'B', 'a', 'b']);
    });

    it('is the same on both copies when two phones put items in at once', () => {
      const [left, right] = synced(
        scoring(
          [
            ['p', 5],
            ['q', 1],
          ],
          'z',
        ),
        scoring(
          [
            ['r', 3],
            ['s', 5],
          ],
          'b',
        ),
      );

      expect([idsIn(left), idsIn(right)]).toStrictEqual([
        ['q', 'r', 'p', 's'],
        ['q', 'r', 'p', 's'],
      ]);
    });

    it('goes by what an item with nothing set falls back to', () => {
      const copy = made(
        board
          .on(
            scoring([
              ['low', -1],
              ['high', 1],
            ]),
            'm',
          )
          .add('blank', {}),
      );

      expect(board.read(copy)).toStrictEqual([
        { id: 'low', value: { name: 'LOW', score: -1 } },
        { id: 'blank', value: { name: '?', score: 0 } },
        { id: 'high', value: { name: 'HIGH', score: 1 } },
      ]);
    });

    it('goes by what the item shows, as a pick said of it makes it', () => {
      const byLength = shared.sortedSet(
        shared
          .string()
          .fallback('')
          .select((name) => ({ name, length: name.length })),
        ({ length }) => length,
      );
      const copy = ['ccc', 'a', 'bb'].reduce(
        (before, name) => made(byLength.on(before, 'a').add(name, name)),
        emptyCopy(),
      );

      expect(byLength.read(copy)).toStrictEqual([
        { id: 'a', value: { name: 'a', length: 1 } },
        { id: 'bb', value: { name: 'bb', length: 2 } },
        { id: 'ccc', value: { name: 'ccc', length: 3 } },
      ]);
    });
  });

  describe('an item whose sort value changes', () => {
    it('moves to where it now sorts, on the copy that changed it and one that hears of it', () => {
      const base = scoring([
        ['a', 1],
        ['b', 2],
        ['c', 3],
      ]);
      const changed = made(board.on(base, 'z').at('a').score.set(2.5));
      const [heard] = synced(base, changed);

      expect([idsIn(base), idsIn(changed), idsIn(heard)]).toStrictEqual([
        ['a', 'b', 'c'],
        ['b', 'a', 'c'],
        ['b', 'a', 'c'],
      ]);
    });

    it('stays where it is when a part it isn’t sorted by changes', () => {
      const base = scoring([
        ['a', 1],
        ['b', 2],
      ]);

      expect(board.read(made(board.on(base, 'z').at('b').name.set('Bee')))).toStrictEqual([
        { id: 'a', value: { name: 'A', score: 1 } },
        { id: 'b', value: { name: 'Bee', score: 2 } },
      ]);
    });

    it('leaves every other item the same object for a reader', () => {
      const base = scoring([
        ['a', 1],
        ['b', 2],
        ['c', 3],
      ]);
      const see = board.reader();
      const before = see(base);
      const after = see(made(board.on(base, 'z').at('a').score.set(9)));

      expect(after.map(({ id }) => id)).toStrictEqual(['b', 'c', 'a']);
      expect(after[0]).toBe(before[1]);
      expect(after[1]).toBe(before[2]);
      expect(after[2]).toStrictEqual({ id: 'a', value: { name: 'A', score: 9 } });
    });

    it('leaves every item the same object when a whole state arrives that moves one', () => {
      const base = scoring([
        ['a', 1],
        ['b', 2],
        ['c', 3],
      ]);
      const see = board.reader();
      const before = see(base);
      const after = see(mergedWhole(base, made(board.on(base, 'z').at('c').score.set(0))));

      expect(after.map(({ id }) => id)).toStrictEqual(['c', 'a', 'b']);
      expect(after[1]).toBe(before[0]);
      expect(after[2]).toBe(before[1]);
    });
  });

  describe('sorted by what a sum gives', () => {
    // Sorted by what the text names, so every kind of number and text can be asked for.
    const odd = shared.sortedSet(shared.string().fallback(''), (text) => {
      if (text === 'not a number') return Number.NaN;
      if (text === 'no end') return Number.POSITIVE_INFINITY;
      if (text === 'no start') return Number.NEGATIVE_INFINITY;
      return text.startsWith('#') ? Number(text.slice(1)) : text;
    });

    /** A copy in which each of `items`, an id and what it holds, was put in, in order. */
    function holding(items: readonly (readonly [string, string])[], phone = 'm'): SharedCopy {
      return items.reduce(
        (copy, [id, text]) => made(odd.on(copy, phone).add(id, text)),
        emptyCopy(),
      );
    }

    /** The ids two copies show: one that put `items` in in order, and one in the opposite order. */
    function bothWays(items: readonly (readonly [string, string])[]) {
      return [holding(items), holding(items.toReversed(), 'k')].map((copy) =>
        odd.read(copy).map(({ id }) => id),
      );
    }

    it('puts numbers first, by size, then one that isn’t a number, then text', () => {
      const items = [
        ['text-b', 'b'],
        ['ten', '#10'],
        ['text-B', 'B'],
        ['nan', 'not a number'],
        ['two', '#2'],
        ['end', 'no end'],
        ['text-10', '10'],
        ['minus', '#-1'],
        ['empty', ''],
        ['start', 'no start'],
        ['zero', '#0'],
      ] as const;
      const order = [
        'start',
        'minus',
        'zero',
        'two',
        'ten',
        'end',
        'nan',
        'empty',
        'text-10',
        'text-B',
        'text-b',
      ];

      expect(bothWays(items)).toStrictEqual([order, order]);
    });

    it('puts two that aren’t numbers by their ids', () => {
      expect(
        bothWays([
          ['b', 'not a number'],
          ['one', '#1'],
          ['a', 'not a number'],
        ]),
      ).toStrictEqual([
        ['one', 'a', 'b'],
        ['one', 'a', 'b'],
      ]);
    });

    it('puts two with no end by their ids, the same on every copy', () => {
      expect(
        bothWays([
          ['b', 'no end'],
          ['one', '#1'],
          ['a', 'no end'],
        ]),
      ).toStrictEqual([
        ['one', 'a', 'b'],
        ['one', 'a', 'b'],
      ]);
    });

    it('puts two with no start by their ids, the same on every copy', () => {
      expect(
        bothWays([
          ['b', 'no start'],
          ['one', '#1'],
          ['a', 'no start'],
        ]),
      ).toStrictEqual([
        ['a', 'b', 'one'],
        ['a', 'b', 'one'],
      ]);
    });

    it('puts several with no end, and several with no start, by their ids, however the copy came to hold them', () => {
      const items = [
        ['d', 'no end'],
        ['one', '#1'],
        ['b', 'no start'],
        ['c', 'no end'],
        ['a', 'no start'],
        ['e', 'no end'],
      ] as const;
      const order = ['a', 'b', 'one', 'c', 'd', 'e'];
      // Two phones that each put half of them in, and then heard each other.
      const [left, right] = synced(holding(items.slice(0, 3), 'p'), holding(items.slice(3), 'q'));
      const whole = mergedWhole(holding(items.slice(3), 'q'), holding(items.slice(0, 3), 'p'));

      expect(bothWays(items)).toStrictEqual([order, order]);
      expect([left, right, whole].map((copy) => odd.read(copy).map(({ id }) => id))).toStrictEqual([
        order,
        order,
        order,
      ]);
    });

    it('puts one with no end after every number, and one with no start before, among ties', () => {
      expect(
        bothWays([
          ['z', 'no start'],
          ['big', '#1e308'],
          ['a', 'no end'],
          ['small', '#-1e308'],
          ['b', 'no end'],
          ['y', 'no start'],
        ]),
      ).toStrictEqual([
        ['y', 'z', 'small', 'big', 'a', 'b'],
        ['y', 'z', 'small', 'big', 'a', 'b'],
      ]);
    });

    it('puts 0 and minus 0 together, by their ids', () => {
      expect(
        bothWays([
          ['b', '#-0'],
          ['a', '#0'],
          ['c', '#-0'],
        ]),
      ).toStrictEqual([
        ['a', 'b', 'c'],
        ['a', 'b', 'c'],
      ]);
    });
  });

  describe('putting an item in', () => {
    it('refuses an id that’s in already, and leaves what it holds', () => {
      const copy = scoring([['a', 1]]);

      expect(board.on(copy, 'z').add('a', { score: 9 })).toBeNull();
      expect(board.read(copy)).toStrictEqual([{ id: 'a', value: { name: 'A', score: 1 } }]);
    });

    it('refuses an id that fails the checks ids are given, or that no copy holds', () => {
      const shelf = shared.sortedSet(player, ({ score }) => score, bookId);
      const act = shelf.on(emptyCopy(), 'a');

      expect([act.add('Emma' as BookId, {}), act.add('' as BookId, {})]).toStrictEqual([
        null,
        null,
      ]);
      expect(board.on(emptyCopy(), 'a').add('', {})).toBeNull();
      expect(board.on(emptyCopy(), 'a').add('x'.repeat(201), {})).toBeNull();
      expect(shelf.read(made(act.add(emma, { score: 1 })))).toStrictEqual([
        { id: 'emma', value: { name: '?', score: 1 } },
      ]);
    });

    it('refuses an id that its brand’s parse reads as other text', () => {
      const shelf = shared.sortedSet(
        shared.number().fallback(0),
        (score) => score,
        shared.string().brand((id) => id.toLowerCase()),
      );

      expect(shelf.on(emptyCopy(), 'a').add('EMMA', 1)).toBeNull();
      expect(shelf.on(emptyCopy(), 'a').add('emma', 1)).not.toBeNull();
    });

    it('refuses a new item when what it’s given fails the item’s checks', () => {
      expect(board.on(emptyCopy(), 'a').add('a', { score: Number.NaN })).toBeNull();
      expect(board.on(emptyCopy(), 'a').add('a', { name: 7 as unknown as string })).toBeNull();
    });

    it('starts an item again when it’s put back after it was taken out', () => {
      const first = scoring([
        ['a', 5],
        ['b', 3],
      ]);
      const gone = made(board.on(first, 'b').remove('a'));
      const back = made(board.on(gone, 'c').add('a', { name: 'Again' }));

      expect(idsIn(gone)).toStrictEqual(['b']);
      expect(board.read(back)).toStrictEqual([
        { id: 'a', value: { name: 'Again', score: 0 } },
        { id: 'b', value: { name: 'B', score: 3 } },
      ]);
    });

    it('keeps a list’s items in the places they had when its item is put back, and puts new ones after', () => {
      const teams = shared.sortedSet(
        shared.record({ rank: shared.number().fallback(0), players: shared.list(shared.string()) }),
        ({ rank }) => rank,
      );
      const first = made(
        teams.on(emptyCopy(), 'a').add('reds', {
          players: [
            { id: 'kit', value: 'Kit' },
            { id: 'lou', value: 'Lou' },
          ],
        }),
      );
      const back = made(
        teams.on(made(teams.on(first, 'b').remove('reds')), 'b').add('reds', {
          rank: 2,
          players: [
            { id: 'ned', value: 'Ned' },
            { id: 'lou', value: 'Lou!' },
            { id: 'max', value: 'Max' },
            { id: 'kit', value: 'Kit!' },
          ],
        }),
      );
      const [heard] = synced(emptyCopy(), back);
      const kept = [
        {
          id: 'reds',
          value: {
            rank: 2,
            players: [
              { id: 'kit', value: 'Kit!' },
              { id: 'lou', value: 'Lou!' },
              { id: 'ned', value: 'Ned' },
              { id: 'max', value: 'Max' },
            ],
          },
        },
      ];
      // The new ones go after every one the list has held, in the order they're given in.

      expect([teams.read(back), teams.read(heard)]).toStrictEqual([kept, kept]);
    });

    it('takes an id two phones put in at once as one item, each part by the phone whose id sorts last', () => {
      const [left, right] = synced(
        made(board.on(emptyCopy(), 'b').add('x', { name: 'From b', score: 4 })),
        made(board.on(emptyCopy(), 'c').add('x', { name: 'From c' })),
      );
      const merged = [{ id: 'x', value: { name: 'From c', score: 4 } }];

      expect([board.read(left), board.read(right)]).toStrictEqual([merged, merged]);
    });
  });

  describe('the actions of one item, and taking one out', () => {
    it('write inside the item named, and no other', () => {
      const copy = made(
        board
          .on(
            scoring([
              ['a', 1],
              ['b', 2],
            ]),
            'z',
          )
          .at('b')
          .name.set('Bee'),
      );

      expect(board.read(copy)).toStrictEqual([
        { id: 'a', value: { name: 'A', score: 1 } },
        { id: 'b', value: { name: 'Bee', score: 2 } },
      ]);
    });

    it('refuse for an item that was never put in, or was taken out', () => {
      const copy = made(
        board
          .on(
            scoring([
              ['a', 1],
              ['b', 2],
            ]),
            'm',
          )
          .remove('a'),
      );
      const act = board.on(copy, 'm');

      expect(idsIn(copy)).toStrictEqual(['b']);
      expect([
        act.at('never').score.set(1),
        act.at('a').score.set(1),
        act.remove('never'),
        act.remove('a'),
        board.on(emptyCopy(), 'm').remove('a'),
      ]).toStrictEqual([null, null, null, null, null]);
    });

    it('refuse every write beneath an item of a list that was taken out', () => {
      const rooms = shared.list(shared.record({ board }));
      const filled = made(
        rooms.on(emptyCopy(), 'a').insert('hall', { board: [{ id: 'a', value: { score: 1 } }] }),
      );
      const inside = rooms.on(made(rooms.on(filled, 'a').remove('hall')), 'a').at('hall').board;
      const within = rooms.on(filled, 'a').at('hall').board;

      expect([inside.at('a').score.set(2), inside.add('b', {}), inside.remove('a')]).toStrictEqual([
        null,
        null,
        null,
      ]);
      expect([within.at('a').score.set(2), within.add('b', {}), within.remove('a')]).not.toContain(
        null,
      );
    });
  });

  describe('an item taken out by one phone and put back at once by another', () => {
    /** Both copies, after phone b took `a` out and phone c took it out and put it back. */
    function raced(): readonly [SharedCopy, SharedCopy] {
      const base = scoring([
        ['a', 1],
        ['b', 2],
      ]);
      return synced(
        made(board.on(base, 'b').remove('a')),
        made(board.on(made(board.on(base, 'c').remove('a')), 'c').add('a', { name: 'Again' })),
      );
    }

    it('is out by default, on both copies', () => {
      const [left, right] = raced();

      expect([idsIn(left), idsIn(right)]).toStrictEqual([['b'], ['b']]);
    });

    it('is in where adding wins, on both copies, sorted by what it now holds', () => {
      const [left, right] = raced();
      const kept = [
        { id: 'a', value: { name: 'Again', score: 0 } },
        { id: 'b', value: { name: 'B', score: 2 } },
      ];

      expect([keeping.read(left), keeping.read(right)]).toStrictEqual([kept, kept]);
    });

    it('is in by default once a phone that heard both puts it in', () => {
      const back = made(board.on(raced()[0], 'd').add('a', { score: 9 }));

      expect(board.read(back)).toStrictEqual([
        { id: 'b', value: { name: 'B', score: 2 } },
        { id: 'a', value: { name: '?', score: 9 } },
      ]);
    });
  });

  describe('an item taken out while another phone wrote inside it', () => {
    /** Both copies, after phone b took `a` out and phone c gave it a score that sorts it last. */
    function raced(): readonly [SharedCopy, SharedCopy] {
      const base = scoring([
        ['a', 1],
        ['b', 2],
      ]);
      return synced(
        made(board.on(base, 'b').remove('a')),
        made(board.on(base, 'c').at('a').score.set(5)),
      );
    }

    it('stays out by default, on both copies', () => {
      const [left, right] = raced();

      expect([idsIn(left), idsIn(right)]).toStrictEqual([['b'], ['b']]);
      expect(board.on(left, 'b').at('a').name.set('x')).toBeNull();
    });

    it('shows again where adding wins, holding only the racing write, and sorted by it', () => {
      const [left, right] = raced();
      const kept = [
        { id: 'b', value: { name: 'B', score: 2 } },
        { id: 'a', value: { name: '?', score: 5 } },
      ];

      expect([keeping.read(left), keeping.read(right)]).toStrictEqual([kept, kept]);
    });
  });

  describe('an item written in while what holds its set was taken out', () => {
    const scored = [
      { id: 'a', value: { name: 'A', score: 1 } },
      { id: 'b', value: { name: 'B', score: 2 } },
    ];

    /**
     * A list of rooms that each hold `inner`, by `outer`'s rule, and both copies of it after phone
     * b took the one room out and phone c, not hearing so, made `edit` in the room's set.
     */
    function racedInList(
      inner: typeof board,
      outer: typeof shared.addWins,
      edit: (set: ReturnType<(typeof board)['on']>) => SharedCopy | null,
    ) {
      const rooms = shared.list(shared.record({ board: inner })).resolve(outer);
      const base = made(rooms.on(emptyCopy(), 'a').insert('hall', { board: scored }));
      const [left, right] = synced(
        made(rooms.on(base, 'b').remove('hall')),
        made(edit(rooms.on(base, 'c').at('hall').board)),
      );
      return { rooms, left, right };
    }

    it('stays out by default, in a room that shows again with nothing in it', () => {
      const { rooms, left, right } = racedInList(board, shared.addWins, (set) =>
        set.at('a').score.set(5),
      );
      const emptied = [{ id: 'hall', value: { board: [] } }];
      const inside = rooms.on(left, 'd').at('hall').board;

      expect([rooms.read(left), rooms.read(right)]).toStrictEqual([emptied, emptied]);
      expect([inside.at('a').name.set('x'), inside.remove('a')]).toStrictEqual([null, null]);
      // The write that brought the room back is still stored, and a new item replaces it.
      expect(rooms.read(made(inside.add('a', { name: 'Again' })))).toStrictEqual([
        { id: 'hall', value: { board: [{ id: 'a', value: { name: 'Again', score: 0 } }] } },
      ]);
    });

    it('shows again where adding wins, holding only the racing write', () => {
      const { rooms, left, right } = racedInList(keeping, shared.addWins, (set) =>
        set.at('a').score.set(5),
      );
      const kept = [
        { id: 'hall', value: { board: [{ id: 'a', value: { name: '?', score: 5 } }] } },
      ];

      expect([rooms.read(left), rooms.read(right)]).toStrictEqual([kept, kept]);
      expect(rooms.on(left, 'd').at('hall').board.at('a').name.set('Back')).not.toBeNull();
      expect(rooms.on(left, 'd').at('hall').board.add('a', {})).toBeNull();
    });

    it('is out with its room, whichever way it resolves, where taking out wins above it', () => {
      const { rooms, left, right } = racedInList(keeping, shared.removeWins, (set) =>
        set.at('a').score.set(5),
      );

      expect([rooms.read(left), rooms.read(right)]).toStrictEqual([[], []]);
      expect(rooms.on(left, 'd').at('hall').board.add('n', {})).toBeNull();
    });

    it.each([
      ['by default', board],
      ['where adding wins', keeping],
    ])(
      'is in %s when it was put in without hearing so, and the items the removal heard are gone',
      (_, inner) => {
        const { rooms, left, right } = racedInList(inner, shared.addWins, (set) =>
          set.add('n', { score: 7 }),
        );
        const kept = [
          { id: 'hall', value: { board: [{ id: 'n', value: { name: '?', score: 7 } }] } },
        ];

        expect([rooms.read(left), rooms.read(right)]).toStrictEqual([kept, kept]);
      },
    );

    it.each([
      ['stays out by default', board, []],
      ['shows again where adding wins', keeping, [{ id: 'a', value: { name: '?', score: 5 } }]],
    ])('%s in an item of a sorted set where adding wins that was taken out', (_, inner, shown) => {
      const leagues = shared
        .sortedSet(
          shared.record({ rank: shared.number().fallback(0), board: inner }),
          ({ rank }) => rank,
        )
        .resolve(shared.addWins);
      const base = made(leagues.on(emptyCopy(), 'a').add('first', { rank: 1, board: scored }));
      const [left, right] = synced(
        made(leagues.on(base, 'b').remove('first')),
        made(leagues.on(base, 'c').at('first').board.at('a').score.set(5)),
      );
      const kept = [{ id: 'first', value: { rank: 0, board: shown } }];

      expect([leagues.read(left), leagues.read(right)]).toStrictEqual([kept, kept]);
    });
  });

  describe('a function that gives nothing to sort by', () => {
    const scored = shared.sortedSet(
      shared.record({ rank: shared.unknown() }),
      // A value of unknown shape, as a parent would check: read here with no check at all.
      ({ rank }) => (rank as { readonly points: number }).points,
    );
    /**
     * Items m, n and o hold ranks to sort by. The rest hold something else, and their ids sort
     * either side of those, so going by id alone wouldn't put them last.
     */
    function mixed(order: readonly string[]): SharedCopy {
      const ranks: Readonly<Record<string, unknown>> = {
        m: { points: 2 },
        n: { points: 1 },
        o: { points: 3 },
        // Reading `points` of null throws, and of the others gives no number.
        a: null,
        b: { points: { not: 'a number' } },
        z: 'text',
      };
      return order.reduce(
        (copy, id) => made(scored.on(copy, 'p').add(id, { rank: ranks[id] })),
        emptyCopy(),
      );
    }

    it('reads without throwing, and puts those items last, by id, on copies built in any order', () => {
      for (const order of [
        ['a', 'b', 'm', 'n', 'o', 'z'],
        ['z', 'o', 'n', 'm', 'b', 'a'],
        ['b', 'm', 'z', 'o', 'a', 'n'],
        ['n', 'z', 'a', 'o', 'b', 'm'],
      ]) {
        expect(scored.read(mixed(order)).map(({ id }) => id)).toStrictEqual([
          'n',
          'm',
          'o',
          'a',
          'b',
          'z',
        ]);
      }
    });

    it.each([
      [
        ['a', 'm'],
        ['m', 'a'],
      ],
      [
        ['m', 'a'],
        ['m', 'a'],
      ],
      [
        ['z', 'm'],
        ['m', 'z'],
      ],
      [
        ['a', 'z'],
        ['a', 'z'],
      ],
      [
        ['z', 'a'],
        ['a', 'z'],
      ],
    ])('puts %j in the order %j', (order, shown) => {
      expect(scored.read(mixed(order)).map(({ id }) => id)).toStrictEqual(shown);
    });

    it('still lets such an item be written and taken out', () => {
      const copy = mixed(['m', 'z']);
      const mended = made(scored.on(copy, 'p').at('z').rank.set({ points: 0 }));

      expect(scored.read(mended).map(({ id }) => id)).toStrictEqual(['z', 'm']);
      expect(scored.read(made(scored.on(copy, 'p').remove('z'))).map(({ id }) => id)).toStrictEqual(
        ['m'],
      );
    });
  });

  describe('what a hostile phone stored', () => {
    it('isn’t shown, written to, taken out or put in under an id that fails the checks ids are given', () => {
      const shelf = shared.sortedSet(player, ({ score }) => score, bookId);
      const bad = 'Not An Id' as BookId;
      const copy = hostile(made(shelf.on(emptyCopy(), 'a').add(emma, { score: 1 })), [
        { kind: 'add', path: [[bad]] },
        { kind: 'set', path: [[bad], 'score'], value: 0 },
      ]);
      const act = shelf.on(copy, 'a');

      expect(shelf.read(copy)).toStrictEqual([{ id: 'emma', value: { name: '?', score: 1 } }]);
      expect([act.at(bad).score.set(2), act.remove(bad), act.add(bad, {})]).toStrictEqual([
        null,
        null,
        null,
      ]);
      expect(act.at(emma).score.set(2)).not.toBeNull();
    });

    it('isn’t shown or reached under an id a brand’s parse reads as other text', () => {
      const shelf = shared.sortedSet(
        shared.number().fallback(0),
        (score) => score,
        shared.string().brand((id) => id.toLowerCase()),
      );
      const copy = hostile(emptyCopy(), [
        { kind: 'add', path: [['EMMA']] },
        { kind: 'set', path: [['EMMA']], value: 3 },
      ]);
      const act = shelf.on(copy, 'a');

      expect(shelf.read(copy)).toStrictEqual([]);
      expect([act.at('EMMA').set(4), act.remove('EMMA'), act.add('EMMA', 4)]).toStrictEqual([
        null,
        null,
        null,
      ]);
    });

    it('isn’t shown as an item when nothing put it in', () => {
      const copy = hostile(scoring([['a', 1]]), [
        { kind: 'set', path: [['ghost'], 'score'], value: 0 },
        { kind: 'remove', path: [['gone']] },
      ]);

      expect(idsIn(copy)).toStrictEqual(['a']);
      expect(board.on(copy, 'a').at('ghost').score.set(1)).toBeNull();
    });

    it('sorts by the item’s fallback when what’s stored fails the item’s checks', () => {
      const copy = hostile(
        scoring([
          ['a', -1],
          ['b', 5],
          ['c', 1],
        ]),
        [{ kind: 'set', path: [['b'], 'score'], value: 'many' }],
      );

      expect(board.read(copy)).toStrictEqual([
        { id: 'a', value: { name: 'A', score: -1 } },
        { id: 'b', value: { name: 'B', score: 0 } },
        { id: 'c', value: { name: 'C', score: 1 } },
      ]);
    });

    it('is shown where it sorts when it was put in with a place, as a list’s item is', () => {
      const copy = hostile(scoring([['a', 1]]), [
        { kind: 'add', path: [['placed']], after: 'a' },
        { kind: 'set', path: [['placed'], 'score'], value: 0 },
      ]);

      expect(idsIn(copy)).toStrictEqual(['placed', 'a']);
    });
  });

  it.each(['__proto__', 'constructor', 'toString', 'hasOwnProperty'])(
    'holds an item whose id is %s as any other',
    (id) => {
      const copy = scoring([
        ['a', 1],
        [id, 0],
      ]);
      const [heard] = synced(emptyCopy(), made(board.on(copy, 'm').at(id).score.set(2)));

      expect(idsIn(copy)).toStrictEqual([id, 'a']);
      expect(idsIn(heard)).toStrictEqual(['a', id]);
      expect(idsIn(made(board.on(copy, 'm').remove(id)))).toStrictEqual(['a']);
      expect(
        board
          .on(scoring([['a', 1]]), 'm')
          .at(id)
          .score.set(1),
      ).toBeNull();
    },
  );

  describe('filled as a new item of a list', () => {
    const rooms = shared.list(shared.sortedSet(player, ({ score }) => score, bookId));

    it('holds the items given, in the order they sort in, whatever order they’re given in', () => {
      const copy = made(
        rooms.on(emptyCopy(), 'a').insert('hall', [
          { id: emma, value: { name: 'Emma', score: 9 } },
          { id: dune, value: { name: 'Dune', score: 2 } },
        ]),
      );

      expect(rooms.read(copy)).toStrictEqual([
        {
          id: 'hall',
          value: [
            { id: 'dune', value: { name: 'Dune', score: 2 } },
            { id: 'emma', value: { name: 'Emma', score: 9 } },
          ],
        },
      ]);
      expect(versionOf(copy)).toStrictEqual({ a: 1 });
    });

    it('holds none when given none', () => {
      expect(rooms.read(made(rooms.on(emptyCopy(), 'a').insert('hall', [])))).toStrictEqual([
        { id: 'hall', value: [] },
      ]);
    });

    it('refuses the new item when an id inside it fails the checks ids are given, or an item its own', () => {
      const act = rooms.on(emptyCopy(), 'a');

      expect(
        act.insert('hall', [
          { id: emma, value: {} },
          { id: 'Not An Id' as BookId, value: {} },
        ]),
      ).toBeNull();
      expect(act.insert('hall', [{ id: emma, value: { score: Number.NaN } }])).toBeNull();
    });
  });

  it('gives a reader the same object for a copy read twice, frozen at any depth', () => {
    const base = scoring([
      ['a', 1],
      ['b', 2],
    ]);
    const see = board.reader();
    const before = see(base);
    const after = see(made(board.on(base, 'z').at('a').score.set(9)));

    expect(see(base)).toBe(before);
    expect(unfrozenIn(before)).toStrictEqual([]);
    expect(unfrozenIn(after)).toStrictEqual([]);
    expect(unfrozenIn(board.read(emptyCopy()))).toStrictEqual([]);
    expect(Object.isFrozen(after)).toBe(true);
    expect(() => {
      Object.assign(after[0] ?? {}, { id: 'x' });
    }).toThrow(TypeError);
  });

  it('gives a set that resolves otherwise, and leaves the one it was said of as it was', () => {
    const copy = scoring([['a', 1]]);

    expectTypeOf(keeping.read(copy)).toEqualTypeOf(board.read(copy));
    expect(keeping.read(copy)).toStrictEqual(board.read(copy));
    expect(Object.keys(keeping.on(copy, 'a'))).toStrictEqual(['at', 'add', 'remove']);
  });
});
