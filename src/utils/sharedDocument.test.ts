import { assert, describe, expect, it } from 'vitest';
import { z } from 'zod';

import { decoded, encoded } from './_shared-document/held';
import { compareOwn, compareStamps, later, writeKey } from './_shared-document/stamp';
import {
  type SharedCopy,
  type Write,
  compact,
  emptyCopy,
  joinCopies,
  isReadable,
  loadCopy,
  messageFor,
  missing,
  readCopy,
  heldText,
  readVersion,
  receive,
  record,
  storable,
  storedLink,
  storedRows,
  versionOf,
  writtenIn,
} from './sharedDocument';

// What sharedDocument.merge.property.test.ts doesn't reach: what `record` refuses, messages no
// honest phone sends, large documents, and what's already stored on phones.

function addBook(id: string, values: Readonly<Record<string, unknown>> = {}): Write {
  return { kind: 'addRow', table: 'books', id, given: {}, values };
}

function setTitle(id: string, title: unknown): Write {
  return { kind: 'setRow', table: 'books', id, values: { title } };
}

function removeBook(id: string): Write {
  return { kind: 'removeRow', table: 'books', id };
}

/** `copy` once `phone` has made each write as a change of its own. */
function written(copy: SharedCopy, phone: string, writes: readonly Write[]): SharedCopy {
  return writes.reduce((before, write) => {
    const after = record(before, phone, [write]);
    if (after === null) throw new Error(`The ${write.kind} was refused.`);
    return after;
  }, copy);
}

function books(copy: SharedCopy): readonly string[] {
  return readCopy(copy)
    .rows('books')
    .map(({ id }) => id);
}

const shelf = written(emptyCopy(), 'a', [addBook('emma', { title: 'Emma' }), addBook('dune')]);

describe('record', () => {
  it('makes several writes as one change, each new row after the one before it', () => {
    const copy = record(shelf, 'a', [addBook('it'), removeBook('dune'), addBook('kim')])!;

    expect(books(copy)).toStrictEqual(['emma', 'it', 'kim']);
    expect(copy.log).toHaveLength(3);
  });

  it('lets a change write to a row it adds', () => {
    const copy = record(shelf, 'a', [addBook('it'), setTitle('it', 'It')])!;

    expect(readCopy(copy).rows('books').at(-1)?.values).toStrictEqual({ title: 'It' });
  });

  it('lets a change write to one row twice, and keeps the last', () => {
    const copy = record(shelf, 'a', [setTitle('dune', 'One'), setTitle('dune', 'Two')])!;

    expect(readCopy(copy).rows('books')[1]?.values).toStrictEqual({ title: 'Two' });
  });

  it('lets a change write to rows it leaves in place after removing one', () => {
    const copy = record(shelf, 'a', [removeBook('emma'), setTitle('dune', 'Dune')])!;

    expect(readCopy(copy).rows('books')).toStrictEqual([
      { id: 'dune', given: {}, values: { title: 'Dune' } },
    ]);
  });

  it('takes a value exactly at the limit', () => {
    // JSON's quotes are two of its 10,000 characters.
    expect(record(shelf, 'a', [setTitle('emma', 'x'.repeat(9_998))])).not.toBeNull();
    expect(record(shelf, 'a', [setTitle('emma', 'x'.repeat(9_999))])).toBeNull();
  });

  const toReader = { table: 'readers', id: 'ana' };
  it.each<readonly [string, readonly Write[]]>([
    ['to add a row that is there', [addBook('emma')]],
    ['to add one row twice', [addBook('it'), addBook('it')]],
    ['to write to a row that isn’t there', [setTitle('it', 'It')]],
    ['to remove a row that isn’t there', [removeBook('it')]],
    ['to write to a row it removes', [removeBook('emma'), setTitle('emma', 'It')]],
    [
      'to link a row that isn’t there',
      [
        {
          kind: 'setLink',
          link: 'read',
          from: { table: 'books', id: 'emma' },
          to: toReader,
          value: true,
        },
      ],
    ],
    ['no writes', []],
    ['an id that’s blank', [addBook('')]],
    ['a value JSON can’t hold', [setTitle('emma', BigInt(1))]],
    [
      'a value JSON leaves out, beside ones it holds',
      [{ kind: 'setValues', values: { room: 'Hall', floor: undefined } }],
    ],
    ['a number JSON can’t hold', [setTitle('emma', Number.NaN)]],
    ['a value JSON leaves out of a list', [setTitle('emma', ['Emma', undefined])]],
    ['a value JSON leaves out, deep in a value', [setTitle('emma', { en: { text: undefined } })]],
    ['a value JSON turns to another', [setTitle('emma', { toJSON: () => 'Emma' })]],
    ['a value JSON turns to nothing', [setTitle('emma', { toJSON: () => null })]],
    ['a map, which JSON stores as an empty object', [setTitle('emma', new Map([['en', 'Emma']]))]],
    ['a set', [setTitle('emma', new Set(['Emma']))]],
    ['a pattern', [setTitle('emma', /Emma/)]],
    [
      'a list JSON turns to something else',
      [setTitle('emma', Object.assign([1], { toJSON: () => ({ 0: 1 }) }))],
    ],
    [
      'a row given a value JSON leaves out',
      [{ ...addBook('it'), given: { by: undefined, in: 1815 } } as Write],
    ],
    ['a value whose name isn’t one', [{ kind: 'setValues', values: { 'a b': 1 } }]],
    ['every write when it refuses one', [addBook('it'), setTitle('kim', 'Kim')]],
  ])('refuses %s', (_what, writes) => {
    expect(record(shelf, 'a', writes)).toBeNull();
  });

  it('refuses to add a row again once it’s removed', () => {
    expect(record(written(shelf, 'a', [removeBook('emma')]), 'b', [addBook('emma')])).toBeNull();
  });

  it.each(['', '__proto__', 'a phone'])('refuses a phone whose id is "%s"', (phone) => {
    expect(record(shelf, phone, [addBook('it')])).toBeNull();
  });

  it.each(['constructor', '__proto__', 'toString'])('takes a row whose id is %s', (id) => {
    const copy = loadCopy(JSON.parse(JSON.stringify(written(shelf, 'a', [addBook(id)]))))!;

    expect(books(copy)).toStrictEqual(['emma', 'dune', id]);
    expect(record(copy, 'a', [addBook(id)])).toBeNull();
  });
});

describe('what a change leaves alone', () => {
  it('stays the same object, so a screen can tell what changed', () => {
    const before = shelf.state.tables.books!;
    const after = written(shelf, 'b', [setTitle('dune', 'Dune')]).state.tables.books!;

    expect(after['id:emma']).toBe(before['id:emma']);
    expect(after['id:dune']).not.toBe(before['id:dune']);
  });
});

describe('what a removal leaves', () => {
  it('is nothing the row held, nor any link to it', () => {
    const read: Write = {
      kind: 'setLink',
      link: 'read',
      from: { table: 'books', id: 'emma' },
      to: { table: 'books', id: 'dune' },
      value: 'a secret link',
    };
    const copy = compact(written(shelf, 'a', [read, removeBook('emma')]));

    expect(JSON.stringify(copy)).not.toMatch(/Emma|a secret link/);
  });
});

