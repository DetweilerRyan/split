import { describe, expect, it } from 'vitest';

import { freezer, kept, keptList } from './sharing';

// What keeps a reader's results stable: `kept`, which gives the earlier object for whatever holds
// the same, and `freezer`, which makes what's given unchangeable. part.test.ts checks both through
// a reader.

type Card = { readonly id: string | number; readonly face: string };

function cards(...ids: readonly (string | number)[]): readonly Card[] {
  return ids.map((id) => ({ id, face: `card ${String(id)}` }));
}

/** Each plain list and plain object in `value`, at any depth, that isn't frozen: by its path. */
function unfrozenIn(value: unknown, path = '$'): readonly string[] {
  if (typeof value !== 'object' || value === null) return [];
  const proto: unknown = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== Array.prototype) return [];
  const inside = Object.entries(value).flatMap(([key, part]) => unfrozenIn(part, `${path}.${key}`));
  return Object.isFrozen(value) ? inside : [path, ...inside];
}

describe('what’s kept of an earlier value', () => {
  it('is nothing when there was none: the next value itself is given', () => {
    const next = { a: [1] };

    expect(kept(undefined, next)).toBe(next);
    expect(kept<unknown>(undefined, 'text')).toBe('text');
    expect(kept<unknown>(undefined, undefined)).toBeUndefined();
  });

  it('is the earlier value when the next is the same one', () => {
    const one = { a: [1] };

    expect(kept(one, one)).toBe(one);
    expect(kept('text', 'text')).toBe('text');
    expect(kept<unknown>(null, null)).toBeNull();
  });

  it('is the earlier object when the next holds the same, however deep', () => {
    const before = { a: { b: [1, { c: 2 }, null, 'x', true] }, d: 'x', e: undefined };
    const next = { a: { b: [1, { c: 2 }, null, 'x', true] }, d: 'x', e: undefined };

    expect(kept(before, next)).toBe(before);
    expect(kept<unknown>([], [])).toStrictEqual([]);
  });

  it('is the earlier of two empty lists, and of two empty objects', () => {
    const [list, object] = [[], {}];

    expect(kept<unknown>(list, [])).toBe(list);
    expect(kept<unknown>(object, {})).toBe(object);
  });

  it.each([
    ['text', 'a', 'b'],
    ['a number', 1, 2],
    ['true for false', false, true],
    ['null for an object', {}, null],
    ['an object for null', null, {}],
    ['undefined for null', null, undefined],
    ['text for a number', 1, '1'],
    ['a list for an object', {}, []],
    ['an object for a list', [], {}],
  ])('is nothing of a value that differs: %s', (_, before, next) => {
    expect(kept<unknown>(before, next)).toBe(next);
  });

  it('is each part that holds the same, in an object that’s otherwise new and in a list', () => {
    const before = { n: 1, same: { a: 1 }, list: [{ a: 1 }, { n: 1 }] };
    const after = kept(before, { n: 2, same: { a: 1 }, list: [{ a: 1 }, { n: 2 }] });

    expect(after).toStrictEqual({ n: 2, same: { a: 1 }, list: [{ a: 1 }, { n: 2 }] });
    expect(after).not.toBe(before);
    expect(after.same).toBe(before.same);
    expect(after.list).not.toBe(before.list);
    expect(after.list[0]).toBe(before.list[0]);
    expect(after.list[1]).not.toBe(before.list[1]);
  });

  it('is nothing when no part holds the same: the next object and its list are given themselves', () => {
    const next = { n: 2, list: [2] };
    const after = kept({ n: 1, list: [1] }, next);

    expect(after).toBe(next);
    expect(after.list).toBe(next.list);
  });

  it('leaves as one an object the next holds in two places, when all of it is new', () => {
    const [was, one] = [
      { n: 1, list: [1] },
      { n: 2, list: [2] },
    ];
    const after = kept({ x: was, y: was, both: [was, was] }, { x: one, y: one, both: [one, one] });

    expect(after.x).toBe(one);
    expect(after.y).toBe(one);
    expect(after.both[0]).toBe(one);
    expect(after.both[1]).toBe(one);
  });

  it('is nothing of an object that lost a part, though every part it has left holds the same', () => {
    const before: { readonly text: string; readonly colour?: string } = {
      text: 'Open',
      colour: 'red',
    };
    const after = kept(before, { text: 'Open' });

    expect(after).toStrictEqual({ text: 'Open' });
    expect(after).not.toBe(before);
  });

  it('is nothing of an object that gained a part, but the parts inside that hold the same', () => {
    const before: { readonly hours: readonly number[]; readonly colour?: string } = {
      hours: [9, 17],
    };
    const after = kept(before, { hours: [9, 17], colour: 'red' });

    expect(after).toStrictEqual({ hours: [9, 17], colour: 'red' });
    expect(after).not.toBe(before);
    expect(after.hours).toBe(before.hours);
  });

  it('is nothing of a list that grew or shrank, but the items that hold the same', () => {
    const before: readonly object[] = [{ a: 1 }, { b: 2 }];
    const longer = kept(before, [{ a: 1 }, { b: 2 }, { c: 3 }]);
    const shorter = kept(before, [{ a: 1 }]);

    expect(longer).toStrictEqual([{ a: 1 }, { b: 2 }, { c: 3 }]);
    expect(longer[0]).toBe(before[0]);
    expect(longer[1]).toBe(before[1]);
    expect(shorter).toStrictEqual([{ a: 1 }]);
    expect(shorter[0]).toBe(before[0]);
  });

  it('tells a part that’s undefined from one that isn’t there', () => {
    const before: { readonly a: number; readonly b?: undefined } = { a: 1, b: undefined };
    const after = kept(before, { a: 1 });

    expect(Object.keys(after)).toStrictEqual(['a']);
    expect(
      Object.keys(kept<{ readonly a: number; readonly b?: undefined }>({ a: 1 }, before)),
    ).toStrictEqual(['a', 'b']);
  });

  it('gives an object’s keys in the next one’s order', () => {
    const before: Readonly<Record<string, number>> = { a: 1, b: 2 };

    expect(Object.keys(kept(before, { b: 2, a: 1 }))).toStrictEqual(['b', 'a']);
  });

  it('reads a part named like one every object has only when the object has one of its own', () => {
    const before: Readonly<Record<string, unknown>> = { a: 1 };
    const next = { a: 1, constructor: Object, toString: () => 'next' };
    const after = kept(before, next);

    expect(after).toBe(next);
    expect(Object.keys(after)).toStrictEqual(['a', 'constructor', 'toString']);
  });

  it('holds a part named __proto__ as any other', () => {
    const before = JSON.parse('{"__proto__":{"a":1},"b":{"c":1}}') as Readonly<
      Record<string, unknown>
    >;
    const same = JSON.parse('{"__proto__":{"a":1},"b":{"c":1}}') as typeof before;
    const changed = JSON.parse('{"__proto__":{"a":2},"b":{"c":1}}') as typeof before;
    const after = kept(before, changed);

    expect(kept(before, same)).toBe(before);
    expect(JSON.stringify(after)).toBe('{"__proto__":{"a":2},"b":{"c":1}}');
    expect(Object.getPrototypeOf(after)).toBe(Object.prototype);
    expect(after.b).toBe(before.b);
  });

  it('changes neither value, each of which may be frozen', () => {
    const freeze = freezer();
    const before = freeze({ n: 1, same: { a: 1 }, list: [{ a: 1 }, { n: 1 }] });
    const next = freeze({ n: 2, same: { a: 1 }, list: [{ a: 1 }, { n: 2 }] });
    const after = kept(before, next);

    expect(after).toStrictEqual({ n: 2, same: { a: 1 }, list: [{ a: 1 }, { n: 2 }] });
    expect(before).toStrictEqual({ n: 1, same: { a: 1 }, list: [{ a: 1 }, { n: 1 }] });
    expect(after.same).toBe(before.same);
  });
});

