import { describe, expect, it } from 'vitest';

import { compareOwn, compareStamps, writeKey } from './_shared-document/stamp';
import {
  type SharedCopy,
  type Write,
  compact,
  emptyCopy,
  isReadable,
  loadCopy,
  messageFor,
  missing,
  readCopy,
  readVersion,
  receive,
  record,
  versionOf,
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
  const at = { tick: 5, phone: 'b', seq: 1 };
  const good = { at, saw: {}, writes: [setTitle('emma', 'Emma!')] };

  it.each([
    ['nothing', null],
    ['text', 'a change'],
    ['no stamp', { writes: good.writes }],
    ['no word of what it replaces', { at, writes: good.writes }],
    ['a tick past the highest', { ...good, at: { ...at, tick: 2 ** 53 } }],
    ['a phone that isn’t one', { ...good, at: { ...at, phone: '__proto__' } }],
    ['a kind of write it doesn’t know', { at, saw: {}, writes: [{ kind: 'moveRow', id: 'emma' }] }],
    [
      'a field it doesn’t know',
      { at, saw: {}, writes: [{ ...setTitle('emma', 'x'), locale: 'fr' }] },
    ],
  ])('takes the rest of a message that has %s in place of a change', (_what, bad) => {
    const next = {
      at: { tick: 6, phone: 'c', seq: 1 },
      saw: {},
      writes: [setTitle('dune', 'Dune')],
    };
    const copy = receive(shelf, { kind: 'changes', changes: [bad, next] });

    expect(versionOf(copy)).toStrictEqual({ a: 2, c: 1 });
    expect(copy.log.at(-1)).toStrictEqual(next);
  });

  it('waits for a phone’s earlier changes, and takes both once they come', () => {
    const second = { ...good, at: { ...at, tick: 6, seq: 2 } };
    const early = receive(shelf, { kind: 'changes', changes: [second] });

    expect(early).toBe(shelf);
    expect(versionOf(receive(early, { kind: 'changes', changes: [good, second] })).b).toBe(2);
  });

  it('keeps a write that comes before the row it’s about, and shows it once the row does', () => {
    const [add, , title] = written(shelf, 'a', [setTitle('emma', 'Emma!')]).log;
    const early = { at: { tick: 9, phone: 'b', seq: 1 }, saw: {}, writes: title!.writes };
    const copy = receive(emptyCopy(), { kind: 'changes', changes: [early] });

    expect(books(copy)).toStrictEqual([]);
    expect(
      readCopy(receive(copy, { kind: 'changes', changes: [add] })).rows('books')[0]?.values,
    ).toStrictEqual({ title: 'Emma!' });
  });

  it('keeps a row as it was first added, whichever add comes first', () => {
    function adding(phone: string, tick: number) {
      const row = { ...addBook('kim'), given: { by: phone }, after: null };
      return { at: { tick, phone, seq: 1 }, saw: {}, writes: [row] };
    }
    const adds = [adding('early', 1), adding('late', 2)];

    for (const changes of [adds, adds.toReversed()]) {
      const copy = receive(emptyCopy(), { kind: 'changes', changes });
      expect(readCopy(copy).rows('books')[0]?.given).toStrictEqual({ by: 'early' });
    }
  });

  it('changes nothing when a whole state isn’t one this app can read', () => {
    const { state } = shelf;
    const messages = [
      { kind: 'whole', state: { ...state, format: 3 } },
      { kind: 'whole', state: { ...state, more: {} } },
      { kind: 'whole', state: { ...state, version: { a: 2 ** 53 } } },
      ...['not a link', '[ "books","emma","books","dune"]', '["books","emma"]'].map((key) => ({
        kind: 'whole',
        state: { ...state, links: { read: { [key]: [{ value: 1, at: [5, 'b', 1, 0] }] } } },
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

  it('lets every phone write after one stamps a change at the highest tick', () => {
    const highest = { ...good, at: { ...at, tick: Number.MAX_SAFE_INTEGER } };
    const copy = receive(shelf, { kind: 'changes', changes: [highest] });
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
      at: { tick: 1, phone: '0', seq: 1 },
      saw: {},
      writes: [{ ...addBook('emma'), after: 'dune' }],
    };

    expect(books(receive(shelf, { kind: 'changes', changes: [ring] })).toSorted()).toStrictEqual([
      'dune',
      'emma',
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
    tick: number,
    phone: string,
    seq: number,
    saw: Readonly<Record<string, number>>,
    room: unknown,
  ) {
    return { at: { tick, phone, seq }, saw, writes: [setRoom(room)] };
  }
  function taking(...changes: readonly object[]): SharedCopy {
    return changes.reduce<SharedCopy>(
      (copy, each) => receive(copy, { kind: 'changes', changes: [each] }),
      emptyCopy(),
    );
  }
  const wholeState = { format: 2, version: { a: 1 }, tick: 5, tables: {}, links: {} };

  it('leaves copies the same when a phone’s ticks fall, whichever change another phone saw', () => {
    const first = change(100, 'a', 1, {}, 'first');
    const second = change(50, 'a', 2, {}, 'second');
    const between = change(10, 'b', 1, { a: 1 }, 'between');
    const [one, two] = [taking(first, between, second), taking(first, second, between)];

    expect(one.state).toStrictEqual(two.state);
    // The phone's own later change stays, though its tick is lower. The latest tick shows.
    expect(one.state.values.room?.map(({ value }) => value)).toStrictEqual(['between', 'second']);
    expect(readCopy(one).values.room).toBe('second');
  });

  it('keeps the later of two writes of one value in one change', () => {
    const copy = taking({
      ...change(1, 'a', 1, {}, 'one'),
      writes: [setRoom('one'), setRoom('two')],
    });

    expect(copy.state.values.room).toStrictEqual([{ value: 'two', at: [1, 'a', 1, 1] }]);
  });

  it.each<readonly [string, object]>([
    [
      'a write from a change its version doesn’t count',
      { room: [{ value: 'x', at: [5, 'z', 9, 0] }] },
    ],
    [
      'a write numbered past what its version counts',
      { room: [{ value: 'x', at: [5, 'a', 2, 0] }] },
    ],
    ['a write stamped past its tick', { room: [{ value: 'x', at: [6, 'a', 1, 0] }] }],
    [
      'two writes by one phone',
      {
        room: [
          { value: 'x', at: [1, 'a', 1, 0] },
          { value: 'y', at: [2, 'a', 1, 1] },
        ],
      },
    ],
  ])('takes nothing from a whole state with %s', (_what, values) => {
    const message = { kind: 'whole', state: { ...wholeState, values } };

    expect(isReadable(message)).toBe(false);
    expect(receive(shelf, message)).toBe(shelf);
    expect(loadCopy({ state: message.state, log: [], compacted: {} })).toBeNull();
  });

  it('takes nothing from a whole state whose writes aren’t earliest first, or whose row was added by a change it doesn’t count', () => {
    const [early, late] = [
      { value: 'x', at: [1, 'a', 1, 0] },
      { value: 'y', at: [2, 'b', 1, 0] },
    ];
    const version = { a: 1, b: 1 };
    const sorted = { ...wholeState, version, values: { room: [early, late] } };
    const unsorted = { ...wholeState, version, values: { room: [late, early] } };
    const row = {
      added: { after: null, given: {}, at: [1, 'z', 1, 0] },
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
    const deep = { at: { tick: 9, phone: 'z', seq: 1 }, saw: {}, writes: [setRoom(nested(4_900))] };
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

  it('tells a phone’s writes apart, and in order, by change and place, never by tick', () => {
    expect(writeKey([9, 'a', 2, 1])).toBe(writeKey([1, 'a', 2, 1]));
    expect(
      new Set(
        [
          [1, 'a', 2, 1],
          [1, 'b', 2, 1],
          [1, 'a', 3, 1],
          [1, 'a', 2, 0],
        ].map((at) => writeKey(at as never)),
      ).size,
    ).toBe(4);
    expect(compareOwn([1, 'a', 2, 0], [9, 'a', 1, 5])).toBeGreaterThan(0);
    expect(compareOwn([9, 'a', 1, 5], [1, 'a', 2, 0])).toBeLessThan(0);
    expect(compareOwn([1, 'a', 2, 0], [1, 'a', 2, 1])).toBeLessThan(0);
    expect(compareOwn([1, 'a', 2, 3], [1, 'a', 2, 1])).toBeGreaterThan(0);
    expect(compareOwn([1, 'a', 2, 1], [5, 'a', 2, 1])).toBe(0);
    // Stamps go by tick, then phone, then change, then place.
    expect(compareStamps([1, 'a', 2, 0], [1, 'a', 1, 5])).toBeGreaterThan(0);
    expect(compareStamps([1, 'a', 1, 0], [1, 'a', 2, 5])).toBeLessThan(0);
    expect(compareStamps([1, 'a', 2, 0], [1, 'a', 2, 5])).toBeLessThan(0);
  });

  it('merges thousands of writes of one value, from as many phones, in well under a second', () => {
    const changes = Array.from({ length: 6_000 }, (_, n) => change(1, `p${String(n)}`, 1, {}, n));
    const started = performance.now();
    const flooded = receive(emptyCopy(), { kind: 'changes', changes });
    const merged = receive(flooded, messageFor(compact(flooded), {}));
    const after = written(merged, 'z', [setRoom('Mine')]);
    const took = performance.now() - started;

    expect(flooded.state.values.room).toHaveLength(6_000);
    expect(readCopy(after).values.room).toBe('Mine');
    // It took over 20 s when each write was compared with every other.
    expect(took).toBeLessThan(2_000);
  });

  it('takes thousands of changes that each wait for the one after, in well under a second', () => {
    const count = 6_000;
    const changes = Array.from({ length: count }, (_, n) =>
      change(1, `p${String(n)}`, 1, n + 1 < count ? { [`p${String(n + 1)}`]: 1 } : {}, n),
    );
    const started = performance.now();
    const copy = receive(emptyCopy(), { kind: 'changes', changes });

    expect(Object.keys(versionOf(copy))).toHaveLength(count);
    expect(copy.state.values.room).toStrictEqual([{ value: 0, at: [1, 'p0', 1, 0] }]);
    expect(performance.now() - started).toBeLessThan(2_000);
  });

  it('takes thousands of changes that all wait for the last, in well under a second', () => {
    const count = 6_000;
    const changes = Array.from({ length: count }, (_, n) =>
      change(1, `p${String(n)}`, 1, n + 1 < count ? { [`p${String(count - 1)}`]: 1 } : {}, n),
    );
    const started = performance.now();
    const copy = receive(emptyCopy(), { kind: 'changes', changes });

    expect(Object.keys(versionOf(copy))).toHaveLength(count);
    expect(performance.now() - started).toBeLessThan(2_000);
  });

  it('takes changes in the order they came, but for those that had to wait', () => {
    const [a1, a2, b1, c1] = [
      change(1, 'a', 1, {}, 'a1'),
      change(2, 'a', 2, { c: 1 }, 'a2'),
      change(3, 'b', 1, {}, 'b1'),
      change(4, 'c', 1, {}, 'c1'),
    ];
    const copy = receive(emptyCopy(), { kind: 'changes', changes: [b1, a2, a1, c1, a1] });

    expect(copy.log).toStrictEqual([b1, a1, c1, a2]);
  });

  it('takes a hundred thousand changes that all wait for one, without running out of stack', () => {
    const waiting = Array.from({ length: 130_000 }, (_, n) =>
      change(1, `p${String(n)}`, 1, { a: 1 }, 0),
    );
    const copy = receive(emptyCopy(), {
      kind: 'changes',
      changes: [...waiting, change(1, 'a', 1, {}, 0)],
    });

    expect(Object.keys(versionOf(copy))).toHaveLength(130_001);
  }, 120_000);

  it('gives null, and doesn’t throw, for a value JSON can’t hold, written or loaded', () => {
    expect(record(shelf, 'a', [setRoom(undefined)])).toBeNull();
    expect(
      record(shelf, 'a', [{ kind: 'setRow', table: 'books', id: 'emma', values: {} }]),
    ).toBeNull();
    for (const value of [BigInt(10), () => 1, Symbol('s')]) {
      expect(record(shelf, 'a', [setRoom(value)])).toBeNull();
      const stored = { ...wholeState, values: { room: [{ value, at: [1, 'a', 1, 0] }] } };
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
      values: { t: [{ value: 'x', at: [1, 'b', 1, 0] }] },
    };
    const told = {
      kind: 'changes',
      changes: [
        {
          at: { tick: 1, phone: 'b', seq: 1 },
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
      change(1, 'a', 1, {}, 'one'),
      change(2, 'a', 1, {}, 'other'),
      change(3, 'b', 1, { b: 1 }, 'self'),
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
    // The latest go first, so what's left beside a new write is the oldest.
    const left = twice.state.tables.books?.['id:emma']?.values.title?.map(
      ({ at: [, phone] }) => phone,
    );
    expect(left).toContain('p000');
    expect(left).not.toContain('p149');
  });

  const at = { tick: 9, phone: 'b', seq: 1 };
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

  it('leave a write that has heard one at the highest tick to replace it at once', () => {
    const highest = { at: { ...at, tick: Number.MAX_SAFE_INTEGER, phone: 'z' }, saw: {}, writes };
    const copy = receive(shelf, { kind: 'changes', changes: [highest] });

    expect(titled(written(copy, 'a', [setTitle('emma', 'Mine')]))).toBe('Mine');
  });

  it('are taken however the changes that replace them are stamped', () => {
    const tick = Number.MAX_SAFE_INTEGER;
    const first = { at: { tick, phone: 'z', seq: 1 }, saw: {}, writes };
    const second = { at: { tick, phone: 'b', seq: 1 }, saw: { a: 2, z: 1 }, writes };
    const copy = receive(shelf, { kind: 'changes', changes: [second, first] });

    expect(versionOf(copy)).toStrictEqual({ a: 2, b: 1, z: 1 });
    expect(competing(copy)).toBe(1);
  });
});

describe('isReadable', () => {
  const at = { tick: 5, phone: 'b', seq: 1 };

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

    // Only the tick, sequence number and version grow, by two digits each where they're written.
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
  const at = { tick: 1, phone: 'a', seq: 1, write: 0 };
  const storedByFormat1 = {
    state: {
      format: 1,
      version: { a: 2, b: 1 },
      tick: 3,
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
        read: { '["books","emma","readers","ana"]': { value: true, at: { ...at, tick: 2 } } },
      },
    },
    log: [
      {
        at: { tick: 3, phone: 'b', seq: 1 },
        writes: [{ kind: 'setRow', table: 'books', id: 'emma', values: {} }],
      },
    ],
    compacted: { a: 2 },
  };

  it('reads no copy from format 1, which only test deployments ever stored', () => {
    expect(loadCopy(storedByFormat1)).toBeNull();
  });

  const stamp = [1, 'a', 1, 0];
  const storedByFormat2 = {
    state: {
      format: 2,
      version: { a: 2, b: 2 },
      tick: 3,
      // Two phones named the room at once.
      values: {
        room: [
          { value: 'Hall', at: stamp },
          { value: 'Study', at: [2, 'b', 1, 0] },
        ],
      },
      tables: {
        books: {
          'id:emma': {
            added: { after: null, given: { by: 'Austen' }, at: [1, 'a', 1, 1] },
            values: { title: [{ value: 'Emma', at: [1, 'a', 1, 1] }] },
            removed: false,
          },
          'id:dune': { added: { after: 'emma', given: {}, at: stamp }, values: {}, removed: true },
        },
      },
      links: {
        read: { '["books","emma","readers","ana"]': [{ value: true, at: [2, 'a', 1, 0] }] },
      },
    },
    log: [
      {
        at: { tick: 3, phone: 'b', seq: 2 },
        saw: { a: 1 },
        writes: [{ kind: 'setRow', table: 'books', id: 'emma', values: {} }],
      },
    ],
    compacted: { a: 2, b: 1 },
  };

  it('still loads, and says the same', () => {
    const copy = loadCopy(storedByFormat2)!;
    const view = readCopy(copy);

    expect(copy).toStrictEqual(storedByFormat2);
    expect(view.values).toStrictEqual({ room: 'Study' });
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

  it.each([null, undefined, 'a copy', {}, { ...storedByFormat2, more: 1 }])(
    'reads no copy from %j',
    (value) => {
      expect(loadCopy(value)).toBeNull();
    },
  );
});