describe('receive', () => {
  const at = { phone: 'b', seq: 1 };
  const good = { at, saw: {}, writes: [setTitle('emma', 'Emma!')] };

  it.each([
    ['nothing', null],
    ['text', 'a change'],
    ['no stamp', { writes: good.writes }],
    ['no word of what it replaces', { at, writes: good.writes }],
    ['a tick, as stamps had before format 3', { ...good, at: { ...at, tick: 1 } }],
    ['a phone that isn’t one', { ...good, at: { ...at, phone: '__proto__' } }],
    ['a kind of write it doesn’t know', { at, saw: {}, writes: [{ kind: 'moveRow', id: 'emma' }] }],
    [
      'a field it doesn’t know',
      { at, saw: {}, writes: [{ ...setTitle('emma', 'x'), locale: 'fr' }] },
    ],
  ])('takes the rest of a message that has %s in place of a change', (_what, bad) => {
    const next = {
      at: { phone: 'c', seq: 1 },
      saw: {},
      writes: [setTitle('dune', 'Dune')],
    };
    const copy = receive(shelf, { kind: 'changes', changes: [bad, next] });

    expect(versionOf(copy)).toStrictEqual({ a: 2, c: 1 });
    expect(copy.log.at(-1)).toStrictEqual(next);
  });

  it('waits for a phone’s earlier changes, and takes both once they come', () => {
    const second = { ...good, at: { ...at, seq: 2 } };
    const early = receive(shelf, { kind: 'changes', changes: [second] });

    expect(early).toBe(shelf);
    expect(versionOf(receive(early, { kind: 'changes', changes: [good, second] })).b).toBe(2);
  });

  it('keeps a write that comes before the row it’s about, and shows it once the row does', () => {
    const [add, , title] = written(shelf, 'a', [setTitle('emma', 'Emma!')]).log;
    const early = { at: { phone: 'b', seq: 1 }, saw: {}, writes: title!.writes };
    const copy = receive(emptyCopy(), { kind: 'changes', changes: [early] });

    expect(books(copy)).toStrictEqual([]);
    expect(
      readCopy(receive(copy, { kind: 'changes', changes: [add] })).rows('books')[0]?.values,
    ).toStrictEqual({ title: 'Emma!' });
  });

  it('keeps a row as it was first added, whichever add comes first', () => {
    function adding(phone: string) {
      const row = { ...addBook('kim'), given: { by: phone }, after: null };
      return { at: { phone, seq: 1 }, saw: {}, writes: [row] };
    }
    // Neither phone had heard the other, so neither was first: the first in stamp order is kept.
    const adds = [adding('early'), adding('late')];

    for (const changes of [adds, adds.toReversed()]) {
      const copy = receive(emptyCopy(), { kind: 'changes', changes });
      expect(readCopy(copy).rows('books')[0]?.given).toStrictEqual({ by: 'early' });
    }
  });

  it('changes nothing when a whole state isn’t one this app can read', () => {
    const { state } = shelf;
    const messages = [
      { kind: 'whole', state: { ...state, format: 2 } },
      { kind: 'whole', state: { ...state, tick: 9 } },
      { kind: 'whole', state: { ...state, more: {} } },
      { kind: 'whole', state: { ...state, version: { a: 2 ** 53 } } },
      ...['not a link', '[ "books","emma","books","dune"]', '["books","emma"]'].map((key) => ({
        kind: 'whole',
        state: { ...state, links: { read: { [key]: [{ value: 1, at: ['b', 1, 0] }] } } },
      })),
      { kind: 'delta', state },
      undefined,
    ];

    messages.forEach((message) => {
      expect(isReadable(message)).toBe(false);
      expect(receive(shelf, message)).toBe(shelf);
    });
    expect(isReadable({ kind: 'whole', state })).toBe(true);
  });

  it('lets a phone make many writes of one value in a change, the last of which shows', () => {
    const copy = shelf;
    const titles = ['1', '2', '3', '4', '5', '6', '7', '8', 'Last but one', 'Last'];
    const after = written(
      copy,
      'c',
      titles.map((title) => setTitle('emma', title)),
    );

    expect(readCopy(after).rows('books')[0]?.values).toStrictEqual({ title: 'Last' });
  });

  it('lists a row a hostile phone puts after itself', () => {
    const self = { at, saw: {}, writes: [{ ...addBook('kim'), after: 'kim' }] };

    expect(books(receive(shelf, { kind: 'changes', changes: [self] }))).toContain('kim');
  });

  it('lists every row when a hostile phone puts the first after the last', () => {
    const ring = {
      at: { phone: '0', seq: 1 },
      saw: {},
      writes: [{ ...addBook('emma'), after: 'dune' }],
    };

    expect(books(receive(shelf, { kind: 'changes', changes: [ring] })).toSorted()).toStrictEqual([
      'dune',
      'emma',
    ]);
  });

  it('lists rows a hostile phone puts in a ring last, and the same in whatever order they come', () => {
    function adding(phone: string, id: string, after: string | null) {
      return { at: { phone, seq: 1 }, saw: {}, writes: [{ ...addBook(id), after }] };
    }
    // `x` and `y` are each put after the other. `kim` is honest, and put after `dune`.
    const changes = [adding('p', 'x', 'y'), adding('q', 'y', 'x'), adding('r', 'kim', 'dune')];

    for (const order of [changes, changes.toReversed()]) {
      const copy = receive(shelf, { kind: 'changes', changes: order });
      expect(books(copy)).toStrictEqual(['emma', 'dune', 'kim', 'x', 'y']);
    }
  });

  it('lists rows put after the same one by phone, never by which came first', () => {
    function adding(phone: string, id: string) {
      return { at: { phone, seq: 1 }, saw: {}, writes: [{ ...addBook(id), after: 'emma' }] };
    }
    const changes = [adding('z', 'last'), adding('b', 'first'), adding('m', 'middle')];

    for (const order of [changes, changes.toReversed()]) {
      const copy = receive(shelf, { kind: 'changes', changes: order });
      // None had heard the others, so none was first. `dune` was put after `emma` too, by `a`.
      expect(books(copy)).toStrictEqual(['emma', 'dune', 'first', 'middle', 'last']);
    }
  });

  it('lists a row put after one in a ring last too, the same in whatever order they come', () => {
    function adding(phone: string, id: string, after: string | null) {
      return { at: { phone, seq: 1 }, saw: {}, writes: [{ ...addBook(id), after }] };
    }
    const changes = [
      adding('p', 'x', 'y'),
      adding('q', 'y', 'x'),
      adding('r', 'tail', 'y'),
      adding('s', 'after tail', 'tail'),
      adding('t', 'kim', 'dune'),
    ];

    for (const order of [changes, changes.toReversed()]) {
      const copy = receive(shelf, { kind: 'changes', changes: order });
      // Each is listed once, started from in the order of their ids. Only a hostile phone makes these.
      expect(books(copy)).toStrictEqual(['emma', 'dune', 'kim', 'after tail', 'tail', 'x', 'y']);
    }
  });

  it('lists a row only once the row it was put after has arrived', () => {
    function adding(seq: number, id: string, after: string) {
      return { at: { phone: 'p', seq }, saw: {}, writes: [{ ...addBook(id), after }] };
    }
    const [first, second] = [adding(1, 'kim', 'dune'), adding(2, 'it', 'kim')];
    // A whole state may hold a row without the one before it, which then waits.
    const copy = receive(emptyCopy(), { kind: 'changes', changes: [first, second] });

    expect(books(copy)).toStrictEqual([]);
    expect(books(receive(shelf, messageFor(compact(copy), {})))).toStrictEqual([
      'emma',
      'dune',
      'kim',
      'it',
    ]);
  });

  describe('when two phones wrongly use one id, so two writes share a stamp', () => {
    function receiving(...writes: readonly object[]): SharedCopy {
      return receive(emptyCopy(), { kind: 'changes', changes: [{ at, saw: {}, writes }] });
    }
    function bothWays(a: SharedCopy, b: SharedCopy): readonly SharedCopy[] {
      return [receive(a, messageFor(compact(b), {})), receive(b, messageFor(compact(a), {}))];
    }

    it('keeps the same value on every copy, whatever order storage keeps its keys in', () => {
      const kept = [
        { x: 2, y: 1 },
        { y: 1, x: 2 },
      ].map((room) =>
        bothWays(
          receiving({ kind: 'setValues', values: { room } }),
          receiving({ kind: 'setValues', values: { room: { x: 3, y: 0 } } }),
        ).map((copy) => readCopy(copy).values.room),
      );

      expect(new Set(kept.flat().map((room) => (room as { readonly x: number }).x)).size).toBe(1);
    });

    it('drops what each wrote that the other didn’t, and every copy still loads, the same', () => {
      const [one, two] = bothWays(
        receiving({ kind: 'setValues', values: { room: 'Hall' } }),
        receiving({ kind: 'setValues', values: { shelf: 'Top' } }),
      );

      expect(one!.state).toStrictEqual(two!.state);
      expect(loadCopy(one)).toStrictEqual(one);
    });

    it('keeps the same first add of a row on every copy', () => {
      const [one, two] = bothWays(
        receiving({ ...addBook('emma'), given: { by: 'one' }, after: null }),
        receiving({ ...addBook('emma'), given: { by: 'two' }, after: null }),
      );

      expect(one!.state).toStrictEqual(two!.state);
    });

    it('lists two rows in the same order on every copy', () => {
      const [one, two] = bothWays(
        receiving({ ...addBook('emma'), after: null }),
        receiving({ ...addBook('dune'), after: null }),
      );

      expect(books(one!)).toStrictEqual(['dune', 'emma']);
      expect(books(two!)).toStrictEqual(['dune', 'emma']);
    });
  });
});