describe('a list whose items have ids', () => {
  it('keeps each item after one that was removed', () => {
    const before = cards('a', 'b', 'c');
    const after = kept(before, cards('b', 'c'));

    expect(after).toStrictEqual(cards('b', 'c'));
    expect(after[0]).toBe(before[1]);
    expect(after[1]).toBe(before[2]);
  });

  it('keeps each item after one that was added before the end', () => {
    const before = cards('b', 'c');
    const after = kept(before, cards('a', 'b', 'c'));

    expect(after).toStrictEqual(cards('a', 'b', 'c'));
    expect(after[1]).toBe(before[0]);
    expect(after[2]).toBe(before[1]);
  });

  it('keeps each item when they change places', () => {
    const before = cards('a', 'b', 'c');
    const after = kept(before, cards('c', 'a', 'b'));

    expect(after).toStrictEqual(cards('c', 'a', 'b'));
    expect(after).not.toBe(before);
    expect(after[0]).toBe(before[2]);
    expect(after[1]).toBe(before[0]);
    expect(after[2]).toBe(before[1]);
  });

  it('gives an item anew when it holds something else under the same id', () => {
    const before = [{ id: 'a', face: 'up' }, ...cards('b')];
    const after = kept(before, [{ id: 'a', face: 'down' }, ...cards('b')]);

    expect(after[0]).toStrictEqual({ id: 'a', face: 'down' });
    expect(after[1]).toBe(before[1]);
  });

  it('keeps the parts that hold the same inside an item that changed', () => {
    const before = [{ id: 'a', face: 'up', marks: [1, 2] }];
    const after = kept(before, [{ id: 'a', face: 'down', marks: [1, 2] }]);

    expect(after[0]).toStrictEqual({ id: 'a', face: 'down', marks: [1, 2] });
    expect(after[0]?.marks).toBe(before[0]?.marks);
  });

  it('matches by number ids, and tells 1 from the text 1', () => {
    const before = cards(0, 1, '1');
    const after = kept(before, cards(1, '1'));

    expect(after[0]).toBe(before[1]);
    expect(after[1]).toBe(before[2]);
  });

  it('matches by place when two items share an id, and still gives what the next holds', () => {
    const before = cards('a', 'b', 'b');
    const after = kept(before, cards('b', 'b'));

    expect(after).toStrictEqual(cards('b', 'b'));
    // By place: the first is compared with what was first, which held something else.
    expect(after[0]).not.toBe(before[1]);
    expect(after[1]).toBe(before[1]);
  });

  it('matches by place when an earlier item has no id of its own', () => {
    const inherited: Card = Object.assign(Object.create({ id: 'a' }) as Card, { face: 'card a' });
    const before = [inherited, ...cards('b')];
    const after = kept(before, cards('b'));

    expect(after).toStrictEqual(cards('b'));
    expect(after[0]).not.toBe(before[1]);
  });

  it('matches by place when an id isn’t text or a number', () => {
    const before = [
      { id: { n: 1 }, face: 'x' },
      { id: { n: 2 }, face: 'y' },
    ];
    const after = kept(before, [{ id: { n: 2 }, face: 'y' }]);

    expect(after).toStrictEqual([{ id: { n: 2 }, face: 'y' }]);
    expect(after[0]).not.toBe(before[1]);
  });

  it.each([
    ['shares an id with another', { id: 'a', n: 9 }],
    ['has no id', { n: 9 }],
    ['has an id of null', { id: null, n: 9 }],
  ])('matches by place when only the next list has an item that %s', (_, odd) => {
    const before: readonly object[] = [
      { id: 'a', n: 1 },
      { id: 'b', n: 2 },
    ];
    const next = [{ id: 'b', n: 2 }, { id: 'a', n: 1 }, odd];
    const after = kept(before, next);

    expect(after).toStrictEqual(next);
    // By place, so neither matches: by id, each would be the one before.
    expect(after[0]).not.toBe(before[1]);
    expect(after[1]).not.toBe(before[0]);
  });

  it('matches by place when the earlier list has a gap', () => {
    // oxlint-disable-next-line no-sparse-arrays -- a gap is an item with no id.
    const before: readonly (Card | undefined)[] = [, ...cards('b')];
    const after = kept(before, cards('b'));

    expect(after).toStrictEqual(cards('b'));
    expect(after[0]).not.toBe(before[1]);
  });

  it('keeps the whole list when it lists the same items in the same places', () => {
    const before = cards('a', 'b');

    expect(kept(before, cards('a', 'b'))).toBe(before);
  });
});

