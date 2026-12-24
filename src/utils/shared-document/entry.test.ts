import { describe, expect, expectTypeOf, it } from 'vitest';

import { type Member, compareMembers, idIn, isEntryIn, keyFor, memberAt, memberKey } from './entry';
import { shared } from './sharedDocument';
import { type Entry, entryKey } from './state';

// What the collections share, each rule on its own: whether an entry is in, which ids and members
// are a collection's own, and the order members show in. list.test.ts and set.test.ts have what a
// list and a set make of them.

/** The sign of a comparison: -1, 0 or 1. */
function sign(order: number): number {
  return Math.sign(order);
}

describe('the order members show in', () => {
  it.each([
    ['false before true', false, true],
    ['true before any number', true, -1e9],
    ['false before any text', false, ''],
    ['a number before any text', 1e21, ''],
    ['a number before the text it writes as', 1, '1'],
    ['a smaller number first', 2, 10],
    ['a number below zero before zero', -1, 0],
    ['a fraction between whole numbers', 0.5, 1],
    ['text with nothing in it first', '', ' '],
    ['a capital before a small letter', 'B', 'a'],
    ['a letter before one with a mark on it', 'z', 'ä'],
    ['text by its first character, not its length', '10', '9'],
    ['text before a longer one that starts with it', 'New', 'New York'],
    ['text by code units, not by the characters they make', '😀', '\uFFFD'],
    ['true before the text true', true, 'true'],
  ] as const)('puts %s', (_, first, second) => {
    expect(sign(compareMembers(first, second))).toBe(-1);
    expect(sign(compareMembers(second, first))).toBe(1);
  });

  it.each([true, false, 0, -1.5, 1e21, '', 'a', 'New York'])(
    'takes %j for the same as itself',
    (member) => {
      expect(compareMembers(member, member)).toBe(0);
    },
  );

  it('takes 0 and minus 0 for the same', () => {
    expect(compareMembers(0, -0)).toBe(0);
    expect(compareMembers(-0, 0)).toBe(0);
  });

  it('sorts members of every kind into one order, whatever order they start in', () => {
    const members: readonly Member[] = ['b', 10, true, '2', -1, 'B', false, '', 2, 'true', '10'];
    const ordered = [false, true, -1, 2, 10, '', '10', '2', 'B', 'b', 'true'];
    const starts = [
      members,
      members.toReversed(),
      [...members.slice(8), ...members.slice(0, 8)],
      [...members.slice(5), ...members.slice(0, 5)],
    ];

    expect(starts.map((start) => start.toSorted(compareMembers))).toStrictEqual([
      ordered,
      ordered,
      ordered,
      ordered,
    ]);
  });

  it('puts any three members one way round, so no sort can be given a ring', () => {
    const members: readonly Member[] = [false, true, -1, 0, 2, 10, '', '1', '10', 'B', 'a', 'true'];
    // Listed in order: each compares before every one after it, and after every one before.
    const signs = members.map((a, at) =>
      members.map((b, other) => sign(compareMembers(a, b)) === sign(at - other)),
    );

    expect(signs.flat()).not.toContain(false);
  });
});