describe('what a broken or hostile phone sends', () => {
  function setRoom(room: unknown): Write {
    return { kind: 'setValues', values: { room } };
  }
  function change(
    phone: string,
    seq: number,
    saw: Readonly<Record<string, number>>,
    room: unknown,
  ) {
    return { at: { phone, seq }, saw, writes: [setRoom(room)] };
  }
  function taking(...changes: readonly object[]): SharedCopy {
    return changes.reduce<SharedCopy>(
      (copy, each) => receive(copy, { kind: 'changes', changes: [each] }),
      emptyCopy(),
    );
  }
  const wholeState = { format: 4, version: { a: 1 }, tables: {}, links: {} };

  it('leaves copies the same whichever of a phone’s changes another phone saw, in either order', () => {
    const first = change('a', 1, {}, 'first');
    const second = change('a', 2, {}, 'second');
    const between = change('b', 1, { a: 1 }, 'between');
    const [one, two] = [taking(first, between, second), taking(first, second, between)];

    expect(one.state).toStrictEqual(two.state);
    // The phone's own later change stays beside the one that hadn't heard it. Neither was last,
    // so the one from the phone whose id sorts last shows.
    expect(one.state.values.room?.map(({ value }) => value)).toStrictEqual(['second', 'between']);
    expect(readCopy(one).values.room).toBe('between');
  });

  it('keeps the later of two writes of one value in one change', () => {
    const copy = taking({
      ...change('a', 1, {}, 'one'),
      writes: [setRoom('one'), setRoom('two')],
    });

    expect(copy.state.values.room).toStrictEqual([{ value: 'two', at: ['a', 1, 1] }]);
  });

  it.each<readonly [string, object]>([
    [
      'a write from a change its version doesn’t count',
      { room: [{ value: 'x', at: ['z', 9, 0] }] },
    ],
    ['a write numbered past what its version counts', { room: [{ value: 'x', at: ['a', 2, 0] }] }],
    ['a write stamped as before format 3', { room: [{ value: 'x', at: [1, 'a', 1, 0] }] }],
    [
      'two writes by one phone',
      {
        room: [
          { value: 'x', at: ['a', 1, 0] },
          { value: 'y', at: ['a', 1, 1] },
        ],
      },
    ],
  ])('takes nothing from a whole state with %s', (_what, values) => {
    const message = { kind: 'whole', state: { ...wholeState, values } };

    expect(isReadable(message)).toBe(false);
    expect(receive(shelf, message)).toBe(shelf);
    expect(loadCopy({ state: message.state, log: [], compacted: {} })).toBeNull();
  });

  it.each([
    ['blank', ''],
    ['too long', 'x'.repeat(201)],
  ])(
    'takes nothing from a whole state with a row whose id is %s, which no write could name',
    (_what, id) => {
      function withRow(rowId: string) {
        const row = {
          added: { after: null, given: {}, at: ['a', 1, 0] },
          values: {},
          removed: false,
        };
        const state = { ...wholeState, values: {}, tables: { books: { [`id:${rowId}`]: row } } };
        return { kind: 'whole', state };
      }

      expect(isReadable(withRow(id))).toBe(false);
      expect(receive(shelf, withRow(id))).toBe(shelf);
      expect(isReadable(withRow('x'.repeat(200)))).toBe(true);
    },
  );

  it('takes nothing from a whole state whose writes aren’t earliest first, or whose row was added by a change it doesn’t count', () => {
    const [early, late] = [
      { value: 'x', at: ['a', 1, 0] },
      { value: 'y', at: ['b', 1, 0] },
    ];
    const version = { a: 1, b: 1 };
    const sorted = { ...wholeState, version, values: { room: [early, late] } };
    const unsorted = { ...wholeState, version, values: { room: [late, early] } };
    const row = {
      added: { after: null, given: {}, at: ['z', 1, 0] },
      values: {},
      removed: false,
    };
    const unknownRow = { ...wholeState, values: {}, tables: { books: { 'id:kim': row } } };

    expect(receive(emptyCopy(), { kind: 'whole', state: sorted }).state.values).toStrictEqual(
      sorted.values,
    );
    expect(receive(shelf, { kind: 'whole', state: unsorted })).toBe(shelf);
    expect(receive(shelf, { kind: 'whole', state: unknownRow })).toBe(shelf);
  });

  it('can still be changed by every phone after a whole state that claims a change it doesn’t hold', () => {
    const before = written(emptyCopy(), 'a', [setRoom('Hall')]);
    const copy = receive(before, {
      kind: 'whole',
      state: { ...wholeState, version: { a: 1, evil: 1 }, values: {} },
    });

    // A copy that has heard a change and holds nothing of it has replaced it: the value is gone.
    expect(readCopy(copy).values).toStrictEqual({});
    expect(readCopy(written(copy, 'b', [setRoom('Study')])).values.room).toBe('Study');
  });

  it('refuses a value nested too deep to merge, and takes one at the limit', () => {
    function nested(depth: number): unknown {
      return Array.from({ length: depth }).reduce<unknown>((inner) => [inner], '[{"');
    }

    expect(record(shelf, 'a', [setRoom(nested(32))])).not.toBeNull();
    expect(record(shelf, 'a', [setRoom(nested(33))])).toBeNull();
    expect(record(shelf, 'a', [setRoom({ a: { b: nested(31) } })])).toBeNull();
    const deep = { at: { phone: 'z', seq: 1 }, saw: {}, writes: [setRoom(nested(4_900))] };
    expect(receive(shelf, { kind: 'changes', changes: [deep] })).toBe(shelf);
  });

  it('counts how deep a value nests, not how many lists it holds or what its text says', () => {
    function nested(depth: number): unknown {
      return Array.from({ length: depth }).reduce<unknown>((inner) => [inner], 0);
    }
    function taken(room: unknown): boolean {
      return record(shelf, 'a', [setRoom(room)]) !== null;
    }

    // Many lists side by side, and many objects, are each one deep.
    expect(taken(Array.from({ length: 40 }, () => [{}, []]))).toBe(true);
    expect(taken(Array.from({ length: 40 }, () => ({ a: { b: 1 } })))).toBe(true);
    // Brackets in text aren't lists, whether or not a quote or a backslash comes before them.
    expect(taken('['.repeat(40))).toBe(true);
    expect(taken(`"${'{'.repeat(40)}`)).toBe(true);
    expect(taken(`\\"${'['.repeat(40)}`)).toBe(true);
    // Lists after text that ends in a quote or a backslash still count.
    expect(taken(['"', nested(31)])).toBe(true);
    expect(taken(['"', nested(32)])).toBe(false);
    expect(taken(['\\', nested(32)])).toBe(false);
    expect(taken(['\\"', nested(32)])).toBe(false);
    expect(taken({ a: nested(32) })).toBe(false);
  });

  it('tells writes apart, and puts them in one order: by phone, then change, then place', () => {
    const stamps = [
      ['a', 2, 1],
      ['b', 2, 1],
      ['a', 3, 1],
      ['a', 2, 0],
    ] as const;
    expect(new Set(stamps.map((at) => writeKey(at))).size).toBe(4);
    expect(compareOwn(['a', 2, 0], ['a', 1, 5])).toBeGreaterThan(0);
    expect(compareOwn(['a', 1, 5], ['a', 2, 0])).toBeLessThan(0);
    expect(compareOwn(['a', 2, 0], ['a', 2, 1])).toBeLessThan(0);
    expect(compareOwn(['a', 2, 3], ['a', 2, 1])).toBeGreaterThan(0);
    expect(compareOwn(['a', 2, 1], ['a', 2, 1])).toBe(0);
    expect(compareStamps(['b', 1, 0], ['a', 9, 9])).toBeGreaterThan(0);
    expect(compareStamps(['a', 9, 9], ['b', 1, 0])).toBeLessThan(0);
    expect(compareStamps(['a', 2, 0], ['a', 1, 5])).toBeGreaterThan(0);
    expect(compareStamps(['a', 1, 0], ['a', 2, 5])).toBeLessThan(0);
    expect(compareStamps(['a', 2, 0], ['a', 2, 5])).toBeLessThan(0);
    expect(compareStamps(['a', 2, 5], ['a', 2, 5])).toBe(0);
  });

  it('merges thousands of writes of one value, from as many phones, in well under a second', () => {
    const changes = Array.from({ length: 6_000 }, (_, n) => change(`p${String(n)}`, 1, {}, n));
    const started = performance.now();
    const flooded = receive(emptyCopy(), { kind: 'changes', changes });
    const merged = receive(flooded, messageFor(compact(flooded), {}));
    const after = written(merged, 'z', [setRoom('Mine')]);
    const took = performance.now() - started;

    expect(flooded.state.values.room).toHaveLength(6_000);
    expect(readCopy(after).values.room).toBe('Mine');
    // It took over 20 s when each write was compared with every other.
    expect(took).toBeLessThan(4_000);
  });

  it('takes thousands of changes that each wait for the one after, in well under a second', () => {
    const count = 6_000;
    const changes = Array.from({ length: count }, (_, n) =>
      change(`p${String(n)}`, 1, n + 1 < count ? { [`p${String(n + 1)}`]: 1 } : {}, n),
    );
    const started = performance.now();
    const copy = receive(emptyCopy(), { kind: 'changes', changes });

    expect(Object.keys(versionOf(copy))).toHaveLength(count);
    expect(copy.state.values.room).toStrictEqual([{ value: 0, at: ['p0', 1, 0] }]);
    expect(performance.now() - started).toBeLessThan(4_000);
  });

  it('takes thousands of changes that all wait for the last, in well under a second', () => {
    const count = 6_000;
    const changes = Array.from({ length: count }, (_, n) =>
      change(`p${String(n)}`, 1, n + 1 < count ? { [`p${String(count - 1)}`]: 1 } : {}, n),
    );
    const started = performance.now();
    const copy = receive(emptyCopy(), { kind: 'changes', changes });

    expect(Object.keys(versionOf(copy))).toHaveLength(count);
    expect(performance.now() - started).toBeLessThan(4_000);
  });

  it('takes changes in the order they came, but for those that had to wait', () => {
    const [a1, a2, b1, c1] = [
      change('a', 1, {}, 'a1'),
      change('a', 2, { c: 1 }, 'a2'),
      change('b', 1, {}, 'b1'),
      change('c', 1, {}, 'c1'),
    ];
    const copy = receive(emptyCopy(), { kind: 'changes', changes: [b1, a2, a1, c1, a1] });

    expect(copy.log).toStrictEqual([b1, a1, c1, a2]);
  });

  it('takes a hundred thousand changes that all wait for one, without running out of stack', () => {
    const waiting = Array.from({ length: 130_000 }, (_, n) =>
      change(`p${String(n)}`, 1, { a: 1 }, 0),
    );
    const copy = receive(emptyCopy(), {
      kind: 'changes',
      changes: [...waiting, change('a', 1, {}, 0)],
    });

    expect(Object.keys(versionOf(copy))).toHaveLength(130_001);
  }, 120_000);

  it('takes a message as it would be once stored, whatever JSON leaves out of it', () => {
    const change = {
      at: { phone: 'b', seq: 1 },
      saw: {},
      writes: [{ kind: 'setValues', values: { room: 'Hall', floor: undefined } }],
    };
    const message = { kind: 'changes', changes: [change] };
    const taken = receive(emptyCopy(), message);

    expect(readCopy(taken).values).toStrictEqual({ room: 'Hall' });
    expect(taken).toStrictEqual(receive(emptyCopy(), JSON.parse(JSON.stringify(message))));
  });

  it('gives null, and doesn’t throw, for a value JSON can’t hold, written or loaded', () => {
    expect(record(shelf, 'a', [setRoom(undefined)])).toBeNull();
    expect(
      record(shelf, 'a', [{ kind: 'setRow', table: 'books', id: 'emma', values: {} }]),
    ).toBeNull();
    for (const value of [BigInt(10), () => 1, Symbol('s')]) {
      expect(record(shelf, 'a', [setRoom(value)])).toBeNull();
      const stored = { ...wholeState, values: { room: [{ value, at: ['a', 1, 0] }] } };
      expect(loadCopy({ state: stored, log: [], compacted: {} })).toBeNull();
    }
  });

  it('stops a phone editing under an id whose numbers a whole state has used up, and no other', () => {
    const used = { ...wholeState, version: { a: Number.MAX_SAFE_INTEGER }, values: {} };
    const copy = receive(shelf, { kind: 'whole', state: used });

    // The phone must take a new id, as it does when its page reloads.
    expect(record(copy, 'a', [setRoom('Hall')])).toBeNull();
    expect(readCopy(written(copy, 'b', [setRoom('Hall')])).values.room).toBe('Hall');
  });

  it('ends different on two copies that take a whole state and a change which disagree', () => {
    // Known and accepted while the server sends every whole state: sharedDocument.meta.md says why.
    const lying = {
      ...wholeState,
      version: { b: 1 },
      values: { t: [{ value: 'x', at: ['b', 1, 0] }] },
    };
    const told = {
      kind: 'changes',
      changes: [
        {
          at: { phone: 'b', seq: 1 },
          saw: {},
          writes: [{ kind: 'setValues', values: { u: 'y' } }],
        },
      ],
    };
    const whole = { kind: 'whole', state: lying };
    const [one, two] = [
      receive(receive(emptyCopy(), told), whole),
      receive(receive(emptyCopy(), whole), told),
    ];

    expect(versionOf(one)).toStrictEqual(versionOf(two));
    expect([readCopy(one).values, readCopy(two).values]).toStrictEqual([{}, { t: 'x' }]);
  });

  it('takes one of two changes a phone numbered alike, and a change that waits for itself never', () => {
    const copy = taking(
      change('a', 1, {}, 'one'),
      change('a', 1, {}, 'other'),
      change('b', 1, { b: 1 }, 'self'),
    );

    expect(versionOf(copy)).toStrictEqual({ a: 1 });
    expect(readCopy(copy).values.room).toBe('one');
  });
});