describe('a list whose items have keys', () => {
  type Entry = { readonly key: string | number | boolean; readonly value: string };

  /** Entries as a map shows them: each a key, and what it holds. */
  function entries(...keys: readonly (string | number | boolean)[]): readonly Entry[] {
    return keys.map((key) => ({ key, value: `under ${JSON.stringify(key)}` }));
  }

  it('keeps each entry after one that was removed', () => {
    const before = entries('a', 'b', 'c');
    const after = kept(before, entries('b', 'c'));

    expect(after).toStrictEqual(entries('b', 'c'));
    expect(after[0]).toBe(before[1]);
    expect(after[1]).toBe(before[2]);
  });

  it('keeps each entry after one that was put in before it', () => {
    const before = entries('b', 'c');
    const after = kept(before, entries('a', 'b', 'c'));

    expect(after).toStrictEqual(entries('a', 'b', 'c'));
    expect(after[1]).toBe(before[0]);
    expect(after[2]).toBe(before[1]);
  });

  it('keeps each entry when they change places', () => {
    const before = entries('a', 'b', 'c');
    const after = kept(before, entries('c', 'a', 'b'));

    expect(after).toStrictEqual(entries('c', 'a', 'b'));
    expect(after[0]).toBe(before[2]);
    expect(after[1]).toBe(before[0]);
    expect(after[2]).toBe(before[1]);
  });

  it('gives an entry anew when it holds something else under the same key, and keeps what’s inside that holds the same', () => {
    const before = [
      { key: 'a', value: { title: 'Emma', tags: ['fiction'] } },
      { key: 'b', value: { title: 'Dune', tags: [] } },
    ];
    const after = kept(before, [
      { key: 'b', value: { title: 'Dune', tags: [] } },
      { key: 'a', value: { title: 'Emma!', tags: ['fiction'] } },
    ]);

    expect(after[0]).toBe(before[1]);
    expect(after[1]).toStrictEqual({ key: 'a', value: { title: 'Emma!', tags: ['fiction'] } });
    expect(after[1]?.value.tags).toBe(before[0]?.value.tags);
  });

  it('matches by number keys, true and false, and tells each from the text it writes as', () => {
    const before = entries(0, 1, '1', true, 'true', false);
    const after = kept(before, entries(false, 'true', true, '1', 1));

    expect(after).toStrictEqual(entries(false, 'true', true, '1', 1));
    expect(after[0]).toBe(before[5]);
    expect(after[1]).toBe(before[4]);
    expect(after[2]).toBe(before[3]);
    expect(after[3]).toBe(before[2]);
    expect(after[4]).toBe(before[1]);
  });

  it('doesn’t take the number 1 for the text 1, or the other way', () => {
    const before = [{ key: 1, value: { n: 1 } }, ...entries('z')];
    const after = kept<readonly object[]>(before, [...entries('z'), { key: '1', value: { n: 1 } }]);

    expect(after[0]).toBe(before[1]);
    expect(after[1]).not.toBe(before[0]);
    expect(after[1]).toStrictEqual({ key: '1', value: { n: 1 } });
  });

  it('goes by the id of an item that has both an id and a key', () => {
    const before = [
      { id: 'x', key: 'a', n: 1 },
      { id: 'y', key: 'b', n: 2 },
    ];
    // The keys changed hands: by key, each would be matched with the other, which holds otherwise.
    const next = [
      { id: 'y', key: 'a', n: 2 },
      { id: 'x', key: 'b', n: 1 },
    ];
    const after = kept(before, next);

    expect(after).toStrictEqual(next);
    expect(after[0]).not.toBe(before[1]);
    // Both ids at once: two items that share a key are still told apart by their ids.
    const same = [
      { id: 'x', key: 'k', n: 1 },
      { id: 'y', key: 'k', n: 2 },
    ];
    const moved = kept(same, [
      { id: 'y', key: 'k', n: 2 },
      { id: 'x', key: 'k', n: 1 },
    ]);

    expect(moved[0]).toBe(same[1]);
    expect(moved[1]).toBe(same[0]);
  });

  it('doesn’t go by the key of an item whose id isn’t text or a number', () => {
    const before = [
      { id: null, key: 'a', n: 1 },
      { id: null, key: 'b', n: 2 },
    ];
    const after = kept(before, [{ id: null, key: 'b', n: 2 }]);

    // By place: the one left is compared with what was first, which held something else.
    expect(after).toStrictEqual([{ id: null, key: 'b', n: 2 }]);
    expect(after[0]).not.toBe(before[1]);
  });

  it('matches a list of items with ids and items with keys, each by its own', () => {
    const before: readonly object[] = [
      { id: 'a', n: 1 },
      { key: 'a', n: 2 },
      { id: 1, n: 3 },
      { key: 1, n: 4 },
    ];
    const after = kept(before, [
      { key: 1, n: 4 },
      { id: 1, n: 3 },
      { key: 'a', n: 2 },
      { id: 'a', n: 1 },
    ]);

    expect(after[0]).toBe(before[3]);
    expect(after[1]).toBe(before[2]);
    expect(after[2]).toBe(before[1]);
    expect(after[3]).toBe(before[0]);
  });

  it('matches by place when an item’s id is what stands for another’s key', () => {
    const before: readonly object[] = [
      { id: 'key "a"', n: 1 },
      { key: 'a', n: 2 },
      { id: 'b', n: 3 },
    ];
    const next = [
      { id: 'b', n: 3 },
      { id: 'key "a"', n: 1 },
      { key: 'a', n: 2 },
    ];
    const after = kept(before, next);

    expect(after).toStrictEqual(next);
    expect(after[0]).not.toBe(before[2]);
    expect(after[1]).not.toBe(before[0]);
    expect(after[2]).not.toBe(before[1]);
  });

  it('matches by place when two entries share a key', () => {
    const before = entries('a', 'b', 'b');
    const after = kept(before, entries('b', 'b'));

    expect(after).toStrictEqual(entries('b', 'b'));
    expect(after[0]).not.toBe(before[1]);
    expect(after[1]).toBe(before[1]);
  });

  it.each([
    ['an object', { n: 1 }, { n: 2 }],
    ['a list', ['a'], ['b']],
    ['null', null, null],
    ['nothing', undefined, undefined],
  ])('matches by place when a key is %s, which tells no entry from another', (_, one, other) => {
    const before = [
      { key: one, value: 'x' },
      { key: other, value: 'y' },
    ];
    const after = kept(before, [{ key: other, value: 'y' }]);

    expect(after).toStrictEqual([{ key: other, value: 'y' }]);
    expect(after[0]).not.toBe(before[1]);
  });

  it('matches by place when an entry’s key isn’t its own', () => {
    const inherited: Entry = Object.assign(Object.create({ key: 'a' }) as Entry, { value: 'x' });
    const before = [inherited, ...entries('b')];
    const after = kept(before, entries('b'));

    expect(after).toStrictEqual(entries('b'));
    expect(after[0]).not.toBe(before[1]);
  });

  it('keeps the whole list when it lists the same entries in the same places', () => {
    const before = entries('a', 1, true);

    expect(kept(before, entries('a', 1, true))).toBe(before);
  });
});

