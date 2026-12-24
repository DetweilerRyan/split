import { describe, expect, it } from 'vitest';

import { type SharedCopy, record, writtenIn } from './copy';
import { decoded, encoded, heldText } from './held';
import { type Heard, competingIn, plainCompeting, saidBy } from './plainDocument.testing';
import {
  compact,
  emptyCopy,
  isReadable,
  joinCopies,
  loadCopy,
  messageFor,
  missing,
  readVersion,
  receive,
  storable,
  versionOf,
} from './sharedDocument';
import { compareOwn, compareStamps, later, writeKey } from './stamp';
import { type Entry, nodeAt } from './state';
import type { Path, Write } from './write';

// What sharedDocument.merge.property.test.ts doesn't reach: what `record` refuses, messages no
// honest phone sends, large documents, and what's already stored on phones. Its document is a
// bookshelf, written as `record` takes it, with no description: a list of books, each with a
// title and a set of who has read it, and the shelf's own values beside the list.

function bookAt(id: string): Path {
  return ['books', [id]];
}

function titleOf(id: string): Path {
  return [...bookAt(id), 'title'];
}

/** A reader of a book: a member of the set inside the list's item. */
function readerAt(book: string, reader: string): Path {
  return [...bookAt(book), 'readBy', [reader]];
}

/** Puts a book in the list after the one `after` names, or first for null. */
function addBook(id: string, after: string | null): Write {
  return { kind: 'add', path: bookAt(id), after };
}

function setTitle(id: string, title: unknown): Write {
  return { kind: 'set', path: titleOf(id), value: title };
}

function removeBook(id: string): Write {
  return { kind: 'remove', path: bookAt(id) };
}

/** Puts a reader in a book's set, which gives its members no place. */
function addReader(book: string, reader: string): Write {
  return { kind: 'add', path: readerAt(book, reader) };
}

function removeReader(book: string, reader: string): Write {
  return { kind: 'remove', path: readerAt(book, reader) };
}

function setRoom(room: unknown): Write {
  return { kind: 'set', path: ['room'], value: room };
}

/** `copy` once `phone` has made `writes` together, as one change. */
function made(copy: SharedCopy, phone: string, writes: readonly Write[]): SharedCopy {
  const after = record(copy, phone, writes);
  if (after === null) throw new Error('The change was refused.');
  return after;
}

/** `copy` once `phone` has made each write as a change of its own. */
function written(copy: SharedCopy, phone: string, writes: readonly Write[]): SharedCopy {
  return writes.reduce((before, write) => made(before, phone, [write]), copy);
}

/** What `record` makes of writes its types refuse, as a caller with no types might give them. */
function recordAny(copy: SharedCopy, phone: string, writes: readonly unknown[]): SharedCopy | null {
  return record(copy, phone, writes as readonly Write[]);
}

/** The whole state, as a copy that dropped its log sends it. */
function whole(copy: SharedCopy) {
  return messageFor(compact(copy), {});
}

/** The writes `copy` holds of the value at `path`, none of which has replaced another. */
function cellAt(copy: SharedCopy, path: Path) {
  return nodeAt(copy.state.root, path)?.cell ?? [];
}

/** The value `copy` shows at `path`: of the writes it holds there, the one every copy picks. */
function shown(copy: SharedCopy, path: Path): unknown {
  return saidBy(copy).values.get(JSON.stringify(path));
}

/** What `copy` shows at each place at or beneath `path`, by the place. */
function shownBeneath(copy: SharedCopy, path: Path): Readonly<Record<string, unknown>> {
  // A place's name starts with its path, less the bracket that ends it.
  const start = JSON.stringify(path).slice(0, -1);
  return Object.fromEntries([...saidBy(copy).values].filter(([place]) => place.startsWith(start)));
}

/** The place where `copy` says whether the entry at `path` is in. */
function hereOf(path: Path): string {
  return `${JSON.stringify(path)} here`;
}

/** Whether the entry at `path` is in. */
function isIn(copy: SharedCopy, path: Path): boolean {
  return saidBy(copy).values.get(hereOf(path)) === true;
}

/** What `copy` stores of a book: its place, whether it's in, and what it holds. */
function bookEntry(copy: SharedCopy, id: string): Entry | undefined {
  return nodeAt(copy.state.root, ['books'])?.entries?.[`id:${id}`];
}

/** Every book the shelf has held, in or out, in list order. */
function placed(copy: SharedCopy): readonly string[] {
  return saidBy(copy).orders.get(JSON.stringify(['books'])) ?? [];
}

/** The books that are in, in list order. */
function books(copy: SharedCopy): readonly string[] {
  const { values, orders } = saidBy(copy);
  const listed = orders.get(JSON.stringify(['books'])) ?? [];
  return listed.filter((id) => values.get(hereOf(bookAt(id))) === true);
}

function title(copy: SharedCopy, id: string): unknown {
  return shown(copy, titleOf(id));
}

// Emma, with her title, then Dune after her: two changes by one phone.
const shelf = made(made(emptyCopy(), 'a', [addBook('emma', null), setTitle('emma', 'Emma')]), 'a', [
  addBook('dune', 'emma'),
]);

/** A path of `steps` steps, by turns a record's part and an entry. */
function pathOf(steps: number): Path {
  return Array.from({ length: steps }, (_, step) => (step % 2 === 0 ? 'in' : ['k']));
}