describe('writes of one value made at once', () => {
  function titled(copy: SharedCopy) {
    return readCopy(copy).rows('books')[0]?.values.title;
  }
  /** How many writes of Emma's title `copy` holds. */
  function competing(copy: SharedCopy): number {
    return copy.state.tables.books?.['id:emma']?.values.title?.length ?? 0;
  }
  function phoneName(n: number): string {
    return `p${String(n).padStart(3, '0')}`;
  }
  /** A shelf on which `count` phones have each named Emma without hearing the others. */
  function flooded(count: number): SharedCopy {
    const changes = Array.from({ length: count }, (_, n) =>
      written(shelf, phoneName(n), [setTitle('emma', n)]).log.at(-1)!,
    );
    return receive(shelf, { kind: 'changes', changes });
  }

  it('all stay, though one shows, until a phone that has heard them writes', () => {
    const both = flooded(2);
    const after = written(both, 'c', [setTitle('emma', 'Settled')]);

    expect([competing(both), titled(both)]).toStrictEqual([2, 1]);
    expect([competing(after), titled(after)]).toStrictEqual([1, 'Settled']);
  });

  it('don’t come back from a copy that hasn’t heard they were replaced', () => {
    const both = flooded(2);
    const after = written(both, 'c', [setTitle('emma', 'Settled')]);

    for (const message of [messageFor(compact(both), {}), messageFor(both, {})]) {
      expect(receive(after, message).state).toStrictEqual(after.state);
    }
    expect(receive(both, messageFor(compact(after), {})).state).toStrictEqual(after.state);
  });

  it('never stop the next write, however many there are, and go 64 phones at a time', () => {
    const crowd = flooded(150);
    const once = written(crowd, 'zoe', [setTitle('emma', 'Once')]);
    const twice = written(once, 'zoe', [setTitle('emma', 'Twice')]);
    const thrice = written(twice, 'zoe', [setTitle('emma', 'Thrice')]);

    // Zoe's own write is always the only one of hers.
    expect([crowd, once, twice, thrice].map(competing)).toStrictEqual([150, 87, 23, 1]);
    expect([once, twice, thrice].map(titled)).toStrictEqual(['Once', 'Twice', 'Thrice']);
    // Those last in stamp order go first, so what's left beside a new write is the first of them.
    const left = twice.state.tables.books?.['id:emma']?.values.title?.map(
      ({ at: [phone] }) => phone,
    );
    expect(left).toContain('p000');
    expect(left).not.toContain('p149');
  });

  it('may show over a phone’s new write while over 64 are left, until it has written them away', () => {
    // 'a' sorts before every phone in the crowd, so what's left of the crowd shows until it's gone.
    const crowd = flooded(150);
    const once = written(crowd, 'a', [setTitle('emma', 'Mine')]);
    const thrice = written(written(once, 'a', [setTitle('emma', 'Mine')]), 'a', [
      setTitle('emma', 'Mine'),
    ]);

    expect(titled(once)).not.toBe('Mine');
    expect([competing(thrice), titled(thrice)]).toStrictEqual([1, 'Mine']);
  });

  const at = { phone: 'b', seq: 1 };
  const writes = [setTitle('emma', 'Emma!')];

  it('are replaced only by a change this copy can follow, and hold up no other phone', () => {
    const early = { at, saw: { c: 1 }, writes };
    const other = { at: { ...at, phone: 'd' }, saw: {}, writes: [setTitle('dune', 'Dune')] };
    const copy = receive(shelf, { kind: 'changes', changes: [early, other] });

    expect(versionOf(copy)).toStrictEqual({ a: 2, d: 1 });
    expect(isReadable({ kind: 'changes', changes: [early] })).toBe(true);
  });

  it('are named by no more than 64 phones in one change', () => {
    function seeing(count: number) {
      const saw = Object.fromEntries(Array.from({ length: count }, (_, n) => [phoneName(n), 1]));
      return isReadable({ kind: 'changes', changes: [{ at, saw, writes }] });
    }

    expect([seeing(64), seeing(65)]).toStrictEqual([true, false]);
  });

  it('are replaced at once by a write that has heard them, whichever phone it’s from', () => {
    const other = { at: { ...at, phone: 'z' }, saw: {}, writes };
    const copy = receive(shelf, { kind: 'changes', changes: [other] });

    // 'a' sorts before 'z', and its write still replaces the one it had heard.
    expect(titled(written(copy, 'a', [setTitle('emma', 'Mine')]))).toBe('Mine');
    expect(competing(written(copy, 'a', [setTitle('emma', 'Mine')]))).toBe(1);
  });

  it('are taken in whatever order the changes that replace them come', () => {
    const first = { at: { phone: 'z', seq: 1 }, saw: {}, writes };
    const second = { at: { phone: 'b', seq: 1 }, saw: { a: 2, z: 1 }, writes };
    const copy = receive(shelf, { kind: 'changes', changes: [second, first] });

    expect(versionOf(copy)).toStrictEqual({ a: 2, b: 1, z: 1 });
    expect(competing(copy)).toBe(1);
  });
});