describe('what’s never given for another value', () => {
  it('is 0 for minus 0, or minus 0 for 0, in an object or a list', () => {
    const after = kept({ rounded: 0, list: [0] }, { rounded: -0, list: [-0] });
    const back = kept({ rounded: -0, list: [-0] }, { rounded: 0, list: [0] });

    expect(Object.is(after.rounded, -0)).toBe(true);
    expect(Object.is(after.list[0], -0)).toBe(true);
    expect(Object.is(back.rounded, 0)).toBe(true);
    expect(Object.is(back.list[0], 0)).toBe(true);
  });

  it('is 0 for minus 0 on its own', () => {
    expect(Object.is(kept(0, -0), -0)).toBe(true);
  });

  it('keeps what holds a number that isn’t one, which equals nothing', () => {
    const before = { ratio: Number.NaN, list: [Number.NaN] };

    expect(kept(before, { ratio: Number.NaN, list: [Number.NaN] })).toBe(before);
  });

  it('is a list with a gap where the next has a value', () => {
    // oxlint-disable-next-line no-sparse-arrays -- a gap is what's being told from a value.
    const before: readonly (number | undefined)[] = [, 1];
    const after = kept(before, [5, 1]);

    expect(after).toStrictEqual([5, 1]);
    expect(0 in before).toBe(false);
  });

  it('is a list with a gap where the next has undefined there, or the other way', () => {
    // oxlint-disable-next-line no-sparse-arrays -- a gap is what's being told from undefined.
    const gapped: readonly (number | undefined)[] = [, 1];
    const filled: readonly (number | undefined)[] = [undefined, 1];

    expect(0 in kept(gapped, filled)).toBe(true);
    expect(0 in kept(filled, gapped)).toBe(false);
  });

  it('keeps a list with a gap when the next has the same gap', () => {
    // oxlint-disable-next-line no-sparse-arrays -- a gap is what's being compared.
    const before: readonly (object | undefined)[] = [, { a: 1 }];
    // oxlint-disable-next-line no-sparse-arrays -- as above.
    const next: readonly (object | undefined)[] = [, { a: 1 }];

    expect(kept(before, next)).toBe(before);
  });

  it('is a plain list for one that carries more than its items', () => {
    const found = kept<unknown>(/\d/.exec('xa1'), /\d/.exec('b1')) as RegExpExecArray;
    const tagged = kept(Object.assign([1], { tag: 1 }), Object.assign([1], { tag: 2 }));
    const plainBefore = kept<unknown>([1], Object.assign([1], { tag: 2 })) as Readonly<{
      tag: number;
    }>;

    expect(found.input).toBe('b1');
    expect(tagged.tag).toBe(2);
    expect(plainBefore.tag).toBe(2);
  });

  it.each(['-1', '1.5', '01', '1e0', ' 1', 'NaN', 'Infinity'])(
    'is a plain list for one that carries the key %j, which only looks like a place',
    (key) => {
      const before = Object.assign([{ a: 1 }], { [key]: 'was' });
      const next = Object.assign([{ a: 1 }], { [key]: 'now' });
      const after = kept<readonly unknown[]>(before, next);

      // Kept as the list before it, the key's new value would be lost.
      expect(after).toBe(next);
      expect(Reflect.get(after, key)).toBe('now');
    },
  );

  it('is a plain list for one that carries a key past any place a list has', () => {
    const before = [{ a: 1 }];
    // A list's last place is 4294967294: this key is one more, and so a key like `tag`.
    const next = Object.assign([{ a: 1 }, 2], { 4294967295: 'more' });
    const after = kept<readonly unknown[]>(before, next);

    expect(after).toBe(next);
    expect(Object.keys(after)).toStrictEqual(['0', '1', '4294967295']);
    expect(after[0]).toBe(next[0]);
  });

  it('is a plain list for a list of another kind, or of none', () => {
    // A kind of list of its own, as a class that extends Array makes.
    const stack = Object.create(Array.prototype) as object;
    const stacked = kept<unknown>([1], Object.setPrototypeOf([1], stack));
    const bare = kept<unknown>([1], Object.setPrototypeOf([1], null));
    const wasBare = kept<unknown>(Object.setPrototypeOf([1], null), [1]);

    expect(Object.getPrototypeOf(stacked)).toBe(stack);
    expect(Object.getPrototypeOf(bare)).toBeNull();
    expect(Object.getPrototypeOf(wasBare)).toBe(Array.prototype);
  });

  it('is a list that differs only under a symbol or a hidden key', () => {
    const mark = Symbol('mark');
    const marked = kept(Object.assign([1], { [mark]: 1 }), Object.assign([1], { [mark]: 2 }));
    const hidden = kept(
      Object.defineProperty([1], 'n', { value: 1 }),
      Object.defineProperty([1], 'n', { value: 2 }),
    );

    expect(marked[mark]).toBe(2);
    expect(Object.getOwnPropertyDescriptor(hidden, 'n')?.value).toBe(2);
  });

  it('is an object that differs only under a symbol or a hidden key', () => {
    const mark = Symbol('mark');
    const marked = kept({ a: 1, [mark]: 1 }, { a: 1, [mark]: 2 });
    const hidden = kept(
      Object.defineProperty({ a: 1 }, 'n', { value: 1 }),
      Object.defineProperty({ a: 1 }, 'n', { value: 2 }),
    );

    expect(marked[mark]).toBe(2);
    expect(Object.getOwnPropertyDescriptor(hidden, 'n')?.value).toBe(2);
  });

  it('is a plain object for one with a getter, which stays a getter', () => {
    function doubling(n: number) {
      return {
        n,
        same: { a: 1 },
        get twice() {
          return n * 2;
        },
      };
    }
    const after = kept(doubling(1), doubling(2));

    expect(typeof Object.getOwnPropertyDescriptor(after, 'twice')?.get).toBe('function');
    expect(after.twice).toBe(4);
  });

  it('is a plain object for one with a setter, which stays a setter', () => {
    function settable(more: object): object {
      return Object.defineProperty({ same: { a: 1 }, ...more }, 'x', {
        // oxlint-disable-next-line no-empty-function -- only that it's a setter matters.
        set() {},
        enumerable: true,
      });
    }
    const next = settable({ n: 2 });
    const after = kept(settable({}), next);

    expect(after).toBe(next);
    expect(typeof Object.getOwnPropertyDescriptor(after, 'x')?.set).toBe('function');
    expect(kept(settable({ n: 2 }), next)).toBe(next);
  });

  it('is an object with a prototype for one with none, or the other way', () => {
    const bare = Object.assign(Object.create(null) as object, { a: 1 });
    const after = kept<object>({ a: 1 }, bare);
    const back = kept<object>(bare, { a: 1 });

    expect(Object.getPrototypeOf(after)).toBeNull();
    expect(Object.getPrototypeOf(back)).toBe(Object.prototype);
  });

  it('is a plain object for a class’s, or one of a class’s for another that holds the same', () => {
    // What a class makes: an object of a kind of its own.
    const kind = {};
    function point(x: number): Readonly<{ x: number }> {
      return Object.assign(Object.create(kind) as object, { x });
    }
    const [first, second] = [point(1), point(1)];
    const link = kept<object>({ href: 'https://a.example/' }, new URL('https://a.example/'));

    expect(link).toBeInstanceOf(URL);
    expect(kept(first, second)).toBe(second);
    expect(kept<object>({ x: 1 }, second)).toBe(second);
    expect(kept<object>(first, { x: 1 })).toStrictEqual({ x: 1 });
    expect(kept<object>(first, { x: 1 })).not.toBe(first);
  });

  it('is a map or a set for another that holds the same', () => {
    const [map, set] = [new Map([['a', 1]]), new Set([1])];

    expect(kept(new Map([['a', 1]]), map)).toBe(map);
    expect(kept(new Set([1]), set)).toBe(set);
  });
});