describe('whether an entry is in', () => {
  const { addWins, removeWins } = shared;
  /** An entry's write of in or out by `phone`. */
  function said(value: unknown, phone: string) {
    return { value, at: [phone, 1, 0] as const };
  }
  /** A node that holds one written value. */
  const written = { cell: [said('Emma', 'c')] };

  it('is no for an entry that isn’t there, or that holds nothing and nothing put in', () => {
    const never: readonly (Entry | undefined)[] = [
      undefined,
      {},
      { placed: { after: null, at: ['a', 1, 0] } },
      { node: {} },
      { node: { parts: { title: {} } } },
    ];

    expect(never.map((entry) => isEntryIn(entry, addWins))).toStrictEqual(never.map(() => false));
    expect(never.map((entry) => isEntryIn(entry, removeWins))).toStrictEqual(
      never.map(() => false),
    );
  });

  it('gives the resolver in and out for one with writes inside and no word of its own', () => {
    // A removal of an entry above replaced this one's own word that it's in, and left what
    // another phone wrote inside without hearing of it.
    const left: readonly Entry[] = [
      { node: written },
      { placed: { after: null, at: ['a', 1, 0] }, node: written },
      { node: { parts: { title: written } } },
      { node: { entries: { 'id:x': { here: [said(true, 'c')] } } } },
      { node: { entries: { 'id:x': { node: written } } } },
    ];
    const asked: (readonly boolean[])[] = [];
    function recording(written: readonly [boolean, ...(readonly boolean[])]): boolean {
      asked.push(written);
      return true;
    }

    expect(left.map((entry) => isEntryIn(entry, addWins))).toStrictEqual(left.map(() => true));
    expect(left.map((entry) => isEntryIn(entry, removeWins))).toStrictEqual(left.map(() => false));
    expect(isEntryIn(left[0], recording)).toBe(true);
    expect(asked.map((votes) => votes.toSorted((a, b) => Number(a) - Number(b)))).toStrictEqual([
      [false, true],
    ]);
  });

  it('is as its one write says, whatever the resolver', () => {
    const put: Entry = { here: [said(true, 'a')] };
    const taken: Entry = { here: [said(false, 'a')] };

    expect([isEntryIn(put, addWins), isEntryIn(put, removeWins)]).toStrictEqual([true, true]);
    expect([isEntryIn(taken, addWins), isEntryIn(taken, removeWins)]).toStrictEqual([false, false]);
  });

  it('is as the resolver picks when phones put it in and took it out at once', () => {
    const raced: Entry = { here: [said(true, 'a'), said(false, 'b')] };

    expect([isEntryIn(raced, addWins), isEntryIn(raced, removeWins)]).toStrictEqual([true, false]);
  });

  it('hands the resolver the writes by phone, the same on every copy however it stores them', () => {
    const seen: (readonly boolean[])[] = [];
    function resolve(all: readonly [boolean, ...(readonly boolean[])]): boolean {
      seen.push(all);
      return all[0];
    }
    isEntryIn({ here: [said(true, 'z'), said(false, 'b'), said(true, 'm')] }, resolve);
    isEntryIn({ here: [said(true, 'm'), said(true, 'z'), said(false, 'b')] }, resolve);

    expect(seen).toStrictEqual([
      [false, true, true],
      [false, true, true],
    ]);
  });

  it('leaves out a write of in or out that isn’t true or false', () => {
    const junk: Entry = { here: [said('yes', 'a'), said(1, 'b'), said(null, 'c')] };
    const beside: Entry = { here: [said('no', 'a'), said(true, 'b')] };

    expect([isEntryIn(junk, addWins), isEntryIn(junk, removeWins)]).toStrictEqual([false, false]);
    expect([isEntryIn(beside, addWins), isEntryIn(beside, removeWins)]).toStrictEqual([true, true]);
  });

  describe('when it was taken out and still holds something', () => {
    it.each([
      ['a value', written],
      ['a value in a part of a part', { parts: { cover: { parts: { colour: written } } } }],
      ['an entry that’s in', { entries: { [entryKey('x')]: { here: [said(true, 'c')] } } }],
      [
        'a value in an entry that’s out',
        { entries: { [entryKey('x')]: { here: [said(false, 'c')], node: written } } },
      ],
      [
        'an entry that’s in, in a part',
        { parts: { tags: { entries: { [entryKey('"x"')]: { here: [said(true, 'c')] } } } } },
      ],
    ])('is in where adding wins, and out where removing wins, for %s', (_, node) => {
      const left: Entry = { here: [said(false, 'b')], node };

      expect([isEntryIn(left, addWins), isEntryIn(left, removeWins)]).toStrictEqual([true, false]);
    });

    it.each([
      ['nothing', undefined],
      ['a part with nothing in it', { parts: { title: {} } }],
      ['only an entry that’s out', { entries: { [entryKey('x')]: { here: [said(false, 'c')] } } }],
      ['only an entry nothing put in', { entries: { [entryKey('x')]: {} } }],
    ])('is out, whatever the resolver, when what it holds is %s', (_, node) => {
      const empty: Entry = { here: [said(false, 'b')], node };

      expect([isEntryIn(empty, addWins), isEntryIn(empty, removeWins)]).toStrictEqual([
        false,
        false,
      ]);
    });

    it('counts what it holds as one more write that says in, handed to the resolver first', () => {
      const seen: (readonly boolean[])[] = [];
      function resolve(all: readonly [boolean, ...(readonly boolean[])]): boolean {
        seen.push(all);
        return all[0];
      }
      isEntryIn({ here: [said(false, 'b')], node: written }, resolve);
      isEntryIn({ here: [said(false, 'b'), said(true, 'c')], node: written }, resolve);

      expect(seen).toStrictEqual([
        [true, false],
        [true, false, true],
      ]);
    });

    it('counts nothing more for an entry no write took out', () => {
      const seen: (readonly boolean[])[] = [];
      function resolve(all: readonly [boolean, ...(readonly boolean[])]): boolean {
        seen.push(all);
        return all[0];
      }
      isEntryIn({ here: [said(true, 'b')], node: written }, resolve);

      expect(seen).toStrictEqual([[true]]);
    });
  });
});