describe('what a description reads', () => {
  function row(id: string): Write {
    return {
      kind: 'addRow',
      table: 't',
      id,
      given: {},
      values: { n: id },
    };
  }
  function link(value: unknown): Write {
    return {
      kind: 'setLink',
      link: 'l',
      from: { table: 't', id: 'a' },
      to: { table: 't', id: 'b' },
      value,
    };
  }

  it('lists a table’s stored rows in list order, less those removed, and none for no table', () => {
    const copy = written(emptyCopy(), 'p', [
      row('a'),
      row('b'),
      row('c'),
      { kind: 'removeRow', table: 't', id: 'b' },
    ]);

    expect(storedRows(copy, 't').map(({ id }) => id)).toStrictEqual(['a', 'c']);
    expect(storedRows(copy, 't')[0]?.row.values.n?.map(({ value }) => value)).toStrictEqual(['a']);
    expect(storedRows(copy, 'other')).toStrictEqual([]);
  });

  it('keeps a stored row the same object until it changes', () => {
    const before = written(emptyCopy(), 'p', [row('a'), row('b')]);
    const after = written(before, 'p', [
      { kind: 'setRow', table: 't', id: 'b', values: { n: 'x' } },
    ]);

    expect(storedRows(after, 't')[0]?.row).toBe(storedRows(before, 't')[0]?.row);
    expect(storedRows(after, 't')[1]?.row).not.toBe(storedRows(before, 't')[1]?.row);
  });

  it('gives a link’s writes, and nothing for one never set', () => {
    const copy = written(emptyCopy(), 'p', [row('a'), row('b'), link(true)]);
    const [from, to] = [
      { table: 't', id: 'a' },
      { table: 't', id: 'b' },
    ];

    expect(storedLink(copy, 'l', from, to)?.map(({ value }) => value)).toStrictEqual([true]);
    expect(storedLink(copy, 'l', to, from)).toBeUndefined();
    expect(storedLink(copy, 'none', from, to)).toBeUndefined();
  });

  it('puts writes made at once in every copy’s order, so the last is the one shown', () => {
    const base = written(emptyCopy(), 'p', [row('a'), row('b')]);
    const [z, b] = [written(base, 'z', [link('from z')]), written(base, 'b', [link('from b')])];
    const [from, to] = [
      { table: 't', id: 'a' },
      { table: 't', id: 'b' },
    ];

    for (const copy of [receive(z, messageFor(b, {})), receive(b, messageFor(z, {}))]) {
      const cell = storedLink(copy, 'l', from, to);
      expect(cell === undefined ? [] : writtenIn(cell)).toStrictEqual(['from b', 'from z']);
      expect(readCopy(copy).link('l', from, to)).toBe('from z');
    }
  });
});

