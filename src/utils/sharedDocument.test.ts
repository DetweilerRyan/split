import { describe, expect, it } from 'vitest';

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
  const good = { at, writes: [setTitle('emma', 'Emma!')] };

  it.each([
    ['nothing', null],
    ['text', 'a change'],
    ['no stamp', { writes: good.writes }],
    ['a tick past the highest', { ...good, at: { ...at, tick: 2 ** 53 } }],
    ['a phone that isn’t one', { ...good, at: { ...at, phone: '__proto__' } }],
    ['a kind of write it doesn’t know', { at, writes: [{ kind: 'moveRow', id: 'emma' }] }],
    ['a field it doesn’t know', { at, writes: [{ ...setTitle('emma', 'x'), locale: 'fr' }] }],
  ])('takes the rest of a message that has %s in place of a change', (_what, bad) => {
    const next = { at: { tick: 6, phone: 'c', seq: 1 }, writes: [setTitle('dune', 'Dune')] };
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
    const early = { at: { tick: 9, phone: 'b', seq: 1 }, writes: title!.writes };
    const copy = receive(emptyCopy(), { kind: 'changes', changes: [early] });

    expect(books(copy)).toStrictEqual([]);
    expect(
      readCopy(receive(copy, { kind: 'changes', changes: [add] })).rows('books')[0]?.values,
    ).toStrictEqual({ title: 'Emma!' });
  });

  it('keeps a row as it was first added, whichever add comes first', () => {
    function adding(phone: string, tick: number) {
      const row = { ...addBook('kim'), given: { by: phone }, after: null };
      return { at: { tick, phone, seq: 1 }, writes: [row] };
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
      { kind: 'whole', state: { ...state, format: 2 } },
      { kind: 'whole', state: { ...state, more: {} } },
      { kind: 'whole', state: { ...state, version: { a: 2 ** 53 } } },
      ...['not a link', '[ "books","emma","books","dune"]', '["books","emma"]'].map((key) => ({
        kind: 'whole',
        state: { ...state, links: { read: { [key]: { value: 1, at: { ...at, write: 0 } } } } },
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
    const self = { at, writes: [{ ...addBook('kim'), after: 'kim' }] };

    expect(books(receive(shelf, { kind: 'changes', changes: [self] }))).toContain('kim');
  });

  it('lists every row when a hostile phone puts the first after the last', () => {
    const ring = {
      at: { tick: 1, phone: '0', seq: 1 },
      writes: [{ ...addBook('emma'), after: 'dune' }],
    };

    expect(books(receive(shelf, { kind: 'changes', changes: [ring] })).toSorted()).toStrictEqual([
      'dune',
      'emma',
    ]);
  });

  describe('when two phones wrongly use one id, so two writes share a stamp', () => {
    function receiving(...writes: readonly object[]): SharedCopy {
      return receive(emptyCopy(), { kind: 'changes', changes: [{ at, writes }] });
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

describe('isReadable', () => {
  const at = { tick: 5, phone: 'b', seq: 1 };

  it('says no to a change a newer app made, and takes it once this app knows it', () => {
    const message = {
      kind: 'changes',
      changes: [...shelf.log, { at, writes: [{ kind: 'moveRow' }] }],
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

  it('still loads, and says the same', () => {
    const copy = loadCopy(storedByFormat1)!;
    const view = readCopy(copy);

    expect(copy).toStrictEqual(storedByFormat1);
    expect(view.values).toStrictEqual({ room: 'Hall' });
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

  it.each([null, undefined, 'a copy', {}, { ...storedByFormat1, more: 1 }])(
    'reads no copy from %j',
    (value) => {
      expect(loadCopy(value)).toBeNull();
    },
  );
});