describe('an id as a collection’s ids read it', () => {
  type BookId = string & { readonly book: true };
  const bookId = shared
    .string()
    .regex(/^[a-z]+$/)
    .brand<BookId>();

  it('is the id itself when it passes the checks ids are given, typed as they type it', () => {
    expectTypeOf(idIn(bookId, 'emma')).toEqualTypeOf<BookId | undefined>();
    expect(idIn(bookId, 'emma')).toBe('emma');
    expect(idIn(shared.string(), 'Any Text')).toBe('Any Text');
    expect(idIn(shared.string(), '')).toBe('');
  });

  it('is nothing when it fails the checks ids are given', () => {
    expect(idIn(bookId, 'Emma')).toBeUndefined();
    expect(idIn(bookId, '')).toBeUndefined();
    expect(idIn(shared.string().min(2), 'a')).toBeUndefined();
  });

  it('is nothing when a brand’s parse reads it as other text, under which no item is stored', () => {
    const lower = shared.string().brand((id) => id.toLowerCase());
    const trimmed = shared.string().brand((id) => (id.trim() === '' ? null : id.trim()));

    expect([idIn(lower, 'EMMA'), idIn(lower, 'emma')]).toStrictEqual([undefined, 'emma']);
    expect([idIn(trimmed, ' emma'), idIn(trimmed, '   '), idIn(trimmed, 'emma')]).toStrictEqual([
      undefined,
      undefined,
      'emma',
    ]);
  });
});

describe('the key a member is stored under', () => {
  it.each([
    ['text', 'fiction', '"fiction"'],
    ['text with nothing in it', '', '""'],
    ['text with a quote in it', 'a"b', String.raw`"a\"b"`],
    ['a number', 7, '7'],
    ['a number below zero, with a fraction', -1.5, '-1.5'],
    ['the text a number writes as', '7', '"7"'],
    ['true', true, 'true'],
    ['the text true', 'true', '"true"'],
    ['minus 0, as 0', -0, '0'],
  ])('is the JSON of %s', (_, member, key) => {
    expect(memberKey(member)).toBe(key);
  });

  it.each(['fiction', '', 'a"b', '7', 7, -1.5, 0, true, false] as const)(
    'gives %j back as the member it was made from',
    (member) => {
      const any = shared.literal('fiction', '', 'a"b', '7', 7, -1.5, 0, true, false);

      expect(memberAt(entryKey(memberKey(member)), any)).toBe(member);
    },
  );
});

describe('the key a member may be stored under', () => {
  it('is the JSON of what its part makes of it', () => {
    const tidy = shared.string().brand((text) => text.trim());

    expect(keyFor(shared.number(), 7)).toBe('7');
    expect(keyFor(shared.string(), 'a')).toBe('"a"');
    expect(keyFor(shared.boolean(), true)).toBe('true');
    // A brand that settles gives one key for two spellings.
    expect([keyFor(tidy, ' a '), keyFor(tidy, 'a')]).toStrictEqual(['"a"', '"a"']);
  });

  it('is none for a member that fails its part’s checks', () => {
    expect(keyFor(shared.number().int(), 1.5)).toBeUndefined();
  });

  it.each([Infinity, -Infinity])('is none for %s, which JSON writes as null', (endless) => {
    // A literal takes it, where `shared.number()` wouldn't. Stored, it would never read back.
    expect(keyFor(shared.literal(Infinity, -Infinity, 5), endless)).toBeUndefined();
    expect(keyFor(shared.literal(Infinity, -Infinity, 5), 5)).toBe('5');
  });

  it('is none where a brand gives something new each time it’s asked', () => {
    const growing = shared.string().brand((text) => `${text}!`);

    // Stored under "k!!", it would read back as "k!!!", which isn't the key it's under.
    expect(keyFor(growing, 'k!')).toBeUndefined();
  });
});

describe('the member stored under a key', () => {
  const text = shared.string().min(1);

  it('is what the key writes, when that passes the checks members are given', () => {
    expectTypeOf(memberAt(entryKey('"fiction"'), text)).toEqualTypeOf<string | undefined>();
    expect(memberAt(entryKey('"fiction"'), text)).toBe('fiction');
    expect(memberAt(entryKey('7'), shared.number())).toBe(7);
    expect(memberAt(entryKey('false'), shared.boolean())).toBe(false);
  });

  it.each([
    ['a number where members are text', '7'],
    ['true where members are text', 'true'],
    ['null', 'null'],
    ['a list', '["fiction"]'],
    ['an object', '{"a":1}'],
    ['text that fails the checks members are given', '""'],
    ['text that isn’t JSON', 'fiction'],
    ['nothing at all', ''],
    ['JSON with a space before it', ' "fiction"'],
    ['JSON with a space after it', '"fiction" '],
    ['text written with an escape it doesn’t need', String.raw`"\u0066iction"`],
  ])('is nothing for %s', (_, stored) => {
    expect(memberAt(entryKey(stored), text)).toBeUndefined();
  });

  it.each([
    ['with a fraction of nothing', '7.0'],
    ['with an exponent', '7e0'],
    ['with a sign it doesn’t need', '-0'],
  ])('is nothing for a number written another way than a member is: %s', (_, stored) => {
    expect(memberAt(entryKey(stored), shared.number())).toBeUndefined();
  });

  it('is nothing for a key a brand’s parse reads as another member', () => {
    const tidy = shared.string().brand((member) => member.trim().toLowerCase());

    expect(memberAt(entryKey('" Fiction "'), tidy)).toBeUndefined();
    expect(memberAt(entryKey('"FICTION"'), tidy)).toBeUndefined();
    expect(memberAt(entryKey('"fiction"'), tidy)).toBe('fiction');
  });
});