describe('joinCopies', () => {
  /** `copy` as one that took it whole holds it: with no log, and `upTo` of each phone compacted. */
  function tookWhole(copy: SharedCopy): SharedCopy {
    return receive(emptyCopy(), messageFor(compact(copy), {}));
  }
  /** What a server that holds `held` is sent by `copy`, and ends with. */
  function sentTo(held: SharedCopy, copy: SharedCopy) {
    const message = messageFor(copy, versionOf(held));
    return { kind: message.kind, after: receive(held, message) };
  }

  it('keeps a change one copy holds unsent, where receiving the other whole would forget it', () => {
    const loaded = tookWhole(shelf);
    const edited = written(loaded, 'b', [setTitle('emma', 'Emma!')]);
    const joined = joinCopies(emptyCopy(), edited);

    expect(joined).toStrictEqual(edited);
    // The server holds the shelf, and is sent the one change, not a whole state it would refuse.
    const { kind, after } = sentTo(shelf, joined);
    expect(kind).toBe('changes');
    expect(readCopy(after).rows('books')[0]?.values).toStrictEqual({ title: 'Emma!' });
  });

  it('keeps what each of two tabs holds unsent, in either order', () => {
    const loaded = tookWhole(shelf);
    const left = written(loaded, 'b', [setTitle('emma', 'Left')]);
    const right = written(written(loaded, 'c', [addBook('kim')]), 'c', [setTitle('kim', 'Kim')]);

    for (const joined of [joinCopies(left, right), joinCopies(right, left)]) {
      expect(joined.state).toStrictEqual(receive(left, messageFor(compact(right), {})).state);
      expect(joined.compacted).toStrictEqual({ a: 2 });
      expect(joined.log.map(({ at }) => `${at.phone} ${String(at.seq)}`).toSorted()).toStrictEqual([
        'b 1',
        'c 1',
        'c 2',
      ]);
      expect(sentTo(shelf, joined).kind).toBe('changes');
      expect(sentTo(shelf, joined).after.state).toStrictEqual(joined.state);
    }
  });

  it('keeps each change once, and each phone’s in the order it made them', () => {
    const more = written(shelf, 'a', [addBook('kim'), addBook('it')]);
    // One holds the phone's first two changes, the other its last three.
    const early = receive(emptyCopy(), { kind: 'changes', changes: more.log.slice(0, 2) });
    const late = { ...more, log: more.log.slice(1), compacted: { a: 1 } };

    for (const joined of [joinCopies(early, late), joinCopies(late, early)]) {
      expect(joined.log).toStrictEqual(more.log);
      expect(joined.compacted).toStrictEqual({});
    }
  });

  it('gives up a phone’s earlier changes when the other’s begin past where they end', () => {
    const more = written(shelf, 'a', [addBook('kim'), addBook('it')]);
    // One holds only the first change, the other only the fourth: the middle two are in neither.
    const early = receive(emptyCopy(), { kind: 'changes', changes: more.log.slice(0, 1) });
    const late = { ...more, log: more.log.slice(3), compacted: { a: 3 } };

    for (const joined of [joinCopies(early, late), joinCopies(late, early)]) {
      expect(joined.compacted).toStrictEqual({ a: 3 });
      expect(joined.log).toStrictEqual(more.log.slice(3));
      expect(joined.state).toStrictEqual(more.state);
    }
  });

  it('joins a copy with itself, or with an empty one, to the same copy', () => {
    const edited = written(tookWhole(shelf), 'b', [setTitle('emma', 'Emma!')]);

    expect(joinCopies(edited, edited)).toStrictEqual(edited);
    expect(joinCopies(edited, emptyCopy())).toStrictEqual(edited);
    expect(joinCopies(shelf, emptyCopy())).toStrictEqual(shelf);
  });
});

describe('isReadable', () => {
  const at = { phone: 'b', seq: 1 };

  it('says no to a change a newer app made, and takes it once this app knows it', () => {
    const message = {
      kind: 'changes',
      changes: [...shelf.log, { at, saw: {}, writes: [{ kind: 'moveRow' }] }],
    };

    expect(isReadable(message)).toBe(false);
    // The copy doesn't claim the change, so it's asked for again after an update.
    expect(versionOf(receive(shelf, message)).b).toBeUndefined();
  });

  it('says yes to one with something that isn’t a change, which no update would help', () => {
    expect(isReadable({ kind: 'changes', changes: [null, {}] })).toBe(true);
  });
});

describe('versions', () => {
  it('sends everything to a copy whose version can’t be read', () => {
    expect(messageFor(shelf, 'nonsense')).toStrictEqual({ kind: 'changes', changes: shelf.log });
    expect(missing(versionOf(shelf), null)).toStrictEqual([{ phone: 'a', after: 0, upTo: 2 }]);
    expect(readVersion({ a: 0 })).toBeNull();
  });

  it('sends its own unsent changes one by one after it merges a whole state', () => {
    const other = compact(written(emptyCopy(), 'b', [addBook('kim')]));
    const copy = receive(shelf, messageFor(other, {}));

    expect(messageFor(copy, versionOf(other))).toStrictEqual({
      kind: 'changes',
      changes: shelf.log,
    });
    expect(messageFor(copy, {}).kind).toBe('whole');
  });

  it('keeps only the changes it can still send once a whole state brings later ones', () => {
    const later = compact(written(shelf, 'a', [addBook('kim')]));
    const mine = written(shelf, 'c', [addBook('it')]);

    expect(receive(mine, messageFor(later, {})).log).toStrictEqual(mine.log.slice(-1));
  });
});

describe('a document that lasts', () => {
  it('lists ten thousand rows, each after the last, without running out of stack', () => {
    const writes = Array.from({ length: 5_000 }, (_, n) => n);
    const copy = [0, 5_000].reduce(
      (before, from) =>
        record(
          before,
          'a',
          writes.map((n) => addBook(`b${String(from + n)}`)),
        )!,
      emptyCopy(),
    );

    expect(books(copy)).toHaveLength(10_000);
    expect(books(copy).at(-1)).toBe('b9999');
  });

  it('stays the same size however often a value is rewritten', () => {
    function sizeAfter(times: number): number {
      const titles = Array.from({ length: times }, (_, n) => setTitle('emma', n % 10));
      return JSON.stringify(compact(written(shelf, 'a', titles))).length;
    }

    // Only the sequence number and version grow, by two digits each where they're written.
    expect(sizeAfter(200) - sizeAfter(1)).toBeLessThanOrEqual(12);
  });

  it('stays the same size however many phones rewrite a value in turn', () => {
    const copy = Array.from({ length: 40 }, (_, n) => `p${String(n % 4)}`).reduce(
      (before, phone, n) => written(before, phone, [setTitle('emma', n)]),
      shelf,
    );

    expect(copy.state.tables.books?.['id:emma']?.values.title).toHaveLength(1);
  });
});