describe('a date or a time', () => {
  it.each([
    ['a date', () => Temporal.PlainDate.from('2026-12-19')],
    ['a date with a time', () => Temporal.PlainDateTime.from('2026-12-19T18:30')],
    ['a time of day', () => Temporal.PlainTime.from('18:30')],
    ['a month of a year', () => Temporal.PlainYearMonth.from('2026-12')],
    ['a day of a month', () => Temporal.PlainMonthDay.from('12-19')],
    ['an instant', () => Temporal.Instant.from('2026-12-19T18:30:00Z')],
    [
      'a time in a place',
      () => Temporal.ZonedDateTime.from('2026-12-19T18:30+01:00[Europe/Berlin]'),
    ],
    ['a length of time', () => Temporal.Duration.from('PT90M')],
  ])('keeps %s that’s the same one, though another object', (_, make) => {
    const before = { on: make(), n: 1 };
    const next = { on: make(), n: 2 };

    expect(next.on).not.toBe(before.on);
    expect(kept<Readonly<{ on: object }>>(before, next).on).toBe(before.on);
    expect(kept<object>(before.on, next.on)).toBe(before.on);
  });

  it('gives a date that differs', () => {
    const before = Temporal.PlainDate.from('2026-12-19');
    const next = Temporal.PlainDate.from('2026-12-21');

    expect(kept(before, next)).toBe(next);
  });

  it('gives a date for its text, and text for the date', () => {
    const date = Temporal.PlainDate.from('2026-12-19');

    expect(kept<unknown>('2026-12-19', date)).toBe(date);
    expect(kept<unknown>(date, '2026-12-19')).toBe('2026-12-19');
  });

  it('tells two kinds apart though they write alike', () => {
    const duration = Temporal.Duration.from('PT90M');
    const midnight = Temporal.PlainDateTime.from('2026-12-19T00:00');
    const utc = Temporal.ZonedDateTime.from('2026-12-19T18:30+00:00[UTC]');

    expect(kept<object>(Temporal.Duration.from('PT1H30M'), duration)).toBe(duration);
    expect(kept<object>(Temporal.PlainDate.from('2026-12-19'), midnight)).toBe(midnight);
    expect(kept<object>(utc.toInstant(), utc)).toBe(utc);
  });
});