describe('record', () => {
  it('makes several writes as one change, each new item after the one it names', () => {
    const copy = made(shelf, 'a', [
      addBook('it', 'dune'),
      removeBook('dune'),
      addBook('kim', 'it'),
    ]);

    expect(books(copy)).toStrictEqual(['emma', 'it', 'kim']);
    expect(copy.log).toHaveLength(3);
  });

  it('lets a change write to an item it adds', () => {
    const copy = made(shelf, 'a', [addBook('it', 'dune'), setTitle('it', 'It')]);

    expect(books(copy)).toStrictEqual(['emma', 'dune', 'it']);
    expect(title(copy, 'it')).toBe('It');
  });

  it('lets a change write to one value twice, and keeps the last', () => {
    const copy = made(shelf, 'a', [setTitle('dune', 'One'), setTitle('dune', 'Two')]);

    expect(cellAt(copy, titleOf('dune'))).toStrictEqual([{ value: 'Two', at: ['a', 3, 1] }]);
  });

  it('lets a change write to items it leaves in place after removing one', () => {
    const copy = made(shelf, 'a', [removeBook('emma'), setTitle('dune', 'Dune')]);

    expect(books(copy)).toStrictEqual(['dune']);
    expect(title(copy, 'dune')).toBe('Dune');
  });

  it('writes a value three levels down, and leaves all above it as it was', () => {
    const note: Path = [...readerAt('emma', 'ana'), 'note'];
    const copy = made(shelf, 'b', [{ kind: 'set', path: note, value: 'Twice' }]);

    const copies = [
      copy,
      receive(shelf, messageFor(copy, versionOf(shelf))),
      receive(shelf, whole(copy)),
      loadCopy(JSON.parse(JSON.stringify(storable(copy))))!,
    ];
    for (const each of copies) {
      expect(nodeAt(each.state.root, note)).toStrictEqual({
        cell: [{ value: 'Twice', at: ['b', 1, 0] }],
      });
    }
    expect(books(copy)).toStrictEqual(['emma', 'dune']);
    expect(title(copy, 'emma')).toBe('Emma');
    // Nothing put the reader in: a value inside an entry says nothing of the entry.
    expect(isIn(copy, readerAt('emma', 'ana'))).toBe(false);
  });

  it('takes a value exactly at the limit', () => {
    // JSON's quotes are two of its 10,000 characters.
    expect(record(shelf, 'a', [setTitle('emma', 'x'.repeat(9_998))])).not.toBeNull();
    expect(record(shelf, 'a', [setTitle('emma', 'x'.repeat(9_999))])).toBeNull();
  });

  it('takes a path of twelve steps, the most there are, to a value or to an entry', () => {
    const value = made(emptyCopy(), 'a', [{ kind: 'set', path: pathOf(12), value: 'deep' }]);
    const entry = made(emptyCopy(), 'a', [{ kind: 'add', path: [...pathOf(11), ['last']] }]);

    expect(shown(value, pathOf(12))).toBe('deep');
    expect(isIn(entry, [...pathOf(11), ['last']])).toBe(true);
    for (const copy of [value, entry]) {
      // What was taken is stored, loaded and sent whole as it is.
      expect(loadCopy(JSON.parse(JSON.stringify(storable(copy))))).toStrictEqual(copy);
      expect(receive(emptyCopy(), whole(copy)).state).toStrictEqual(copy.state);
    }
  });

  it('takes an id of 200 characters, the longest there is', () => {
    const id = 'x'.repeat(200);

    expect(books(made(shelf, 'a', [addBook(id, 'dune')]))).toStrictEqual(['emma', 'dune', id]);
  });

  it('takes 5,000 writes in a change, the most there are', () => {
    const copy = made(
      shelf,
      'a',
      Array.from({ length: 5_000 }, (_, n) => setRoom(n)),
    );

    expect(cellAt(copy, ['room'])).toStrictEqual([{ value: 4_999, at: ['a', 3, 4_999] }]);
  });

  it.each<readonly [string, readonly unknown[]]>([
    ['no writes', []],
    ['an id that’s blank', [addBook('', null)]],
    ['an id longer than any is', [addBook('x'.repeat(201), null)]],
    ['more writes than a change holds', Array.from({ length: 5_001 }, () => setRoom('Hall'))],
    ['a path one step longer than any is', [{ kind: 'set', path: pathOf(13), value: 'deep' }]],
    [
      'a path one step longer than any is, to an entry',
      [{ kind: 'add', path: [...pathOf(12), ['last']] }],
    ],
    ['to add what isn’t an entry', [{ kind: 'add', path: ['books'], after: null }]],
    ['to remove what isn’t an entry', [{ kind: 'remove', path: titleOf('emma') }]],
    ['to remove the document', [{ kind: 'remove', path: [] }]],
    [
      'a step to two entries at once',
      [{ kind: 'set', path: ['books', ['emma', 'dune']], value: 1 }],
    ],
    ['a step that’s neither a name nor an entry', [{ kind: 'set', path: ['books', 7], value: 1 }]],
    ['a part whose name isn’t one', [{ kind: 'set', path: ['a b'], value: 1 }]],
    ['a part named as every object’s parent is', [{ kind: 'set', path: ['__proto__'], value: 1 }]],
    ['a place that isn’t an id', [{ kind: 'add', path: bookAt('it'), after: 7 }]],
    ['a kind of write it doesn’t know', [{ kind: 'move', path: bookAt('emma'), after: null }]],
    [
      'a kind of write only an older app made, which has no path',
      [{ kind: 'setValues', values: { room: 'Hall' } }],
    ],
    ['a write with a part it doesn’t know', [{ ...setRoom('Hall'), locale: 'fr' }]],
    ['a value JSON can’t hold', [setTitle('emma', BigInt(1))]],
    [
      'a value JSON leaves out, beside ones it holds',
      [setRoom({ name: 'Hall', floor: undefined })],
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
    ['every write when it refuses one', [addBook('it', 'dune'), setTitle('it', undefined)]],
  ])('refuses %s', (_what, writes) => {
    expect(recordAny(shelf, 'a', writes)).toBeNull();
  });

  it.each(['', '__proto__', 'a phone'])('refuses a phone whose id is "%s"', (phone) => {
    expect(record(shelf, phone, [addBook('it', 'dune')])).toBeNull();
  });

  it.each(['constructor', '__proto__', 'toString'])('takes an entry whose id is %s', (id) => {
    const copy = loadCopy(
      JSON.parse(JSON.stringify(made(shelf, 'a', [addBook(id, 'dune'), setTitle(id, 'Named')]))),
    )!;

    expect(books(copy)).toStrictEqual(['emma', 'dune', id]);
    expect(title(copy, id)).toBe('Named');
    expect(books(made(copy, 'b', [removeBook(id)]))).toStrictEqual(['emma', 'dune']);
    // One never written isn't found by accident.
    expect(bookEntry(shelf, id)).toBeUndefined();
    expect(nodeAt(shelf.state.root, bookAt(id))).toBeUndefined();
  });

  it.each(['constructor', 'toString', 'hasOwnProperty'])(
    'takes a part named %s, as every object has one',
    (name) => {
      const inBook: Path = [...bookAt('emma'), name];
      const copy = loadCopy(
        JSON.parse(
          JSON.stringify(
            made(shelf, 'a', [
              { kind: 'set', path: [name], value: 'Wren' },
              { kind: 'set', path: inBook, value: 'Austen' },
            ]),
          ),
        ),
      )!;

      expect(shown(copy, [name])).toBe('Wren');
      expect(shown(copy, inBook)).toBe('Austen');
      expect(shown(made(copy, 'b', [{ kind: 'set', path: [name], value: 'Hooke' }]), [name])).toBe(
        'Hooke',
      );
      // One never written isn't found by accident.
      expect(nodeAt(shelf.state.root, [name])).toBeUndefined();
      expect(nodeAt(shelf.state.root, inBook)).toBeUndefined();
    },
  );
});

describe('what a change leaves alone', () => {
  it('stays the same object, so a screen can tell what changed', () => {
    const before = nodeAt(shelf.state.root, ['books'])!.entries!;
    const after = nodeAt(written(shelf, 'b', [setTitle('dune', 'Dune')]).state.root, [
      'books',
    ])!.entries!;

    expect(after['id:emma']).toBe(before['id:emma']);
    expect(after['id:dune']).not.toBe(before['id:dune']);
  });
});

describe('an item added to a list', () => {
  // Emma, Dune and Kim, each put after the one before it, all by one phone.
  const three = made(shelf, 'a', [addBook('kim', 'dune')]);
  const PHONES = [
    ['a phone whose id sorts before the others’', '0'],
    ['the phone that added the others', 'a'],
    ['a phone whose id sorts after the others’', 'z'],
  ] as const;

  // Items put after the same one list by stamp, phone first, each with all that follow it. So a
  // place says where an item goes only among those: nothing puts one first, as #528 records.
  it.each([
    ['0', ['it', 'emma', 'dune', 'kim']],
    ['a', ['emma', 'dune', 'kim', 'it']],
    ['z', ['emma', 'dune', 'kim', 'it']],
  ] as const)(
    'lists one put after none among the others put after none, by phone: from phone %s',
    (phone, listed) => {
      const copy = made(three, phone, [addBook('it', null)]);

      expect(books(copy)).toStrictEqual(listed);
    },
  );

  it.each(PHONES)('goes after the item it names, added by %s', (_who, phone) => {
    const listed = books(made(three, phone, [addBook('it', 'emma')]));

    expect(listed.toSorted()).toStrictEqual(['dune', 'emma', 'it', 'kim']);
    expect(listed.indexOf('it')).toBeGreaterThan(listed.indexOf('emma'));
  });

  it.each(PHONES)('goes last when it names the last item, added by %s', (_who, phone) => {
    const copy = made(three, phone, [addBook('it', 'kim')]);

    expect(books(copy)).toStrictEqual(['emma', 'dune', 'kim', 'it']);
  });
});

describe('an entry taken out', () => {
  // Emma, read by Ana, who left a note.
  const read = made(shelf, 'a', [
    addReader('emma', 'ana'),
    { kind: 'set', path: [...readerAt('emma', 'ana'), 'note'], value: 'a secret note' },
  ]);

  it.each([
    // Its removal is its fourth change, and the other phone's its first.
    ['the phone that wrote it all', 'a', 4],
    ['a phone that had heard it all', 'b', 1],
  ])(
    'leaves nothing it held, nor any entry of a collection inside it, taken out by %s',
    (_who, phone, seq) => {
      const copy = compact(made(read, phone, [removeBook('emma')]));

      expect(JSON.stringify(copy)).not.toMatch(/Emma|ana|a secret note/);
      expect(bookEntry(copy, 'emma')).toStrictEqual({
        placed: { after: null, at: ['a', 1, 0] },
        here: [{ value: false, at: [phone, seq, 0] }],
      });
      expect(books(copy)).toStrictEqual(['dune']);
    },
  );

  it('keeps the place of each item of a list inside it, and nothing else of the list', () => {
    const notes: Path = [...bookAt('emma'), 'notes'];
    const noted = made(shelf, 'a', [
      { kind: 'add', path: [...notes, ['n1']], after: null },
      { kind: 'set', path: [...notes, ['n1'], 'text'], value: 'a secret note' },
    ]);
    const copy = compact(made(noted, 'b', [removeBook('emma')]));

    expect(JSON.stringify(copy)).not.toMatch(/Emma|a secret note/);
    // A place is never replaced, so an item put after this one still finds it.
    expect(bookEntry(copy, 'emma')).toStrictEqual({
      placed: { after: null, at: ['a', 1, 0] },
      here: [{ value: false, at: ['b', 1, 0] }],
      node: {
        parts: { notes: { entries: { 'id:n1': { placed: { after: null, at: ['a', 3, 0] } } } } },
      },
    });
  });

  it('replaces what its phone had heard inside it, and nothing else', () => {
    // One phone takes Emma out, and another names her and gives her a reader, neither hearing
    // the other.
    const out = made(read, 'b', [removeBook('emma')]);
    const named = made(read, 'c', [setTitle('emma', 'Emma!'), addReader('emma', 'bob')]);
    const both = receive(out, messageFor(named, versionOf(out)));

    expect(books(both)).toStrictEqual(['dune']);
    // What the other phone wrote stays stored inside the entry, which is out.
    expect(shownBeneath(both, bookAt('emma'))).toStrictEqual({
      [hereOf(bookAt('emma'))]: false,
      [JSON.stringify(titleOf('emma'))]: 'Emma!',
      [hereOf(readerAt('emma', 'bob'))]: true,
    });
    expect(cellAt(both, titleOf('emma'))).toStrictEqual([{ value: 'Emma!', at: ['c', 1, 0] }]);
  });

  it('replaces what was written inside it earlier in the same change, and not what’s written after', () => {
    const copy = made(shelf, 'b', [
      setTitle('emma', 'Before'),
      removeBook('emma'),
      setTitle('emma', 'After'),
    ]);

    expect(bookEntry(copy, 'emma')).toStrictEqual({
      placed: { after: null, at: ['a', 1, 0] },
      here: [{ value: false, at: ['b', 1, 1] }],
      node: { parts: { title: { cell: [{ value: 'After', at: ['b', 1, 2] }] } } },
    });
    expect(books(copy)).toStrictEqual(['dune']);
    // A copy that takes the change, or the whole state, holds the same.
    expect(receive(shelf, messageFor(copy, versionOf(shelf))).state).toStrictEqual(copy.state);
    expect(receive(shelf, whole(copy)).state).toStrictEqual(copy.state);
  });

  it('replaces what its own change wrote inside it just before, where the change writes nothing after', () => {
    const copy = made(shelf, 'b', [setTitle('emma', 'Before'), removeBook('emma')]);

    // By stamp, not by the change's number, which the two writes share.
    expect(bookEntry(copy, 'emma')).toStrictEqual({
      placed: { after: null, at: ['a', 1, 0] },
      here: [{ value: false, at: ['b', 1, 1] }],
    });
    expect(receive(shelf, messageFor(copy, versionOf(shelf))).state).toStrictEqual(copy.state);
  });

  const emma = bookAt('emma');
  it.each<readonly [string, readonly Write[], Readonly<Record<string, unknown>>]>([
    [
      'a write inside it',
      [setTitle('emma', 'Emma!')],
      { [hereOf(emma)]: false, [JSON.stringify(titleOf('emma'))]: 'Emma!' },
    ],
    [
      'an entry put in inside it',
      [addReader('emma', 'bob')],
      { [hereOf(emma)]: false, [hereOf(readerAt('emma', 'bob'))]: true },
    ],
    [
      'an entry taken out inside it',
      [removeReader('emma', 'ana')],
      { [hereOf(emma)]: false, [hereOf(readerAt('emma', 'ana'))]: false },
    ],
    ['another removal of it', [removeBook('emma')], { [hereOf(emma)]: false }],
    // The phone that adds it had heard all it held, and its id sorts after the remover's.
    ['an add of it', [{ kind: 'add', path: emma }], { [hereOf(emma)]: true }],
  ])(
    'ends the same on every copy, by changes or by a whole state, when it races %s',
    (_what, other, left) => {
      const [out, raced] = [made(read, 'b', [removeBook('emma')]), made(read, 'c', other)];
      const merged = [
        receive(out, messageFor(raced, versionOf(out))),
        receive(raced, messageFor(out, versionOf(raced))),
        receive(out, whole(raced)),
        receive(raced, whole(out)),
        receive(receive(emptyCopy(), whole(raced)), whole(out)),
      ];

      for (const copy of merged) {
        expect(copy.state).toStrictEqual(merged[0]!.state);
        expect(shownBeneath(copy, emma)).toStrictEqual(left);
      }
    },
  );

  it('starts again when a phone that heard the removal adds it: nothing it held is left', () => {
    const out = made(read, 'b', [removeBook('emma')]);
    const back = made(out, 'c', [{ kind: 'add', path: bookAt('emma') }]);

    expect(books(back)).toStrictEqual(['emma', 'dune']);
    expect(bookEntry(back, 'emma')).toStrictEqual({
      placed: { after: null, at: ['a', 1, 0] },
      here: [{ value: true, at: ['c', 1, 0] }],
    });
  });

  it('starts again with what was written inside it by a phone that hadn’t heard the removal', () => {
    const named = made(read, 'c', [setTitle('emma', 'Emma!')]);
    const back = made(made(read, 'b', [removeBook('emma')]), 'd', [
      { kind: 'add', path: bookAt('emma') },
    ]);
    const both = receive(back, messageFor(named, versionOf(back)));

    expect(shownBeneath(both, bookAt('emma'))).toStrictEqual({
      [hereOf(bookAt('emma'))]: true,
      [JSON.stringify(titleOf('emma'))]: 'Emma!',
    });
  });

  it('is replaced, with all it held, by an add from a phone that had heard it', () => {
    // The book is in. A phone that adds it again says it starts again.
    const again = made(read, 'b', [{ kind: 'add', path: bookAt('emma') }]);

    expect(bookEntry(again, 'emma')).toStrictEqual({
      placed: { after: null, at: ['a', 1, 0] },
      here: [{ value: true, at: ['b', 1, 0] }],
    });
  });

  // An entry's place is the first in stamp order, phone first. So a list's `insert` gives one
  // put back no place: a second, from a phone whose id sorts first, takes the entry's place.
  it.each([
    [
      'keeps its place when given another by a phone whose id sorts after',
      'z',
      ['emma', 'dune', 'kim'],
    ],
    // Emma is now after Kim, who is after Dune, who is after Emma: a ring, which lists last.
    ['takes another place given by a phone whose id sorts before', '0', ['dune', 'kim', 'emma']],
  ] as const)('%s its first phone’s', (_what, phone, listed) => {
    const three = made(shelf, 'a', [addBook('kim', 'dune')]);
    const out = made(three, 'a', [removeBook('emma')]);
    const back = made(out, phone, [addBook('emma', 'kim')]);

    expect(placed(out)).toStrictEqual(['emma', 'dune', 'kim']);
    expect(books(back)).toStrictEqual(listed);
  });

  it('holds no write that a later one inside it had heard replaced, when the removal between them is lost', () => {
    // Each phone has heard all before it. One names Emma, one takes her out, one puts her back,
    // and one names her again.
    const named = made(shelf, 'z', [setTitle('emma', 'Old')]);
    const out = made(named, 'd', [removeBook('emma')]);
    const back = made(out, 'e', [{ kind: 'add', path: bookAt('emma') }]);
    const renamed = made(back, 'f', [setTitle('emma', 'New')]);
    const [first, second, naming, removal, putting, renaming] = renamed.log;
    const heard: readonly Heard[] = [
      { change: first!, knew: {} },
      { change: second!, knew: { a: 1 } },
      { change: naming!, knew: versionOf(shelf) },
      { change: removal!, knew: versionOf(named) },
      { change: putting!, knew: versionOf(out) },
      { change: renaming!, knew: versionOf(back) },
    ];
    // A copy is sent every change but the removal, which the putting back waits for.
    const partial = receive(emptyCopy(), {
      kind: 'changes',
      changes: [first, second, naming, putting, renaming],
    });
    const counted = versionOf(partial);
    const taken = heard.filter(({ change: { at } }) => (counted[at.phone] ?? 0) >= at.seq);

    // The last to name her had heard the first title, and heard it replaced. So of the changes
    // the copy has taken, it holds the writes that none of them had heard and replaced, and no
    // other: the first title isn't left beside the last.
    expect(competingIn(partial)).toStrictEqual(plainCompeting(taken));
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
    ['a kind of write it doesn’t know', { at, saw: {}, writes: [{ kind: 'move', path: [] }] }],
    [
      'a kind of write only an older app made',
      {
        at,
        saw: {},
        writes: [{ kind: 'setRow', table: 'books', id: 'emma', values: { title: 'x' } }],
      },
    ],
    [
      'a field it doesn’t know',
      { at, saw: {}, writes: [{ ...setTitle('emma', 'x'), locale: 'fr' }] },
    ],
    ['an add of what isn’t an entry', { ...good, writes: [{ kind: 'add', path: ['books'] }] }],
    ['a removal of the document', { ...good, writes: [{ kind: 'remove', path: [] }] }],
    [
      'a path longer than any is',
      { ...good, writes: [{ kind: 'set', path: pathOf(13), value: 1 }] },
    ],
    ['an entry with no id', { ...good, writes: [{ kind: 'add', path: ['books', ['']] }] }],
    [
      'a place that isn’t an id',
      { ...good, writes: [{ kind: 'add', path: bookAt('it'), after: 7 }] },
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

  it('keeps a write that comes before the item it’s inside, and shows it once the item does', () => {
    const [add] = shelf.log;
    const copy = receive(emptyCopy(), { kind: 'changes', changes: [good] });

    expect(books(copy)).toStrictEqual([]);
    expect(title(copy, 'emma')).toBe('Emma!');
    const listed = receive(copy, { kind: 'changes', changes: [add] });
    expect(books(listed)).toStrictEqual(['emma']);
    // Neither phone had heard the other's title, so the one whose id sorts last shows.
    expect(title(listed, 'emma')).toBe('Emma!');
  });

  it('keeps an item where it was first placed, whichever add comes first', () => {
    function adding(phone: string, after: string | null) {
      return { at: { phone, seq: 1 }, saw: {}, writes: [addBook('kim', after)] };
    }
    // Neither phone had heard the other, so neither was first: the first in stamp order is kept.
    const adds = [adding('early', 'emma'), adding('late', 'dune')];

    for (const changes of [adds, adds.toReversed()]) {
      const copy = receive(shelf, { kind: 'changes', changes });
      expect(bookEntry(copy, 'kim')?.placed).toStrictEqual({ after: 'emma', at: ['early', 1, 0] });
      expect(books(copy)).toStrictEqual(['emma', 'dune', 'kim']);
    }
  });

  it('changes nothing when a whole state isn’t one this app can read', () => {
    const { state } = shelf;
    const cell = [{ value: 'x', at: ['a', 1, 0] }];
    const messages = [
      { kind: 'whole', state: { ...state, format: 4 } },
      { kind: 'whole', state: { ...state, format: 6 } },
      { kind: 'whole', state: { ...state, tick: 9 } },
      { kind: 'whole', state: { ...state, more: {} } },
      { kind: 'whole', state: { ...state, version: { a: 2 ** 53 } } },
      // What format 4 held, under this format's number.
      { kind: 'whole', state: { format: 5, version: state.version, tables: {}, links: {} } },
      {
        kind: 'whole',
        state: { format: 5, version: state.version, values: {}, tables: {}, links: {} },
      },
      ...['emma', 'id:', ' id:emma', 'ID:emma'].map((key) => ({
        kind: 'whole',
        state: { ...state, root: { entries: { [key]: { here: cell } } } },
      })),
      ...['a b', 'Room', '9', '', '__proto__'].map((name) => ({
        kind: 'whole',
        state: { ...state, root: { parts: { [name]: { cell } } } },
      })),
      { kind: 'delta', state },
      undefined,
    ];

    messages.forEach((message) => {
      expect(isReadable(message)).toBe(false);
      expect(receive(shelf, message)).toBe(shelf);
    });
    expect(isReadable({ kind: 'whole', state })).toBe(true);
    expect(
      isReadable({ kind: 'whole', state: { ...state, root: { parts: { room: { cell } } } } }),
    ).toBe(true);
  });

  it('lets a phone make many writes of one value, the last of which shows', () => {
    const titles = ['1', '2', '3', '4', '5', '6', '7', '8', 'Last but one', 'Last'];
    const after = written(
      shelf,
      'c',
      titles.map((each) => setTitle('emma', each)),
    );

    expect(cellAt(after, titleOf('emma'))).toStrictEqual([{ value: 'Last', at: ['c', 10, 0] }]);
  });

  it('lists an item a hostile phone puts after itself', () => {
    const self = { at, saw: {}, writes: [addBook('kim', 'kim')] };

    expect(books(receive(shelf, { kind: 'changes', changes: [self] }))).toStrictEqual([
      'emma',
      'dune',
      'kim',
    ]);
  });

  it('lists every item when a hostile phone puts the first after the last', () => {
    const ring = {
      at: { phone: '0', seq: 1 },
      saw: {},
      writes: [addBook('emma', 'dune')],
    };

    expect(books(receive(shelf, { kind: 'changes', changes: [ring] })).toSorted()).toStrictEqual([
      'dune',
      'emma',
    ]);
  });

  it('lists items a hostile phone puts in a ring last, and the same in whatever order they come', () => {
    function adding(phone: string, id: string, after: string | null) {
      return { at: { phone, seq: 1 }, saw: {}, writes: [addBook(id, after)] };
    }
    // `x` and `y` are each put after the other. `kim` is honest, and put after `dune`.
    const changes = [adding('p', 'x', 'y'), adding('q', 'y', 'x'), adding('r', 'kim', 'dune')];

    for (const order of [changes, changes.toReversed()]) {
      const copy = receive(shelf, { kind: 'changes', changes: order });
      expect(books(copy)).toStrictEqual(['emma', 'dune', 'kim', 'x', 'y']);
    }
  });

  it('lists items put after the same one by phone, never by which came first', () => {
    function adding(phone: string, id: string) {
      return { at: { phone, seq: 1 }, saw: {}, writes: [addBook(id, 'emma')] };
    }
    const changes = [adding('z', 'last'), adding('b', 'first'), adding('m', 'middle')];

    for (const order of [changes, changes.toReversed()]) {
      const copy = receive(shelf, { kind: 'changes', changes: order });
      // None had heard the others, so none was first. `dune` was put after `emma` too, by `a`.
      expect(books(copy)).toStrictEqual(['emma', 'dune', 'first', 'middle', 'last']);
    }
  });

  it('lists an item put after one in a ring last too, the same in whatever order they come', () => {
    function adding(phone: string, id: string, after: string | null) {
      return { at: { phone, seq: 1 }, saw: {}, writes: [addBook(id, after)] };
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

  it('lists an item put after one the list doesn’t hold last, with those after it, and in its place once that one comes', () => {
    function adding(seq: number, id: string, after: string) {
      return { at: { phone: 'p', seq }, saw: {}, writes: [addBook(id, after)] };
    }
    // Only a phone that doesn't say what it saw makes these: an honest change waits for the item
    // its own is put after.
    const [first, second] = [adding(1, 'kim', 'dune'), adding(2, 'it', 'kim')];
    const copy = receive(emptyCopy(), { kind: 'changes', changes: [first, second] });
    const beside = receive(shelf, {
      kind: 'changes',
      changes: [adding(1, 'kim', 'ghost'), adding(2, 'it', 'kim')],
    });

    expect(books(copy)).toStrictEqual(['kim', 'it']);
    expect(books(receive(shelf, whole(copy)))).toStrictEqual(['emma', 'dune', 'kim', 'it']);
    // After one that never comes, they stay last: none is hidden, and none hides another.
    expect(books(beside)).toStrictEqual(['emma', 'dune', 'kim', 'it']);
  });

  it('lists two put after items the list doesn’t hold in stamp order, the same on every copy', () => {
    const [q, p] = [
      { at: { phone: 'q', seq: 1 }, saw: {}, writes: [addBook('late', 'ghost')] },
      { at: { phone: 'p', seq: 1 }, saw: {}, writes: [addBook('early', 'other ghost')] },
    ];

    for (const changes of [
      [q, p],
      [p, q],
    ]) {
      const copy = receive(shelf, { kind: 'changes', changes });

      expect(books(copy)).toStrictEqual(['emma', 'dune', 'early', 'late']);
    }
  });

  it('waits for nobody’s place when a write puts no item after another', () => {
    // An item whose id is the text "undefined", placed by Bea. Nothing here is put after it.
    const odd = written(shelf, 'b', [addBook('undefined', 'dune')]);
    const wrote = written(odd, 'c', [
      setRoom('Hall'),
      removeBook('dune'),
      addBook('first', null),
      { kind: 'add', path: bookAt('dune') },
    ]);

    // Only the removal names anyone: Ana, whose word that Dune is in it replaces. Putting Dune
    // back follows this phone's own removal, and Bea placed nothing that any of them is put after.
    expect(wrote.log.slice(-4).map(({ saw }) => saw)).toStrictEqual([{}, { a: 2 }, {}, {}]);
  });

  it('holds a write two entries deep until the last word on each entry has come', () => {
    const note: Path = [...bookAt('emma'), 'notes', ['n1']];
    const text: Path = [...note, 'text'];
    const noted = written(shelf, 'a', [{ kind: 'add', path: note, after: null }]);
    // Bea takes the note out and puts it back: the last word on it is hers, and on the book Ana's.
    const back = written(noted, 'b', [
      { kind: 'remove', path: note },
      { kind: 'add', path: note },
    ]);
    const wrote = written(back, 'c', [{ kind: 'set', path: text, value: 'Hello' }]);
    const last = wrote.log.at(-1)!;

    expect(last.saw).toStrictEqual({ a: 1, b: 2 });
    // A copy without Bea's changes doesn't take it, nor with only the first of them.
    const [took, putBack] = [back.log.at(-2)!, back.log.at(-1)!];
    for (const before of [noted, receive(noted, { kind: 'changes', changes: [took] })]) {
      const sent = receive(before, { kind: 'changes', changes: [last] });

      expect(sent.state).toStrictEqual(before.state);
    }
    const whole = receive(noted, { kind: 'changes', changes: [last, putBack, took] });

    expect(shown(whole, text)).toBe('Hello');
  });

  it('holds a change that puts an item after another phone’s until that item has come', () => {
    const kim = written(shelf, 'b', [addBook('kim', 'dune')]);
    const it = written(kim, 'c', [addBook('it', 'kim')]);
    const [putKim, putIt] = [kim.log.at(-1)!, it.log.at(-1)!];

    // What it saw names the phone that placed the item before, though it writes over nothing of its.
    expect(putIt.saw).toStrictEqual({ b: 1 });

    const without = receive(shelf, { kind: 'changes', changes: [putIt] });

    expect(books(without)).toStrictEqual(['emma', 'dune']);
    expect(bookEntry(without, 'it')).toBeUndefined();
    // In either order once both are sent: a change that waits is taken with what it waits for.
    for (const changes of [
      [putKim, putIt],
      [putIt, putKim],
    ]) {
      expect(books(receive(without, { kind: 'changes', changes }))).toStrictEqual([
        'emma',
        'dune',
        'kim',
        'it',
      ]);
    }
  });

  describe('when two phones wrongly use one id, so two writes share a stamp', () => {
    function receiving(...writes: readonly object[]): SharedCopy {
      return receive(emptyCopy(), { kind: 'changes', changes: [{ at, saw: {}, writes }] });
    }
    function bothWays(a: SharedCopy, b: SharedCopy): readonly SharedCopy[] {
      return [receive(a, whole(b)), receive(b, whole(a))];
    }

    it('keeps the same value on every copy, whatever order storage keeps its keys in', () => {
      const kept = [
        { x: 2, y: 1 },
        { y: 1, x: 2 },
      ].map((room) =>
        bothWays(receiving(setRoom(room)), receiving(setRoom({ x: 3, y: 0 }))).map((copy) =>
          shown(copy, ['room']),
        ),
      );

      expect(new Set(kept.flat().map((room) => (room as { readonly x: number }).x)).size).toBe(1);
    });

    it('drops what each wrote that the other didn’t, and every copy still loads, the same', () => {
      const [one, two] = bothWays(
        receiving(setRoom('Hall')),
        receiving({ kind: 'set', path: ['shelf'], value: 'Top' }),
      );

      expect(one!.state).toStrictEqual(two!.state);
      expect(one!.state.root).toStrictEqual({});
      expect(loadCopy(one)).toStrictEqual(one);
    });

    it('keeps the same first place of an item on every copy', () => {
      const [one, two] = bothWays(
        receiving(addBook('emma', null)),
        receiving(addBook('emma', 'dune')),
      );

      expect(one!.state).toStrictEqual(two!.state);
      expect(placed(one!)).toStrictEqual(placed(two!));
    });

    it('keeps the same word of whether an entry is in on every copy', () => {
      const [one, two] = bothWays(
        receiving(addReader('emma', 'ana')),
        receiving(removeReader('emma', 'ana')),
      );

      expect(one!.state).toStrictEqual(two!.state);
      expect(
        nodeAt(one!.state.root, [...bookAt('emma'), 'readBy'])?.entries?.['id:ana']?.here,
      ).toHaveLength(1);
      expect(loadCopy(one)).toStrictEqual(one);
    });

    it('places two items in the same order on every copy', () => {
      const [one, two] = bothWays(
        receiving(addBook('emma', null)),
        receiving(addBook('dune', null)),
      );

      expect(one!.state).toStrictEqual(two!.state);
      expect(placed(one!)).toStrictEqual(['dune', 'emma']);
      expect(placed(two!)).toStrictEqual(['dune', 'emma']);
    });
  });
});

describe('what a broken or hostile phone sends', () => {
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
  /** A whole state that holds `root`, from a copy that has heard one change, or those of `version`. */
  function wholeWith(root: object, version: Readonly<Record<string, number>> = { a: 1 }) {
    return { kind: 'whole', state: { format: 5, version, root } };
  }
  /** `inside`, at the end of `steps` steps, as `pathOf` takes them. */
  function nested(steps: number, inside: object): object {
    return pathOf(steps).reduceRight<object>(
      (held, step) =>
        typeof step === 'string'
          ? { parts: { in: held } }
          : { entries: { 'id:k': { node: held } } },
      inside,
    );
  }
  const written1 = { value: 'x', at: ['a', 1, 0] };

  it('leaves copies the same whichever of a phone’s changes another phone saw, in either order', () => {
    const first = change('a', 1, {}, 'first');
    const second = change('a', 2, {}, 'second');
    const between = change('b', 1, { a: 1 }, 'between');
    const [one, two] = [taking(first, between, second), taking(first, second, between)];

    expect(one.state).toStrictEqual(two.state);
    // The phone's own later change stays beside the one that hadn't heard it. Neither was last,
    // so the one from the phone whose id sorts last shows.
    expect(cellAt(one, ['room']).map(({ value }) => value)).toStrictEqual(['second', 'between']);
    expect(shown(one, ['room'])).toBe('between');
  });

  it('keeps the later of two writes of one value in one change', () => {
    const copy = taking({
      ...change('a', 1, {}, 'one'),
      writes: [setRoom('one'), setRoom('two')],
    });

    expect(cellAt(copy, ['room'])).toStrictEqual([{ value: 'two', at: ['a', 1, 1] }]);
  });

  it.each<readonly [string, object]>([
    [
      'a write from a change its version doesn’t count',
      { parts: { room: { cell: [{ value: 'x', at: ['z', 9, 0] }] } } },
    ],
    [
      'a write numbered past what its version counts',
      { parts: { room: { cell: [{ value: 'x', at: ['a', 2, 0] }] } } },
    ],
    [
      'a write stamped as before format 3',
      { parts: { room: { cell: [{ value: 'x', at: [1, 'a', 1, 0] }] } } },
    ],
    [
      'two writes by one phone',
      { parts: { room: { cell: [written1, { value: 'y', at: ['a', 1, 1] }] } } },
    ],
    ['a value with no writes', { parts: { room: { cell: [] } } }],
    [
      'an entry said to be in by a change its version doesn’t count',
      { entries: { 'id:emma': { here: [{ value: true, at: ['z', 1, 0] }] } } },
    ],
    [
      'an entry said to be in by a change numbered past what its version counts',
      { entries: { 'id:emma': { here: [{ value: true, at: ['a', 2, 0] }] } } },
    ],
    [
      'an entry said to be in and out by one phone',
      {
        entries: {
          'id:emma': {
            here: [
              { value: true, at: ['a', 1, 0] },
              { value: false, at: ['a', 1, 1] },
            ],
          },
        },
      },
    ],
    [
      'an entry placed by a change its version doesn’t count',
      { entries: { 'id:emma': { placed: { after: null, at: ['z', 1, 0] } } } },
    ],
    [
      'an entry placed by a change numbered past what its version counts',
      { entries: { 'id:emma': { placed: { after: null, at: ['a', 2, 0] } } } },
    ],
    [
      'an entry placed after an id that isn’t one',
      { entries: { 'id:emma': { placed: { after: '', at: ['a', 1, 0] } } } },
    ],
    [
      'an entry three levels down said to be in by a change its version doesn’t count',
      nested(3, { entries: { 'id:ana': { here: [{ value: true, at: ['z', 1, 0] }] } } }),
    ],
    ['a part that holds nothing', { parts: { room: {} } }],
    [
      'a part that holds nothing, beside one that holds a value',
      { parts: { room: { cell: [written1] }, shelf: {} } },
    ],
    ['no parts where it says it has some', { parts: {} }],
    ['no entries where it says it has some', { entries: {} }],
    ['an entry that holds nothing', { entries: { 'id:emma': {} } }],
    ['an entry that holds a node with nothing in it', { entries: { 'id:emma': { node: {} } } }],
    ['a part that holds nothing, three levels down', nested(3, { parts: { note: {} } })],
    ['a node with a part no node has', { parts: { room: { cell: [written1] } }, values: {} }],
    [
      'an entry with a part no entry has',
      { entries: { 'id:emma': { here: [{ value: true, at: ['a', 1, 0] }], removed: false } } },
    ],
    [
      'an entry as format 4 held a row',
      {
        entries: {
          'id:emma': {
            added: { after: null, given: {}, at: ['a', 1, 0] },
            values: {},
            removed: false,
          },
        },
      },
    ],
  ])('takes nothing from a whole state with %s', (_what, root) => {
    const message = wholeWith(root);

    expect(isReadable(message)).toBe(false);
    expect(receive(shelf, message)).toBe(shelf);
    expect(loadCopy({ state: message.state, log: [], compacted: {} })).toBeNull();
  });

  it('takes a whole state whose every part is one a copy could hold', () => {
    const root = {
      parts: {
        room: { cell: [written1] },
        books: {
          entries: {
            'id:emma': {
              placed: { after: null, at: ['a', 1, 1] },
              here: [{ value: true, at: ['a', 1, 1] }],
              node: nested(3, {
                entries: { 'id:ana': { here: [{ value: false, at: ['a', 1, 2] }] } },
              }),
            },
          },
        },
      },
    };
    const message = wholeWith(root);

    expect(isReadable(message)).toBe(true);
    expect(receive(emptyCopy(), message).state).toStrictEqual(message.state);
    expect(loadCopy({ state: message.state, log: [], compacted: {} })?.state).toStrictEqual(
      message.state,
    );
  });

  it.each([
    ['blank', ''],
    ['too long', 'x'.repeat(201)],
  ])(
    'takes nothing from a whole state with an entry whose id is %s, which no write could name',
    (_what, id) => {
      function withEntry(entryId: string) {
        return wholeWith({
          parts: {
            books: { entries: { [`id:${entryId}`]: { here: [{ value: true, at: ['a', 1, 0] }] } } },
          },
        });
      }

      expect(isReadable(withEntry(id))).toBe(false);
      expect(receive(shelf, withEntry(id))).toBe(shelf);
      expect(isReadable(withEntry('x'.repeat(200)))).toBe(true);
    },
  );

  it('takes nothing from a whole state with an item, inside another item, placed by a change it doesn’t count', () => {
    /** A book that's in, holding a list of notes with one placed by `phone`'s first change. */
    function noted(phone: string) {
      const note = { placed: { after: null, at: [phone, 1, 0] } };
      return {
        parts: {
          books: {
            entries: {
              'id:emma': {
                here: [{ value: true, at: ['a', 1, 0] }],
                node: { parts: { notes: { entries: { 'id:n1': note } } } },
              },
            },
          },
        },
      };
    }

    // Counted, it's taken: so it's the place alone that the other is refused for.
    expect(receive(emptyCopy(), wholeWith(noted('a'))).state.root).toStrictEqual(noted('a'));
    expect(receive(emptyCopy(), wholeWith(noted('z'))).state).toStrictEqual(emptyCopy().state);
  });

  it('takes nothing from a whole state whose writes aren’t earliest first, or whose item was placed by a change it doesn’t count', () => {
    const [early, late] = [
      { value: 'x', at: ['a', 1, 0] },
      { value: 'y', at: ['b', 1, 0] },
    ];
    const version = { a: 1, b: 1 };
    const sorted = wholeWith({ parts: { room: { cell: [early, late] } } }, version);
    const unsorted = wholeWith({ parts: { room: { cell: [late, early] } } }, version);
    const unknownItem = wholeWith({
      parts: { books: { entries: { 'id:kim': { placed: { after: null, at: ['z', 1, 0] } } } } },
    });

    expect(receive(emptyCopy(), sorted).state.root).toStrictEqual(sorted.state.root);
    expect(receive(shelf, unsorted)).toBe(shelf);
    expect(receive(shelf, unknownItem)).toBe(shelf);
  });

  it('takes a whole state nested twelve steps deep, the most a path takes, and nothing from one deeper', () => {
    const entry = { entries: { 'id:last': { here: [{ value: true, at: ['a', 1, 0] }] } } };
    const taken = [wholeWith(nested(12, { cell: [written1] })), wholeWith(nested(11, entry))];
    const refused = [
      wholeWith(nested(13, { cell: [written1] })),
      // An entry is a step, so one inside the deepest node is a step too far.
      wholeWith(nested(12, entry)),
      wholeWith(nested(12, { cell: [written1], parts: { more: { cell: [written1] } } })),
      // Deep enough to run out of stack, were it walked before its depth is checked.
      wholeWith(nested(5_000, { cell: [written1] })),
    ];

    for (const message of taken) {
      expect(isReadable(message)).toBe(true);
      expect(receive(emptyCopy(), message).state).toStrictEqual(message.state);
    }
    for (const message of refused) {
      expect(isReadable(message)).toBe(false);
      expect(receive(shelf, message)).toBe(shelf);
      expect(loadCopy({ state: message.state, log: [], compacted: {} })).toBeNull();
    }
  });

  it('holds no part named as every object’s parent is, whatever a whole state says', () => {
    // As JSON gives it, the name is a key like any other.
    const state: unknown = JSON.parse(
      '{"format":5,"version":{"z":1},"root":{"parts":{"__proto__":{"cell":[{"value":"x","at":["z",1,0]}]},"room":{"cell":[{"value":"Hall","at":["z",1,0]}]}}}}',
    );
    const copy = receive(shelf, { kind: 'whole', state });

    expect(Object.keys(copy.state.root.parts ?? {})).not.toContain('__proto__');
    expect(Object.getPrototypeOf(copy.state.root.parts)).toBe(Object.prototype);
    expect(loadCopy(JSON.parse(JSON.stringify(storable(copy))))).toStrictEqual(copy);
    expect(books(copy)).toStrictEqual(['emma', 'dune']);
  });

  it('can still be changed by every phone after a whole state that claims a change it doesn’t hold', () => {
    const before = written(emptyCopy(), 'a', [setRoom('Hall')]);
    const copy = receive(before, wholeWith({}, { a: 1, evil: 1 }));

    // A copy that has heard a change and holds nothing of it has replaced it: the value is gone.
    expect(copy.state.root).toStrictEqual({});
    expect(shown(written(copy, 'b', [setRoom('Study')]), ['room'])).toBe('Study');
  });

  it('refuses a value nested too deep to merge, and takes one at the limit', () => {
    function nestedValue(depth: number): unknown {
      return Array.from({ length: depth }).reduce<unknown>((inner) => [inner], '[{"');
    }

    expect(record(shelf, 'a', [setRoom(nestedValue(32))])).not.toBeNull();
    expect(record(shelf, 'a', [setRoom(nestedValue(33))])).toBeNull();
    expect(record(shelf, 'a', [setRoom({ a: { b: nestedValue(31) } })])).toBeNull();
    const deep = { at: { phone: 'z', seq: 1 }, saw: {}, writes: [setRoom(nestedValue(4_900))] };
    expect(receive(shelf, { kind: 'changes', changes: [deep] })).toBe(shelf);
  });

  it('counts how deep a value nests, not how many lists it holds or what its text says', () => {
    function nestedValue(depth: number): unknown {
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
    expect(taken(['"', nestedValue(31)])).toBe(true);
    expect(taken(['"', nestedValue(32)])).toBe(false);
    expect(taken(['\\', nestedValue(32)])).toBe(false);
    expect(taken(['\\"', nestedValue(32)])).toBe(false);
    expect(taken({ a: nestedValue(32) })).toBe(false);
  });

  it('counts a value’s depth from the value, however deep the path to it', () => {
    function nestedValue(depth: number): unknown {
      return Array.from({ length: depth }).reduce<unknown>((inner) => [inner], 0);
    }

    expect(
      record(shelf, 'a', [{ kind: 'set', path: pathOf(12), value: nestedValue(32) }]),
    ).not.toBeNull();
    expect(
      record(shelf, 'a', [{ kind: 'set', path: pathOf(12), value: nestedValue(33) }]),
    ).toBeNull();
  });

  it('tells writes apart, and puts them in one order: by phone, then change, then place', () => {
    const stamps = [
      ['a', 2, 1],
      ['b', 2, 1],
      ['a', 3, 1],
      ['a', 2, 0],
    ] as const;
    expect(new Set(stamps.map((stamp) => writeKey(stamp))).size).toBe(4);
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
    const merged = receive(flooded, whole(flooded));
    const after = written(merged, 'z', [setRoom('Mine')]);
    const took = performance.now() - started;

    expect(cellAt(flooded, ['room'])).toHaveLength(6_000);
    expect(shown(after, ['room'])).toBe('Mine');
    // It took over 20 s when each write was compared with every other.
    expect(took).toBeLessThan(4_000);
  });

  it('takes out an entry that thousands of phones wrote inside, in well under a second', () => {
    const changes = Array.from({ length: 6_000 }, (_, n) => ({
      at: { phone: `p${String(n)}`, seq: 1 },
      saw: {},
      writes: [setTitle('emma', n), addReader('emma', `r${String(n)}`)],
    }));
    const started = performance.now();
    const flooded = receive(shelf, { kind: 'changes', changes });
    const merged = receive(flooded, whole(flooded));
    const after = written(merged, 'z', [removeBook('emma')]);
    const took = performance.now() - started;

    expect(cellAt(flooded, titleOf('emma'))).toHaveLength(6_001);
    expect(books(after)).toStrictEqual(['dune']);
    // The removal replaces 64 phones' writes, of the 6,000 that each wrote a title and a reader.
    expect(cellAt(after, titleOf('emma'))).toHaveLength(6_001 - 64);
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
    expect(cellAt(copy, ['room'])).toStrictEqual([{ value: 0, at: ['p0', 1, 0] }]);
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
    const message = {
      kind: 'changes',
      changes: [
        {
          at: { phone: 'b', seq: 1 },
          saw: {},
          writes: [{ kind: 'set', path: ['room'], value: { name: 'Hall', floor: undefined } }],
        },
      ],
    };
    const taken = receive(emptyCopy(), message);

    expect(shown(taken, ['room'])).toStrictEqual({ name: 'Hall' });
    expect(taken).toStrictEqual(receive(emptyCopy(), JSON.parse(JSON.stringify(message))));
  });

  it('gives null, and doesn’t throw, for a value JSON can’t hold, written or loaded', () => {
    expect(record(shelf, 'a', [setRoom(undefined)])).toBeNull();
    expect(recordAny(shelf, 'a', [{ kind: 'set', path: ['room'] }])).toBeNull();
    for (const value of [BigInt(10), () => 1, Symbol('s')]) {
      expect(record(shelf, 'a', [setRoom(value)])).toBeNull();
      const stored = wholeWith({ parts: { room: { cell: [{ value, at: ['a', 1, 0] }] } } }).state;
      expect(loadCopy({ state: stored, log: [], compacted: {} })).toBeNull();
    }
  });

  it('stops a phone editing under an id whose numbers a whole state has used up, and no other', () => {
    const copy = receive(shelf, wholeWith({}, { a: Number.MAX_SAFE_INTEGER }));

    // The phone must take a new id, as it does when its page reloads.
    expect(record(copy, 'a', [setRoom('Hall')])).toBeNull();
    expect(shown(written(copy, 'b', [setRoom('Hall')]), ['room'])).toBe('Hall');
  });

  it('ends different on two copies that take a whole state and a change which disagree', () => {
    // Known and accepted while the server sends every whole state: sharedDocument.meta.md says why.
    const lying = wholeWith(
      { parts: { t: { cell: [{ value: 'x', at: ['b', 1, 0] }] } } },
      { b: 1 },
    );
    const told = {
      kind: 'changes',
      changes: [
        {
          at: { phone: 'b', seq: 1 },
          saw: {},
          writes: [{ kind: 'set', path: ['u'], value: 'y' }],
        },
      ],
    };
    const [one, two] = [
      receive(receive(emptyCopy(), told), lying),
      receive(receive(emptyCopy(), lying), told),
    ];

    expect(versionOf(one)).toStrictEqual(versionOf(two));
    expect([shownBeneath(one, []), shownBeneath(two, [])]).toStrictEqual([{}, { '["t"]': 'x' }]);
  });

  it('takes one of two changes a phone numbered alike, and a change that waits for itself never', () => {
    const copy = taking(
      change('a', 1, {}, 'one'),
      change('a', 1, {}, 'other'),
      change('b', 1, { b: 1 }, 'self'),
    );

    expect(versionOf(copy)).toStrictEqual({ a: 1 });
    expect(shown(copy, ['room'])).toBe('one');
  });
});

describe('writes of one value made at once', () => {
  function titled(copy: SharedCopy) {
    return title(copy, 'emma');
  }
  /** How many writes of Emma's title `copy` holds. */
  function competing(copy: SharedCopy): number {
    return cellAt(copy, titleOf('emma')).length;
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

    for (const message of [whole(both), messageFor(both, {})]) {
      expect(receive(after, message).state).toStrictEqual(after.state);
    }
    expect(receive(both, whole(after)).state).toStrictEqual(after.state);
  });

  it('never stop the next write, however many there are, and go 64 phones at a time', () => {
    const crowd = flooded(150);
    const once = written(crowd, 'zoe', [setTitle('emma', 'Once')]);
    const twice = written(once, 'zoe', [setTitle('emma', 'Twice')]);
    const thrice = written(twice, 'zoe', [setTitle('emma', 'Thrice')]);

    // Zoe's own write is always the only one of hers.
    // Each write names the phone that put Emma in first, then 63 of the crowd.
    expect([crowd, once, twice, thrice].map(competing)).toStrictEqual([150, 88, 25, 1]);
    expect([once, twice, thrice].map(titled)).toStrictEqual(['Once', 'Twice', 'Thrice']);
    // Those last in stamp order go first, so what's left beside a new write is the first of them.
    const left = cellAt(twice, titleOf('emma')).map(({ at: [phone] }) => phone);
    expect(left).toContain('p000');
    expect(left).not.toContain('p149');
  });

  it('wait for a removal of the entry they’re inside, though 64 phones wrote the value at once', () => {
    // Quin's title is replaced by a removal. Then 64 phones that heard neither each write one.
    const quin = written(shelf, 'q', [setTitle('emma', 'Old')]);
    const removed = written(quin, 'a0', [removeBook('emma')]);
    const crowd = Array.from({ length: 64 }, (_, n) =>
      written(shelf, phoneName(n), [setTitle('emma', n)]).log.at(-1)!,
    );
    const all = receive(removed, { kind: 'changes', changes: crowd });
    const settled = written(all, 'c', [setTitle('emma', 'New')]);
    const last = settled.log.at(-1)!;

    // The removal is named before the 64, of whom one is then left for the next write.
    expect(Object.keys(last.saw)).toHaveLength(64);
    expect(last.saw).toHaveProperty('a0', 1);
    // A copy that lacks the removal still holds what it replaced, so it doesn't take the write.
    const lacking = receive(quin, { kind: 'changes', changes: crowd });
    const sent = receive(lacking, { kind: 'changes', changes: [last] });

    expect(sent.state).toStrictEqual(lacking.state);
    expect(cellAt(sent, titleOf('emma')).map(({ value }) => value)).toContain('Old');
  });

  it('wait for the last 64 in stamp order, of 70 phones that each put the entry in at once', () => {
    const crowd = Array.from({ length: 70 }, (_, n) =>
      written(shelf, phoneName(n), [{ kind: 'add', path: bookAt('emma') }]).log.at(-1)!,
    );
    const all = receive(shelf, { kind: 'changes', changes: crowd });
    const last = written(all, 'zoe', [setTitle('emma', 'New')]).log.at(-1)!;

    // Known and accepted: a copy can take this write before the first six of the crowd.
    expect(Object.keys(last.saw).toSorted()).toStrictEqual(
      Array.from({ length: 64 }, (_, n) => phoneName(n + 6)),
    );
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

  it('go 64 phones at a time when the entry they’re inside is taken out', () => {
    // Emma's own phone, and the 150 that each named her, have a write inside her entry.
    const crowd = flooded(150);
    const once = written(crowd, 'zoe', [removeBook('emma')]);
    const twice = written(once, 'zoe', [removeBook('emma')]);
    const thrice = written(twice, 'zoe', [removeBook('emma')]);

    expect([crowd, once, twice, thrice].map(competing)).toStrictEqual([150, 87, 23, 0]);
    // The word that she's in is named before any of the crowd, so the first removal replaces it.
    expect([once, twice, thrice].map((copy) => bookEntry(copy, 'emma')?.here)).toStrictEqual([
      [{ value: false, at: ['zoe', 1, 0] }],
      [{ value: false, at: ['zoe', 2, 0] }],
      [{ value: false, at: ['zoe', 3, 0] }],
    ]);
    expect([once, twice, thrice].map(books)).toStrictEqual([['dune'], ['dune'], ['dune']]);
  });

  it('take an entry out at its first removal, though over 64 are left inside it until it has taken them out', () => {
    // '0' sorts before Emma's own phone, whose word that she's in the removal names first.
    const crowd = flooded(150);
    const once = written(crowd, '0', [removeBook('emma')]);
    const thrice = written(once, '0', [removeBook('emma'), removeBook('emma')]);

    expect(books(once)).toStrictEqual(['dune']);
    expect(bookEntry(once, 'emma')?.here).toStrictEqual([{ value: false, at: ['0', 1, 0] }]);
    expect(competing(once)).toBe(87);
    expect(books(thrice)).toStrictEqual(['dune']);
    expect(bookEntry(thrice, 'emma')).toStrictEqual({
      placed: { after: null, at: ['a', 1, 0] },
      here: [{ value: false, at: ['0', 3, 0] }],
    });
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
  function item(id: string, after: string | null): readonly Write[] {
    return [
      { kind: 'add', path: ['t', [id]], after },
      { kind: 'set', path: ['t', [id], 'n'], value: id },
    ];
  }

  it('finds the node at a path, and none where nothing is stored', () => {
    const copy = written(emptyCopy(), 'p', [
      ...item('a', null),
      ...item('b', 'a'),
      { kind: 'remove', path: ['t', ['b']] },
    ]);
    const { root } = copy.state;

    expect(nodeAt(root, [])).toBe(root);
    expect(nodeAt(root, ['t', ['a'], 'n'])).toStrictEqual({
      cell: [{ value: 'a', at: ['p', 2, 0] }],
    });
    expect(Object.keys(nodeAt(root, ['t'])?.entries ?? {})).toStrictEqual(['id:a', 'id:b']);
    // An entry that was taken out holds no node, though it keeps its place.
    expect(nodeAt(root, ['t', ['b']])).toBeUndefined();
    expect(nodeAt(root, ['t', ['c']])).toBeUndefined();
    expect(nodeAt(root, ['t', ['a'], 'other'])).toBeUndefined();
    expect(nodeAt(root, ['other'])).toBeUndefined();
    expect(nodeAt(root, ['other', ['a'], 'n'])).toBeUndefined();
  });

  it('keeps a stored node the same object until it changes', () => {
    const before = written(emptyCopy(), 'p', [...item('a', null), ...item('b', 'a')]);
    const after = written(before, 'p', [{ kind: 'set', path: ['t', ['b'], 'n'], value: 'x' }]);

    expect(nodeAt(after.state.root, ['t', ['a']])).toBe(nodeAt(before.state.root, ['t', ['a']]));
    expect(nodeAt(after.state.root, ['t', ['b']])).not.toBe(
      nodeAt(before.state.root, ['t', ['b']]),
    );
  });

  it('puts writes made at once in every copy’s order, so the last is the one shown', () => {
    // Two phones say at once whether Ana has read Emma.
    const [z, b] = [
      written(shelf, 'z', [addReader('emma', 'ana')]),
      written(shelf, 'b', [removeReader('emma', 'ana')]),
    ];

    for (const copy of [receive(z, messageFor(b, {})), receive(b, messageFor(z, {}))]) {
      const here = nodeAt(copy.state.root, [...bookAt('emma'), 'readBy'])?.entries?.['id:ana']
        ?.here;
      expect(here === undefined ? [] : writtenIn(here)).toStrictEqual([false, true]);
      expect(isIn(copy, readerAt('emma', 'ana'))).toBe(true);
    }
  });
});

describe('joinCopies', () => {
  /** `copy` as one that took it whole holds it: with no log, and `upTo` of each phone compacted. */
  function tookWhole(copy: SharedCopy): SharedCopy {
    return receive(emptyCopy(), whole(copy));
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
    expect(title(after, 'emma')).toBe('Emma!');
  });

  it('keeps what each of two tabs holds unsent, in either order', () => {
    const loaded = tookWhole(shelf);
    const left = written(loaded, 'b', [setTitle('emma', 'Left')]);
    const right = written(loaded, 'c', [addBook('kim', 'dune'), setTitle('kim', 'Kim')]);

    for (const joined of [joinCopies(left, right), joinCopies(right, left)]) {
      expect(joined.state).toStrictEqual(receive(left, whole(right)).state);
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
    const more = written(shelf, 'a', [addBook('kim', 'dune'), addBook('it', 'kim')]);
    // One holds the phone's first two changes, the other its last three.
    const early = receive(emptyCopy(), { kind: 'changes', changes: more.log.slice(0, 2) });
    const late = { ...more, log: more.log.slice(1), compacted: { a: 1 } };

    for (const joined of [joinCopies(early, late), joinCopies(late, early)]) {
      expect(joined.log).toStrictEqual(more.log);
      expect(joined.compacted).toStrictEqual({});
    }
  });

  it('keeps every change where one copy’s end just where the other’s begin', () => {
    const more = written(shelf, 'a', [addBook('kim', 'dune'), addBook('it', 'kim')]);
    // One holds the first two changes, the other the last two: between them, no gap.
    const early = receive(emptyCopy(), { kind: 'changes', changes: more.log.slice(0, 2) });
    const late = { ...more, log: more.log.slice(2), compacted: { a: 2 } };

    for (const joined of [joinCopies(early, late), joinCopies(late, early)]) {
      expect(joined.compacted).toStrictEqual({});
      expect(joined.log).toStrictEqual(more.log);
      expect(joined.state).toStrictEqual(more.state);
    }
  });

  it('gives up a phone’s earlier changes when the other’s begin past where they end', () => {
    const more = written(shelf, 'a', [addBook('kim', 'dune'), addBook('it', 'kim')]);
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
      changes: [...shelf.log, { at, saw: {}, writes: [{ kind: 'move' }] }],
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
    const other = compact(written(emptyCopy(), 'b', [addBook('kim', null)]));
    const copy = receive(shelf, messageFor(other, {}));

    expect(messageFor(copy, versionOf(other))).toStrictEqual({
      kind: 'changes',
      changes: shelf.log,
    });
    expect(messageFor(copy, {}).kind).toBe('whole');
  });

  it('keeps only the changes it can still send once a whole state brings later ones', () => {
    const more = compact(written(shelf, 'a', [addBook('kim', 'dune')]));
    const mine = written(shelf, 'c', [addBook('it', 'dune')]);

    expect(receive(mine, messageFor(more, {})).log).toStrictEqual(mine.log.slice(-1));
  });
});

describe('a document that lasts', () => {
  it('lists ten thousand items, each after the last, without running out of stack', () => {
    const ids = Array.from({ length: 10_000 }, (_, n) => `b${String(n)}`);
    const copy = [0, 5_000].reduce(
      (before, from) =>
        made(
          before,
          'a',
          ids.slice(from, from + 5_000).map((id, n) => addBook(id, ids[from + n - 1] ?? null)),
        ),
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

    expect(cellAt(copy, titleOf('emma'))).toHaveLength(1);
  });

  it('stays the same size however often phones take an entry out and put it back in turn', () => {
    const copy = Array.from({ length: 40 }, (_, n) => `p${String(n % 4)}`).reduce(
      (before, phone, n) =>
        written(before, phone, [
          n % 2 === 0 ? removeBook('emma') : addBook('emma', 'dune'),
          setTitle('emma', n),
        ]),
      shelf,
    );

    // The last phone put her back, then named her: each replaced all it had heard.
    expect(bookEntry(copy, 'emma')).toStrictEqual({
      placed: { after: null, at: ['a', 1, 0] },
      here: [{ value: true, at: ['p3', 19, 0] }],
      node: { parts: { title: { cell: [{ value: 39, at: ['p3', 20, 0] }] } } },
    });
  });
});

describe('what phones have already stored', () => {
  // Never edit these copies. Each is as a phone stored it under a format this app has had: read
  // "Change how a document is stored" in sharedDocument.readme.md.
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

  it('reads no copy from format 4, which held values, tables of rows, and links', () => {
    const { state } = storedByFormat4;

    expect(loadCopy(storedByFormat4)).toBeNull();
    // Nor as this format, by its number alone, or with nothing in its log or its state.
    expect(loadCopy({ ...storedByFormat4, state: { ...state, format: 5 } })).toBeNull();
    expect(loadCopy({ ...storedByFormat4, log: [] })).toBeNull();
    expect(
      loadCopy({
        ...storedByFormat4,
        state: { format: 5, version: state.version, values: {}, tables: {}, links: {} },
        log: [],
      }),
    ).toBeNull();
    expect(
      loadCopy({ ...storedByFormat4, state: { format: 5, version: state.version, root: {} } }),
    ).toBeNull();
  });

  const storedByFormat5 = {
    state: {
      format: 5,
      version: { a: 3, b: 2 },
      root: {
        parts: {
          opened: {
            cell: [
              { value: { $type: 'Temporal.PlainDate', $value: '2026-12-19' }, at: ['a', 2, 0] },
            ],
          },
          // Two phones named the room at once.
          room: {
            cell: [
              { value: 'Hall', at: ['a', 1, 0] },
              { value: 'Study', at: ['b', 1, 0] },
            ],
          },
          books: {
            entries: {
              'id:emma': {
                placed: { after: null, at: ['a', 1, 1] },
                here: [{ value: true, at: ['a', 1, 1] }],
                node: {
                  parts: {
                    title: { cell: [{ value: 'Emma', at: ['a', 1, 2] }] },
                    readBy: { entries: { 'id:ana': { here: [{ value: true, at: ['b', 2, 0] }] } } },
                  },
                },
              },
              // Taken out by a phone that hadn't heard it was named.
              'id:dune': {
                placed: { after: 'emma', at: ['a', 1, 3] },
                here: [{ value: false, at: ['a', 3, 0] }],
                node: { parts: { title: { cell: [{ value: 'Dune', at: ['b', 2, 1] }] } } },
              },
            },
          },
        },
      },
    },
    log: [
      {
        at: { phone: 'b', seq: 2 },
        saw: { a: 1 },
        writes: [
          { kind: 'add', path: ['books', ['emma'], 'readBy', ['ana']] },
          { kind: 'set', path: ['books', ['dune'], 'title'], value: 'Dune' },
        ],
      },
      {
        at: { phone: 'a', seq: 3 },
        saw: {},
        writes: [{ kind: 'remove', path: ['books', ['dune']] }],
      },
    ],
    compacted: { a: 2, b: 1 },
  };

  it('still loads a copy from format 5, and says the same', () => {
    const copy = loadCopy(storedByFormat5)!;

    expect(storable(copy)).toStrictEqual(storedByFormat5);
    expect(shown(copy, ['opened'])).toStrictEqual(Temporal.PlainDate.from('2026-12-19'));
    expect(heldText(shown(copy, ['opened']))).toBe('Temporal.PlainDate 2026-12-19');
    expect(shown(copy, ['room'])).toBe('Study');
    expect(placed(copy)).toStrictEqual(['emma', 'dune']);
    expect(books(copy)).toStrictEqual(['emma']);
    expect(shownBeneath(copy, ['books'])).toStrictEqual({
      [hereOf(bookAt('emma'))]: true,
      [JSON.stringify(titleOf('emma'))]: 'Emma',
      [hereOf(readerAt('emma', 'ana'))]: true,
      [hereOf(bookAt('dune'))]: false,
      [JSON.stringify(titleOf('dune'))]: 'Dune',
    });
    expect(copy.log).toStrictEqual(storedByFormat5.log);
    expect(copy.compacted).toStrictEqual({ a: 2, b: 1 });
  });

  it('says the same once a copy it loaded is stored and loaded again, and goes on from there', () => {
    const copy = loadCopy(storedByFormat5)!;
    const again = loadCopy(JSON.parse(JSON.stringify(storable(copy))))!;

    expect(storable(again)).toStrictEqual(storedByFormat5);
    expect(again).toStrictEqual(copy);
    // A phone that has heard it all puts Dune back, and its title is gone with what it held.
    const back = made(again, 'c', [{ kind: 'add', path: bookAt('dune') }]);
    expect(books(back)).toStrictEqual(['emma', 'dune']);
    expect(title(back, 'dune')).toBeUndefined();
    expect(back.log.at(-1)).toStrictEqual({
      at: { phone: 'c', seq: 1 },
      saw: { a: 3, b: 2 },
      writes: [{ kind: 'add', path: ['books', ['dune']] }],
    });
  });

  it.each([
    null,
    undefined,
    'a copy',
    {},
    { ...storedByFormat5, more: 1 },
    { ...storedByFormat5, log: storedByFormat4.log },
    { state: storedByFormat5.state },
  ])('reads no copy from %j', (value) => {
    expect(loadCopy(value)).toBeNull();
  });
});

describe('a date or a time', () => {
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
  ];
  function setHeld(value: unknown): Write {
    return { kind: 'set', path: ['held'], value };
  }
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
      const copy = written(emptyCopy(), 'a', [setHeld(value)]);
      const copies = [
        copy,
        receive(emptyCopy(), sent(copy)),
        reloaded(copy),
        reloaded(compact(copy)),
      ];

      for (const each of copies) {
        const read = shown(each, ['held']);
        expect(read).toStrictEqual(value);
        expect(heldText(read)).toBe(heldText(value));
        expect(Object.getPrototypeOf(read)).toBe(Object.getPrototypeOf(value));
      }
      expect(cellAt(storable(copy), ['held'])[0]?.value).toStrictEqual({
        $type: type,
        $value: heldText(value)?.slice(type.length + 1),
      });
    },
  );

  it('holds one inside a list or an object, in a list’s item, and inside a set’s member', () => {
    const inside = { on: day, at: [Temporal.PlainTime.from('20:15'), { deep: [day] }] };
    const due: Path = [...bookAt('emma'), 'due'];
    const readOn: Path = [...readerAt('emma', 'ana'), 'on'];
    const copy = written(emptyCopy(), 'a', [
      { kind: 'set', path: ['inside'], value: inside },
      addBook('emma', null),
      { kind: 'set', path: due, value: day },
      addReader('emma', 'ana'),
      { kind: 'set', path: readOn, value: day },
    ]);

    for (const each of [copy, receive(emptyCopy(), sent(copy)), reloaded(copy)]) {
      expect(shown(each, ['inside'])).toStrictEqual(inside);
      expect(heldText(shown(each, due))).toBe('Temporal.PlainDate 2026-12-19');
      expect(heldText(shown(each, readOn))).toBe('Temporal.PlainDate 2026-12-19');
      expect(books(each)).toStrictEqual(['emma']);
      expect(isIn(each, readerAt('emma', 'ana'))).toBe(true);
    }
  });

  it('sends and stores nothing but what JSON holds, and the copy itself when it holds no such value', () => {
    const copy = written(shelf, 'a', [
      { kind: 'set', path: ['on'], value: day },
      { kind: 'set', path: ['list'], value: [day] },
    ]);
    const kept = storable(copy);

    expect(JSON.parse(JSON.stringify(kept))).toStrictEqual(kept);
    expect(JSON.parse(JSON.stringify(messageFor(copy, {})))).toStrictEqual(messageFor(copy, {}));
    expect(JSON.parse(JSON.stringify(whole(copy)))).toStrictEqual(whole(copy));
    expect(storable(shelf)).toBe(shelf);
    // The part of the copy that holds no date is the same object, stored.
    expect(nodeAt(storable(copy).state.root, ['books'])).toBe(nodeAt(copy.state.root, ['books']));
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
    // A document holds a URL as text, so this tag is one no app knows.
    ['a URL', { $type: 'URL', $value: 'https://a.example/' }],
    ['text that isn’t text', { $type: 'Temporal.PlainDate', $value: 7 }],
    ['a tag with more beside it', { $type: 'Temporal.PlainDate', $value: '2026-12-19', more: 1 }],
    ['a tag with nothing to read', { $type: 'Temporal.PlainDate' }],
    ['a name every object has', { $type: 'constructor', $value: 'x' }],
  ])('keeps %s as it came, and passes it on', (_, tagged) => {
    const message = {
      kind: 'changes',
      changes: [{ at: { phone: 'z', seq: 1 }, saw: {}, writes: [setHeld(tagged)] }],
    };
    const copy = receive(emptyCopy(), message);
    const next = receive(emptyCopy(), sent(copy));

    expect(shown(copy, ['held'])).toStrictEqual(tagged);
    expect(shown(next, ['held'])).toStrictEqual(tagged);
    expect(shown(reloaded(next), ['held'])).toStrictEqual(tagged);
    expect(storable(next).state).toStrictEqual(storable(copy).state);
  });

  it('refuses to write what would read back as something else', () => {
    const refused = [
      { $type: 'Temporal.PlainDate', $value: '2026-12-19' },
      [{ $type: 'Temporal.PlainTime', $value: '20:15:00' }],
      // Nothing can freeze a `URL`, so a document holds one as text.
      new URL('https://a.example/'),
      { at: [new URL('https://a.example/')] },
      /x/,
      new Map([['a', day]]),
      { on: new Set([day]) },
    ];

    for (const value of refused) {
      expect(record(emptyCopy(), 'a', [setHeld(value)])).toBeNull();
      // Wherever in the document it's written.
      expect(
        record(emptyCopy(), 'a', [{ kind: 'set', path: [...bookAt('emma'), 'due'], value }]),
      ).toBeNull();
    }
    expect(record(emptyCopy(), 'a', [setHeld({ $type: 'Later', $value: 1 })])).not.toBeNull();
  });

  it('takes an object of no class with a date in it, and gives it back', () => {
    const bare: unknown = Object.assign(Object.create(null), { a: [day] });
    const copy = record(emptyCopy(), 'a', [setHeld(bare)]);

    expect(shown(copy!, ['held'])).toStrictEqual({ a: [day] });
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
      expect(record(emptyCopy(), 'a', [setHeld(value)])).toBeNull();
      expect(record(emptyCopy(), 'a', [setHeld([value])])).toBeNull();
    }
  });

  it('counts a value’s depth as stored, for a copy in use as for one read from storage', () => {
    let deep: unknown = day;
    for (let depth = 0; depth < 32; depth += 1) deep = [deep];
    const state = {
      ...emptyCopy().state,
      version: { a: 1 },
      root: { parts: { held: { cell: [{ value: deep, at: ['a', 1, 0] }] } } },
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
      expect(record(emptyCopy(), 'a', [setHeld(value)])).toBeNull();
    }
    expect(record(emptyCopy(), 'a', [setHeld(long.slice(0, 100))])).not.toBeNull();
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
    function setOn(value: unknown): Write {
      return { kind: 'set', path: ['on'], value };
    }
    const one = written(emptyCopy(), 'a', [setOn(day)]);
    const two = written(emptyCopy(), 'b', [setOn('2026-12-19')]);
    const three = written(emptyCopy(), 'c', [setOn(Temporal.PlainDate.from('2026-12-20'))]);
    const ab = receive(receive(one, sent(two)), sent(three));
    const ba = receive(receive(three, sent(two)), sent(one));
    const all = receive(emptyCopy(), sent(compact(ab)));

    expect(storable(ab).state).toStrictEqual(storable(ba).state);
    expect(storable(all).state).toStrictEqual(storable(ab).state);
    expect(shown(ab, ['on'])).toStrictEqual(shown(ba, ['on']));
    expect(writtenIn(cellAt(ab, ['on'])).map(heldText)).toStrictEqual([
      'Temporal.PlainDate 2026-12-19',
      null,
      'Temporal.PlainDate 2026-12-20',
    ]);
    expect(writtenIn(cellAt(ba, ['on']))).toStrictEqual(writtenIn(cellAt(ab, ['on'])));
  });

  it('reads back what it encoded, and encodes back what it read', () => {
    const value = { a: [day, { b: Temporal.PlainTime.from('20:15') }], c: 'x', d: null };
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