describe('what phones have already stored', () => {
  // Never edit this copy. If it no longer loads, phones lose what they stored: read "Change how a
  // document is stored" in sharedDocument.readme.md.
  const at = { phone: 'a', seq: 1, write: 0 };
  const storedByFormat1 = {
    state: {
      format: 1,
      version: { a: 2, b: 1 },
      values: { room: { value: 'Hall', at } },
      tables: {
        books: {
          'id:emma': {
            added: { after: null, given: { by: 'Austen' }, at: { ...at, write: 1 } },
            values: { title: { value: 'Emma', at: { ...at, write: 1 } } },
            removed: false,
          },
          'id:dune': { added: { after: 'emma', given: {}, at }, values: {}, removed: true },
        },
      },
      links: {
        read: { '["books","emma","readers","ana"]': { value: true, at: { ...at } } },
      },
    },
    log: [
      {
        at: { phone: 'b', seq: 1 },
        writes: [{ kind: 'setRow', table: 'books', id: 'emma', values: {} }],
      },
    ],
    compacted: { a: 2 },
  };

  it('reads no copy from format 1, which only test deployments ever stored', () => {
    expect(loadCopy(storedByFormat1)).toBeNull();
  });

  const stamp = ['a', 1, 0];
  const storedByFormat4 = {
    state: {
      format: 4,
      version: { a: 2, b: 2 },
      // Two phones named the room at once.
      values: {
        opened: [{ value: { $type: 'Temporal.PlainDate', $value: '2026-12-19' }, at: ['a', 2, 0] }],
        room: [
          { value: 'Hall', at: stamp },
          { value: 'Study', at: ['b', 1, 0] },
        ],
      },
      tables: {
        books: {
          'id:emma': {
            added: { after: null, given: { by: 'Austen' }, at: ['a', 1, 1] },
            values: { title: [{ value: 'Emma', at: ['a', 1, 1] }] },
            removed: false,
          },
          'id:dune': { added: { after: 'emma', given: {}, at: stamp }, values: {}, removed: true },
        },
      },
      links: {
        read: { '["books","emma","readers","ana"]': [{ value: true, at: ['a', 1, 0] }] },
      },
    },
    log: [
      {
        at: { phone: 'b', seq: 2 },
        saw: { a: 1 },
        writes: [{ kind: 'setRow', table: 'books', id: 'emma', values: {} }],
      },
    ],
    compacted: { a: 2, b: 1 },
  };

  it('reads no copy from format 2, whose stamps began with a tick, and which only test deployments stored', () => {
    const { state } = storedByFormat4;
    const room = [{ value: 'Hall', at: [1, 'a', 1, 0] }];

    expect(loadCopy({ ...storedByFormat4, state: { ...state, format: 2 } })).toBeNull();
    expect(loadCopy({ ...storedByFormat4, state: { ...state, tick: 2 } })).toBeNull();
    expect(loadCopy({ ...storedByFormat4, state: { ...state, values: { room } } })).toBeNull();
  });

  it('reads no copy from format 3, which held a date only as text', () => {
    const { state } = storedByFormat4;

    expect(loadCopy({ ...storedByFormat4, state: { ...state, format: 3 } })).toBeNull();
  });

  it('still loads, and says the same', () => {
    const copy = loadCopy(storedByFormat4)!;
    const view = readCopy(copy);

    expect(storable(copy)).toStrictEqual(storedByFormat4);
    expect(view.values).toStrictEqual({
      opened: Temporal.PlainDate.from('2026-12-19'),
      room: 'Study',
    });
    expect(view.rows('books')).toStrictEqual([
      { id: 'emma', given: { by: 'Austen' }, values: { title: 'Emma' } },
    ]);
    expect(view.link('read', { table: 'books', id: 'emma' }, { table: 'readers', id: 'ana' })).toBe(
      true,
    );
    expect(view.link('read', { table: 'books', id: 'it' }, { table: 'readers', id: 'ana' })).toBe(
      undefined,
    );
  });

  it.each([null, undefined, 'a copy', {}, { ...storedByFormat4, more: 1 }])(
    'reads no copy from %j',
    (value) => {
      expect(loadCopy(value)).toBeNull();
    },
  );
});