describe('a list of rows', () => {
  const [a, b] = [{ id: 'a' }, { id: 'b' }];

  it('is the earlier list when the next lists the same rows', () => {
    const before = [a, b];

    expect(keptList(before, [a, b])).toBe(before);
  });

  it('is the earlier of two lists of no rows', () => {
    const before: readonly object[] = [];

    expect(keptList(before, [])).toBe(before);
  });

  it.each([
    ['a row is another', [a, { id: 'b' }]],
    ['a row was added', [a, b, a]],
    ['a row was removed', [a]],
    ['the rows changed places', [b, a]],
    ['there are none', []],
  ])('is the next list when %s', (_, next) => {
    expect(keptList([a, b], next)).toBe(next);
  });

  it('is the next list when there was none before', () => {
    const next = [a];

    expect(keptList(undefined, next)).toBe(next);
  });

  it('compares rows as they are, not by what they hold', () => {
    const next = [{ id: 'a' }];

    expect(keptList([{ id: 'a' }], next)).toBe(next);
    expect(keptList(['a', 1, null], ['a', 1, null])).toStrictEqual(['a', 1, null]);
  });

  it('keeps a list of text, numbers and nothing that lists the same', () => {
    const before = ['a', 1, null, undefined, true];

    expect(keptList(before, ['a', 1, null, undefined, true])).toBe(before);
  });

  it('takes a number that isn’t one for the same, and tells 0 from minus 0', () => {
    const before = [Number.NaN, 0];
    const signed = [Number.NaN, -0];

    expect(keptList(before, [Number.NaN, 0])).toBe(before);
    expect(keptList(before, signed)).toBe(signed);
  });

  it('tells a gap from undefined, whichever list has the gap', () => {
    // oxlint-disable-next-line no-sparse-arrays -- a gap is what's being told from undefined.
    const gapped: readonly (number | undefined)[] = [, 1];
    const filled: readonly (number | undefined)[] = [undefined, 1];
    // oxlint-disable-next-line no-sparse-arrays -- as above.
    const same: readonly (number | undefined)[] = [, 1];

    expect(keptList(gapped, filled)).toBe(filled);
    expect(keptList(filled, gapped)).toBe(gapped);
    expect(keptList(gapped, same)).toBe(gapped);
  });
});

describe('freezing', () => {
  it('gives back the value it was given', () => {
    const freeze = freezer();
    const value = { a: [1] };

    expect(freeze(value)).toBe(value);
    expect(freeze('text')).toBe('text');
    expect(freeze(7)).toBe(7);
    expect(freeze(null)).toBeNull();
    expect(freeze(undefined)).toBeUndefined();
  });

  it('freezes each plain object and list in a value, at any depth', () => {
    const value = freezer()({ a: { b: [{ c: [1, { d: {} }] }], e: [] }, f: [[{}]] });

    expect(unfrozenIn(value)).toStrictEqual([]);
    expect(Object.isFrozen(value)).toBe(true);
    expect(Object.isFrozen(value.a.b[0]?.c[1])).toBe(true);
    expect(Object.isFrozen(value.f[0]?.[0])).toBe(true);
    expect(() => {
      value.a.e.push(1 as never);
    }).toThrow(TypeError);
  });

  it('freezes a list given on its own, and one with a gap', () => {
    // oxlint-disable-next-line no-sparse-arrays -- a list with a gap is still a plain list.
    const gapped = freezer()([, { a: 1 }]);

    expect(Object.isFrozen(freezer()([1, 2]))).toBe(true);
    expect(Object.isFrozen(gapped)).toBe(true);
    expect(Object.isFrozen(gapped[1])).toBe(true);
  });

  it('freezes what’s inside an object that was frozen only on top', () => {
    const value = freezer()(Object.freeze({ inner: { list: [{ a: 1 }] } }));

    expect(unfrozenIn(value)).toStrictEqual([]);
    expect(Object.isFrozen(value.inner.list[0])).toBe(true);
  });

  it('freezes a value that holds itself', () => {
    const loop: { self?: unknown; list: unknown[]; inner: { back?: unknown } } = {
      list: [],
      inner: {},
    };
    loop.self = loop;
    loop.list.push(loop);
    loop.inner.back = loop;
    freezer()(loop);

    expect(Object.isFrozen(loop)).toBe(true);
    expect(Object.isFrozen(loop.list)).toBe(true);
    expect(Object.isFrozen(loop.inner)).toBe(true);
  });

  it('freezes a value given again, and what a new value shares with one it froze', () => {
    const freeze = freezer();
    const shared = { list: [{ a: 1 }] };
    freeze({ shared });
    const next = freeze({ shared, more: { b: 2 } });

    expect(freeze(shared)).toBe(shared);
    expect(unfrozenIn(next)).toStrictEqual([]);
    expect(Object.isFrozen(next.more)).toBe(true);
  });

  it.each([
    ['a URL', () => new URL('https://a.example/')],
    ['a map', () => new Map([['a', { inside: [] }]])],
    ['a date', () => Temporal.PlainDate.from('2026-12-19')],
    ['an object with no prototype', () => Object.assign(Object.create(null) as object, { a: 1 })],
    ['an object with a symbol key', () => ({ a: 1, [Symbol('mark')]: 1 })],
    ['an object with a hidden key', () => Object.defineProperty({ a: 1 }, 'n', { value: 1 })],
    [
      'an object with a getter',
      () => ({
        get a() {
          return 1;
        },
      }),
    ],
    [
      'an object with a setter',
      () => ({
        // oxlint-disable-next-line no-empty-function -- only that it's a setter matters.
        set a(_: number) {},
      }),
    ],
    ['a list that carries more than its items', () => Object.assign([1], { tag: 1 })],
    [
      'a list that carries a key past any place a list has',
      () => Object.assign([1], { 4294967295: 'more' }),
    ],
    [
      'a list of another kind',
      (): unknown => Object.setPrototypeOf([1], Object.create(Array.prototype) as object),
    ],
    ['a function', () => () => 1],
  ])('leaves %s as it is, and freezes what’s beside it', (_, make) => {
    const odd: unknown = make();
    const value = freezer()({ odd, beside: { a: [1] } });

    expect(Object.isFrozen(odd)).toBe(false);
    expect(Object.isFrozen(freezer()(odd))).toBe(false);
    expect(Object.isFrozen(value)).toBe(true);
    expect(Object.isFrozen(value.beside.a)).toBe(true);
  });

  it('leaves what’s inside a value that isn’t plain as it is', () => {
    // What a class makes: an object of a kind of its own.
    const holder = Object.assign(Object.create({}) as object, { inner: { list: [1] } });
    freezer()({ holder });

    expect(Object.isFrozen(holder)).toBe(false);
    expect(Object.isFrozen(holder.inner)).toBe(false);
    expect(Object.isFrozen(holder.inner.list)).toBe(false);
  });
});