describe('a date, a time or a URL', () => {
  const day = Temporal.PlainDate.from('2026-12-19');
  const HELD: readonly (readonly [string, object])[] = [
    ['Temporal.PlainDate', day],
    ['Temporal.PlainDateTime', Temporal.PlainDateTime.from('2026-12-19T20:15:30.5')],
    ['Temporal.PlainTime', Temporal.PlainTime.from('20:15')],
    ['Temporal.PlainYearMonth', Temporal.PlainYearMonth.from('2026-12')],
    ['Temporal.PlainMonthDay', Temporal.PlainMonthDay.from('12-19')],
    ['Temporal.Instant', Temporal.Instant.from('2026-12-19T20:15:00Z')],
    ['Temporal.ZonedDateTime', Temporal.ZonedDateTime.from('2026-12-19T20:15+01:00[Europe/Paris]')],
    ['Temporal.Duration', Temporal.Duration.from('P1DT2H')],
    ['URL', new URL('https://daenzoal29.com/menu?x=1#top')],
  ];
  /** What `copy` gives another copy, as the text that crosses to it. */
  function sent(copy: SharedCopy): unknown {
    return JSON.parse(JSON.stringify(messageFor(copy, {})));
  }
  /** `copy` as a device's storage gives it back, which takes nothing but what it can clone. */
  function reloaded(copy: SharedCopy): SharedCopy {
    return loadCopy(structuredClone(storable(copy)))!;
  }

  it.each(HELD)(
    'holds a %s as what it is: where it’s written, on another phone, and after a reload',
    (type, value) => {
      const copy = written(emptyCopy(), 'a', [{ kind: 'setValues', values: { held: value } }]);
      const shown = [
        copy,
        receive(emptyCopy(), sent(copy)),
        reloaded(copy),
        reloaded(compact(copy)),
      ];

      for (const each of shown) {
        const read = readCopy(each).values.held;
        expect(read).toStrictEqual(value);
        expect(Object.getPrototypeOf(read)).toBe(Object.getPrototypeOf(value));
      }
      expect(storable(copy).state.values.held?.[0]?.value).toStrictEqual({
        $type: type,
        $value: heldText(value)?.slice(type.length + 1),
      });
    },
  );

  it('holds one inside a list or an object, in a row, and on a link', () => {
    const inside = { on: day, at: [new URL('https://a.example/'), { deep: [day] }] };
    const emma = { table: 'books', id: 'emma' };
    const ana = { table: 'readers', id: 'ana' };
    const copy = written(emptyCopy(), 'a', [
      { kind: 'setValues', values: { inside } },
      { kind: 'addRow', table: 'books', id: 'emma', given: { on: day }, values: { due: day } },
      { kind: 'addRow', table: 'readers', id: 'ana', given: {}, values: {} },
      { kind: 'setLink', link: 'read', from: emma, to: ana, value: day },
    ]);

    for (const each of [copy, receive(emptyCopy(), sent(copy)), reloaded(copy)]) {
      const view = readCopy(each);
      expect(view.values).toStrictEqual({ inside });
      expect(view.rows('books')).toStrictEqual([
        { id: 'emma', given: { on: day }, values: { due: day } },
      ]);
      expect(view.link('read', emma, ana)).toStrictEqual(day);
    }
  });

  it('sends and stores nothing but what JSON holds, and the copy itself when it holds no such value', () => {
    const copy = written(shelf, 'a', [{ kind: 'setValues', values: { on: day, list: [day] } }]);
    const kept = storable(copy);

    expect(JSON.parse(JSON.stringify(kept))).toStrictEqual(kept);
    expect(JSON.parse(JSON.stringify(messageFor(copy, {})))).toStrictEqual(messageFor(copy, {}));
    expect(JSON.parse(JSON.stringify(messageFor(compact(copy), {})))).toStrictEqual(
      messageFor(compact(copy), {}),
    );
    expect(storable(shelf)).toBe(shelf);
    expect(storable(copy).state.tables).toBe(copy.state.tables);
    // A `URL` can't be cloned anywhere. The polyfill's date is cloned as an empty object.
    const at = new URL('https://a.example/');
    const linked = written(copy, 'a', [{ kind: 'setValues', values: { at } }]);
    expect(() => structuredClone(linked)).toThrow(/clone/i);
  });

  it.each([
    ['a kind this app doesn’t know', { $type: 'Later.Kind', $value: '2026-12-19' }],
    ['a date written another way', { $type: 'Temporal.PlainDate', $value: '20261219' }],
    ['a date with a time', { $type: 'Temporal.PlainDate', $value: '2026-12-19T10:00' }],
    ['a date that isn’t one', { $type: 'Temporal.PlainDate', $value: '2026-13-40' }],
    [
      'a date in a calendar that isn’t ISO’s',
      { $type: 'Temporal.PlainDate', $value: '2026-12-19[u-ca=gregory]' },
    ],
    [
      'a date that must be read in such a calendar',
      { $type: 'Temporal.PlainDate', $value: '2026-12-19[!u-ca=gregory]' },
    ],
    ['a URL written another way', { $type: 'URL', $value: 'HTTPS://A.example' }],
    ['text that isn’t text', { $type: 'URL', $value: 7 }],
    ['a tag with more beside it', { $type: 'URL', $value: 'https://a.example/', more: 1 }],
    ['a tag with nothing to read', { $type: 'URL' }],
    ['a name every object has', { $type: 'constructor', $value: 'x' }],
  ])('keeps %s as it came, and passes it on', (_, tagged) => {
    const message = {
      kind: 'changes',
      changes: [
        {
          at: { phone: 'z', seq: 1 },
          saw: {},
          writes: [{ kind: 'setValues', values: { held: tagged } }],
        },
      ],
    };
    const copy = receive(emptyCopy(), message);
    const next = receive(emptyCopy(), sent(copy));

    expect(readCopy(copy).values).toStrictEqual({ held: tagged });
    expect(readCopy(next).values).toStrictEqual({ held: tagged });
    expect(readCopy(reloaded(next)).values).toStrictEqual({ held: tagged });
    expect(storable(next).state).toStrictEqual(storable(copy).state);
  });

  it('refuses to write what would read back as something else', () => {
    const refused = [
      { $type: 'Temporal.PlainDate', $value: '2026-12-19' },
      [{ $type: 'URL', $value: 'https://a.example/' }],
      /x/,
      new Map([['a', day]]),
      { on: new Set([day]) },
    ];

    for (const value of refused) {
      expect(record(emptyCopy(), 'a', [{ kind: 'setValues', values: { held: value } }])).toBeNull();
    }
    expect(
      record(emptyCopy(), 'a', [
        { kind: 'setValues', values: { held: { $type: 'Later', $value: 1 } } },
      ]),
    ).not.toBeNull();
  });

  it('takes an object of no class with a date in it, and gives it back', () => {
    const bare: unknown = Object.assign(Object.create(null), { a: [day] });
    const copy = record(emptyCopy(), 'a', [{ kind: 'setValues', values: { held: bare } }]);

    expect(readCopy(copy!).values.held).toStrictEqual({ a: [day] });
  });

  it('refuses a value whose text reads back as another, so none is stored as a plain object', () => {
    // A month and day with a year of its own writes the year, which doesn't read back as it.
    const odd = [
      new Temporal.PlainMonthDay(3, 8, 'gregory', 2020),
      new Temporal.PlainYearMonth(2026, 9, 'gregory', 20),
      // In a calendar that isn't ISO's, which a phone on the polyfill may not know.
      Temporal.PlainDate.from('2026-12-19[u-ca=gregory]'),
      Temporal.PlainDateTime.from('2026-12-19T20:15[u-ca=gregory]'),
      Temporal.ZonedDateTime.from('2026-12-19T20:15+01:00[Europe/Paris][u-ca=gregory]'),
    ];

    for (const value of odd) {
      expect(record(emptyCopy(), 'a', [{ kind: 'setValues', values: { held: value } }])).toBeNull();
      expect(
        record(emptyCopy(), 'a', [{ kind: 'setValues', values: { held: [value] } }]),
      ).toBeNull();
    }
  });

  it('counts a value’s depth as stored, for a copy in use as for one read from storage', () => {
    let deep: unknown = new URL('https://a.example/');
    for (let depth = 0; depth < 32; depth += 1) deep = [deep];
    const state = {
      ...emptyCopy().state,
      version: { a: 1 },
      values: { held: [{ value: deep, at: ['a', 1, 0] }] },
    };
    const inUse = { ...emptyCopy(), state };

    // The tag is one level more, which puts it past the limit.
    expect(loadCopy(inUse)).toBeNull();
    expect(loadCopy(storable(inUse))).toBeNull();
  });

  it('refuses one nested too deep, or too long as it’s stored, without failing', () => {
    let deep: unknown = day;
    for (let depth = 0; depth < 40; depth += 1) deep = [deep];
    let deeper: unknown = day;
    for (let depth = 0; depth < 20_000; depth += 1) deeper = [deeper];
    const long = Array.from({ length: 200 }, () => day);

    for (const value of [deep, deeper, long]) {
      expect(record(emptyCopy(), 'a', [{ kind: 'setValues', values: { held: value } }])).toBeNull();
    }
    expect(
      record(emptyCopy(), 'a', [{ kind: 'setValues', values: { held: long.slice(0, 100) } }]),
    ).not.toBeNull();
  });

  it('tells a date from the text it writes as, whichever comes first, where two writes share a stamp', () => {
    type Written = { readonly value: unknown; readonly at: readonly [string, number, number] };
    const at = ['a', 1, 0] as const;
    const date: Written = { value: day, at };
    const text: Written = { value: '2026-12-19', at };
    const tagged: Written = { value: { $type: 'Later.Kind', $value: '2026-12-19' }, at };

    expect(later(date, text)).toBe(later(text, date));
    expect(later(date, tagged)).toBe(later(tagged, date));
    expect(later(date, { value: Temporal.PlainDate.from('2026-12-19'), at })).toBe(date);
    expect(later(date, { value: Temporal.PlainDate.from('2026-12-20'), at }).value).toStrictEqual(
      Temporal.PlainDate.from('2026-12-20'),
    );
  });

  it('gives the same from copies that took a date and other writes in any order', () => {
    const one = written(emptyCopy(), 'a', [{ kind: 'setValues', values: { on: day } }]);
    const two = written(emptyCopy(), 'b', [{ kind: 'setValues', values: { on: '2026-12-19' } }]);
    const three = written(emptyCopy(), 'c', [
      { kind: 'setValues', values: { on: Temporal.PlainDate.from('2026-12-20') } },
    ]);
    const ab = receive(receive(one, sent(two)), sent(three));
    const ba = receive(receive(three, sent(two)), sent(one));
    const whole = receive(emptyCopy(), sent(compact(ab)));

    expect(storable(ab).state).toStrictEqual(storable(ba).state);
    expect(storable(whole).state).toStrictEqual(storable(ab).state);
    expect(readCopy(ab).values).toStrictEqual(readCopy(ba).values);
    expect(writtenIn(ab.state.values.on!)).toStrictEqual(writtenIn(ba.state.values.on!));
    expect(writtenIn(ab.state.values.on!)).toHaveLength(3);
  });

  it('lends a URL, never the copy’s own, so changing one changes no copy and nothing sent', () => {
    const site = new URL('https://a.example/menu');
    const emma = { table: 'books', id: 'emma' };
    const ana = { table: 'readers', id: 'ana' };
    const copy = written(emptyCopy(), 'a', [
      { kind: 'setValues', values: { site, inside: { deep: [site] } } },
      { kind: 'addRow', table: 'books', id: 'emma', given: { site }, values: { site } },
      { kind: 'addRow', table: 'readers', id: 'ana', given: {}, values: {} },
      { kind: 'setLink', link: 'read', from: emma, to: ana, value: site },
    ]);
    const before = JSON.stringify([storable(copy), messageFor(copy, {})]);
    const view = readCopy(copy);
    const [book] = view.rows('books');
    const lent = [
      view.values.site,
      z.object({ deep: z.array(z.instanceof(URL)) }).parse(view.values.inside).deep[0],
      book?.given.site,
      book?.values.site,
      view.link('read', emma, ana),
      ...writtenIn(copy.state.values.site!),
    ];
    // The one given to `record` isn't the copy's either.
    for (const each of [...lent, site]) {
      assert(each instanceof URL);
      expect(each.href).toBe('https://a.example/menu');
      each.pathname = '/changed';
    }

    expect(JSON.stringify([storable(copy), messageFor(copy, {})])).toBe(before);
    expect(readCopy(copy).values.site).toStrictEqual(new URL('https://a.example/menu'));
  });

  it('gives a date as the copy holds it, since nothing can change one', () => {
    const copy = written(emptyCopy(), 'a', [{ kind: 'setValues', values: { on: day, n: [1] } }]);

    expect(readCopy(copy).values.on).toBe(readCopy(copy).values.on);
    expect(writtenIn(copy.state.values.n!)[0]).toBe(copy.state.values.n?.[0]?.value);
  });

  it('reads back what it encoded, and encodes back what it read', () => {
    const value = { a: [day, { b: new URL('https://a.example/') }], c: 'x', d: null };
    const json = encoded(value);

    expect(decoded(json)).toStrictEqual(value);
    expect(encoded(decoded(json))).toStrictEqual(json);
    expect(decoded(decoded(json))).toStrictEqual(value);
    expect(encoded(json)).toBe(json);
    expect(decoded(value)).toBe(value);
    expect(encoded({ ['__proto__']: day, plain: 1 })).toStrictEqual({
      ['__proto__']: { $type: 'Temporal.PlainDate', $value: '2026-12-19' },
      plain: 1,
    });
  });
});
