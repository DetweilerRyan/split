import { describe, expect, it } from 'vitest';

import { amountSchema } from '@/domain/money/amount';
import { currencyCodeSchema } from '@/domain/money/currency';
import { receiptSeedSchema } from '@/domain/receipt/receiptSeed';
import { type ParticipantId, itemIdSchema } from '@/domain/receipt/roomSnapshot';
import { shortPersonIdFor } from '@/domain/receipt/roomSnapshot.testing';
import {
  type SharedCopy,
  compact,
  emptyCopy,
  loadCopy,
  messageFor,
  joinCopies,
  receive,
  storable,
} from '@/utils/shared-document/sharedDocument';
import { recordRaw, storedAt } from '@/utils/shared-document/sharedDocument.testing';

import { type RoomEdit, editRoom, roomReader, showRoom } from './sharedRoom';

// What sharedRoom.merge.property.test.ts doesn't reach: which edits are refused, how colours are
// shared out, and what phones have already stored.

const [ana, bob] = [shortPersonIdFor('Ana'), shortPersonIdFor('Bob')];
const fries = itemIdSchema.parse('fries');
const wine = itemIdSchema.parse('wine');
const eur = currencyCodeSchema.decode('EUR');
const three = amountSchema(eur).decode(3);

/** A receipt with `items`, each free, that recorded a card tip and no cash tip. */
function receiptOf(items: readonly string[]): RoomEdit {
  const seed = receiptSeedSchema.decode({
    title: 'Trattoria',
    currency: 'EUR',
    items: items.map((id) => ({ id, name: 'Frites', en: 'Fries', eur: 0 })),
    total: 0,
    cardTipEur: 2,
    cashTipEur: 0,
    bankUsd: 0,
    roster: [],
  });
  return { kind: 'seed', seed, people: [] };
}

function edited(copy: SharedCopy, edits: readonly RoomEdit[], phone = 'phone-a'): SharedCopy {
  return edits.reduce((before, edit) => {
    const after = editRoom(before, phone, edit);
    if (after === null) throw new Error(`The ${edit.kind} was refused.`);
    return after;
  }, copy);
}

function adding(people: readonly ParticipantId[]): readonly RoomEdit[] {
  return people.map((person) => ({ kind: 'addPerson', person, name: 'Guest' }));
}

function colours(copy: SharedCopy): readonly number[] {
  return showRoom(copy).participants.map(({ colorIdx }) => colorIdx);
}

const room = edited(emptyCopy(), [
  receiptOf([fries]),
  { kind: 'addPerson', person: ana, name: 'Ana' },
]);

describe('editRoom', () => {
  it.each<readonly [string, RoomEdit]>([
    [
      'a person whose name has no letter or digit',
      { kind: 'addPerson', person: bob, name: ' ?! ' },
    ],
    ['a person who is there', { kind: 'addPerson', person: ana, name: 'Ana' }],
    ['a name with no letter or digit', { kind: 'renamePerson', person: ana, name: '  ' }],
    ['a name for somebody who isn’t there', { kind: 'renamePerson', person: bob, name: 'Bob' }],
    ['a tip the receipt recorded', { kind: 'setAmount', key: 'cardTipEur', amount: three }],
    [
      'a claim on an item that isn’t there',
      { kind: 'claim', item: wine, people: [ana], claimed: true },
    ],
    [
      'a claim when one of the people isn’t there',
      { kind: 'claim', item: fries, people: [ana, bob], claimed: true },
    ],
    ['a claim for nobody', { kind: 'claim', item: fries, people: [], claimed: true }],
  ])('refuses %s', (_what, edit) => {
    expect(editRoom(room, 'phone-a', edit)).toBeNull();
  });

  function seedFor(roster: readonly string[], people: readonly ParticipantId[]): RoomEdit {
    const seed = receiptSeedSchema.decode({
      title: 'Trattoria',
      items: [{ id: 'pain', name: 'Pain', en: 'Bread', eur: 3 }],
      total: 3,
      cardTipEur: 0,
      cashTipEur: 0,
      bankUsd: 0,
      roster: [...roster],
    });
    return { kind: 'seed', seed, people };
  }

  it('refuses a receipt with a name it has no id for, or one id for two names', () => {
    expect(editRoom(emptyCopy(), 'phone-a', seedFor(['Ana', 'Bob'], [ana]))).toBeNull();
    expect(editRoom(emptyCopy(), 'phone-a', seedFor(['Ana', 'Bob'], [ana, ana]))).toBeNull();
  });

  it('gives seven people on a receipt seven colours', () => {
    const roster = ['Ana', 'Bob', 'Cleo', 'Dan', 'Eve', 'Flo', 'Gus'];
    const seeded = edited(emptyCopy(), [seedFor(roster, roster.map(shortPersonIdFor))]);

    expect(new Set(colours(seeded)).size).toBe(7);
  });
});

describe('an amount anyone can set', () => {
  it('sets the bank charge, and a tip the receipt didn’t record', () => {
    const set = edited(room, [
      { kind: 'setAmount', key: 'bankUsd', amount: three },
      { kind: 'setAmount', key: 'cashTipEur', amount: three },
    ]);

    expect(showRoom(set)).toMatchObject({
      bankUsd: { kind: 'valid', value: three },
      cashTipEur: { kind: 'valid', value: three },
      cardTipEur: { kind: 'valid', value: 2 },
      tipsRecorded: { cardTipEur: true, cashTipEur: false },
    });
  });

  it('lets every tip be set in a room no receipt filled, which recorded none', () => {
    const bare = edited(emptyCopy(), [{ kind: 'setAmount', key: 'cardTipEur', amount: three }]);

    expect(showRoom(bare)).toMatchObject({
      cardTipEur: { kind: 'valid', value: three },
      tipsRecorded: { cardTipEur: false, cashTipEur: false },
    });
  });
});

describe('what stays the same object', () => {
  const full = edited(emptyCopy(), [
    receiptOf([fries, wine]),
    { kind: 'addPerson', person: ana, name: 'Ana' },
    { kind: 'addPerson', person: bob, name: 'Bob' },
    { kind: 'claim', item: fries, people: [ana], claimed: true },
  ]);

  it('gives the same room for a copy read twice', () => {
    const read = roomReader();

    expect(read(full)).toBe(read(full));
    expect(read(full)).toStrictEqual(showRoom(full));
  });

  it('keeps every other person, and every item, when one person is renamed', () => {
    const read = roomReader();
    const before = read(full);
    const after = read(edited(full, [{ kind: 'renamePerson', person: bob, name: 'Robert' }]));

    expect(after.participants.map(({ name }) => name)).toStrictEqual(['Ana', 'Robert']);
    expect(after.participants[0]).toBe(before.participants[0]);
    expect(after.participants[1]).not.toBe(before.participants[1]);
    expect(after.items).toBe(before.items);
  });

  it('makes a person anew when only the number after their name changed', () => {
    const read = roomReader();
    const twoAnas = edited(full, [{ kind: 'renamePerson', person: bob, name: 'Ana' }]);
    const before = read(twoAnas);
    // Bob is "Ana 2" while Ana is Ana. Nothing of his is written when she becomes Zoe.
    const after = read(edited(twoAnas, [{ kind: 'renamePerson', person: ana, name: 'Zoe' }]));

    expect(before.participants[1]?.number).toBe(2);
    expect(after.participants[1]?.number).toBeNull();
    expect(after.participants[1]?.name).toBe('Ana');
  });

  it('keeps every other item, and everyone, when one item is claimed', () => {
    const read = roomReader();
    const before = read(full);
    const claimed = read(
      edited(full, [{ kind: 'claim', item: wine, people: [bob], claimed: true }]),
    );

    expect(claimed.items[1]?.claims).toStrictEqual({ [ana]: false, [bob]: true });
    expect(claimed.items[0]).toBe(before.items[0]);
    expect(claimed.participants).toBe(before.participants);
  });

  it('keeps everyone and every item when an amount is set, and reads the details anew', () => {
    const read = roomReader();
    const before = read(full);
    const after = read(edited(full, [{ kind: 'setAmount', key: 'bankUsd', amount: three }]));

    expect(after.bankUsd).toStrictEqual({ kind: 'valid', value: three });
    expect(after.participants).toBe(before.participants);
    expect(after.items).toBe(before.items);
  });

  it('keeps each person after one that was removed, and every item', () => {
    const read = roomReader();
    const cara = shortPersonIdFor('Cara');
    const more = edited(full, [{ kind: 'addPerson', person: cara, name: 'Cara' }]);
    const before = read(more);
    const without = read(edited(more, [{ kind: 'removePerson', person: ana }]));

    expect(without.participants.map(({ name }) => name)).toStrictEqual(['Bob', 'Cara']);
    expect(without.participants[0]).toBe(before.participants[1]);
    expect(without.participants[1]).toBe(before.participants[2]);
    expect(without.items.map(({ id }) => id)).toStrictEqual([fries, wine]);
  });

  it('gives a room nobody can change: the room, each list, each person, each item and its claims', () => {
    const read = roomReader();
    const first = read(full);
    const after = read(edited(full, [{ kind: 'renamePerson', person: bob, name: 'Robert' }]));

    for (const room of [first, after, showRoom(full)]) {
      const parts = [room, room.participants, room.items, ...room.participants, ...room.items];
      expect(parts.map((part) => Object.isFrozen(part))).not.toContain(false);
      expect(room.items.map(({ claims }) => Object.isFrozen(claims))).not.toContain(false);
    }
    expect(() => {
      Object.assign(after.participants[0] ?? {}, { name: 'x' });
    }).toThrow(TypeError);
  });

  it('keeps one room’s reader apart from another’s', () => {
    const [one, other] = [roomReader(), roomReader()];
    const before = one(full);
    other(edited(emptyCopy(), adding([ana])));

    expect(one(full)).toBe(before);
  });
});

describe('colours', () => {
  const people = Array.from({ length: 8 }, (_, n) => shortPersonIdFor(`guest ${String(n)}`));

  it('gives seven people seven colours, and the eighth one of them', () => {
    const copy = edited(emptyCopy(), adding(people));

    expect(new Set(colours(copy).slice(0, 7)).size).toBe(7);
    expect(colours(copy)[7]).toBeLessThan(7);
  });

  it('gives somebody new the colour of somebody removed, and changes nobody else’s', () => {
    const seven = edited(emptyCopy(), adding(people.slice(0, 7)));
    const after = edited(seven, [
      { kind: 'removePerson', person: people[2]! },
      ...adding([people[7]!]),
    ]);

    expect(colours(after)).toStrictEqual([
      ...colours(seven).filter((_, index) => index !== 2),
      colours(seven)[2],
    ]);
  });

  it.each([-1, 7, 1.5, 'red', null])(
    'shows somebody stored with the colour %j in the first',
    (colour) => {
      const add = {
        at: { phone: 'b', seq: 1 },
        saw: {},
        writes: [
          { kind: 'add', path: ['people', [ana]], after: null },
          { kind: 'set', path: ['people', [ana], 'name'], value: 'Ana' },
          { kind: 'set', path: ['people', [ana], 'colour'], value: colour },
        ],
      };

      expect(colours(receive(emptyCopy(), { kind: 'changes', changes: [add] }))).toStrictEqual([0]);
    },
  );

  it('depends on who joins, not which phone adds them, so most who join at once differ', () => {
    const joined = people.map((person) => colours(edited(emptyCopy(), adding([person])))[0]);

    expect(new Set(joined).size).toBeGreaterThan(3);
    expect(colours(edited(emptyCopy(), adding([people[0]!]), 'phone-b'))).toStrictEqual([
      joined[0],
    ]);
  });
});

describe('what phones have already stored', () => {
  // Never edit this room: phones hold rooms like it. Read "Change what a value means" in
  // sharedRoom.readme.md if it no longer shows the same.
  it('still shows the same', () => {
    const at = ['a', 1, 0];
    /** A record's parts, each a value written once. */
    function parts(values: Readonly<Record<string, unknown>>) {
      return {
        parts: Object.fromEntries(
          Object.entries(values).map(([key, value]) => [key, { cell: [{ value, at }] }]),
        ),
      };
    }
    /** An entry that's in: a list's, placed first, when it has a `node`. */
    function entry(node?: object) {
      const here = [{ value: true, at }];
      return node === undefined ? { here } : { placed: { after: null, at }, here, node };
    }
    const day = { $type: 'Temporal.PlainDate', $value: '2026-12-01' };
    const exchange = { base: 'EUR', currency: 'GBP', rate: 0.85, date: day };
    const website = 'daenzoal29.com';
    const purchasedAt = {
      kind: 'dateTime',
      dateTime: { $type: 'Temporal.PlainDateTime', $value: '2026-12-01T20:15:00' },
    };
    const fries = parts({ name: 'Frites', en: 'Fries', eur: 4.5 });
    const storedRoom = {
      state: {
        format: 5,
        version: { a: 1 },
        root: {
          parts: {
            details: parts({
              title: 'Trattoria',
              currency: 'EUR',
              total: 12.5,
              tax: 1,
              exchange,
              website,
              purchasedAt,
            }),
            people: {
              entries: { [`id:${ana}`]: entry(parts({ name: 'Ana', colour: 3 })) },
            },
            items: {
              entries: {
                'id:fries': entry({
                  parts: {
                    ...fries.parts,
                    claimedBy: { entries: { [`id:${JSON.stringify(ana)}`]: entry() } },
                  },
                }),
              },
            },
          },
        },
      },
      log: [],
      compacted: { a: 1 },
    };

    expect(showRoom(loadCopy(storedRoom)!)).toMatchObject({
      title: 'Trattoria',
      currency: 'EUR',
      total: { kind: 'valid', value: 12.5 },
      tax: { kind: 'valid', value: 1 },
      displayCurrency: 'GBP',
      rate: 0.85,
      rateDate: { kind: 'valid', value: Temporal.PlainDate.from('2026-12-01') },
      website: {
        kind: 'valid',
        value: { text: 'daenzoal29.com', href: 'https://daenzoal29.com/' },
      },
      purchasedAt: {
        kind: 'valid',
        value: { kind: 'dateTime', dateTime: Temporal.PlainDateTime.from('2026-12-01T20:15') },
      },
      participants: [{ id: ana, name: 'Ana', number: null, colorIdx: 3 }],
      items: [
        {
          id: 'fries',
          name: 'Frites',
          en: 'Fries',
          eur: { kind: 'valid', value: 4.5 },
          claims: { [ana]: true },
        },
      ],
    });
  });
});

describe('what phones stored before the room was made of parts', () => {
  it('reads no copy from format 4, whose rooms held tables and links', () => {
    const at = ['a', 1, 0];
    const format4 = {
      state: {
        format: 4,
        version: { a: 1 },
        values: { title: [{ value: 'Trattoria', at }] },
        tables: {
          people: {
            [`id:${ana}`]: {
              added: { after: null, given: { colour: 3 }, at },
              values: { name: [{ value: 'Ana', at }] },
              removed: false,
            },
          },
        },
        links: {},
      },
      log: [],
      compacted: { a: 1 },
    };

    expect(loadCopy(format4)).toBeNull();
  });
});

describe('a date in the room, and its website', () => {
  const seed = receiptSeedSchema.decode({
    title: 'Trattoria',
    items: [{ id: 'pain', name: 'Pain', en: 'Bread', eur: 3 }],
    total: 3,
    cardTipEur: 0,
    cashTipEur: 0,
    bankUsd: 0,
    roster: ['Ana'],
    website: 'daenzoal29.com',
    purchasedAt: '2026-12-01T20:15',
    currency: 'EUR',
    displayCurrency: 'USD',
    rate: 1.1,
    rateDate: '2026-12-01',
  });
  const seeded = edited(emptyCopy(), [{ kind: 'seed', seed, people: [ana] }]);
  const day = Temporal.PlainDate.from('2026-12-01');
  const shown = {
    website: {
      kind: 'valid',
      value: { text: 'daenzoal29.com', href: 'https://daenzoal29.com/' },
    },
    purchasedAt: {
      kind: 'valid',
      value: { kind: 'dateTime', dateTime: Temporal.PlainDateTime.from('2026-12-01T20:15') },
    },
    rateDate: { kind: 'valid', value: day },
  };
  /** `copy` as a device's storage gives it back. */
  function reloaded(copy: SharedCopy): SharedCopy {
    return loadCopy(structuredClone(storable(copy)))!;
  }

  it('holds each date as what it is, stored as a tagged object, and the website as its text', () => {
    expect(storedAt(seeded, ['details', 'website'])).toBe('daenzoal29.com');
    expect(storedAt(seeded, ['details', 'purchasedAt'])).toStrictEqual(shown.purchasedAt.value);
    expect(storedAt(seeded, ['details', 'exchange'])).toMatchObject({ date: day });
    expect(JSON.stringify(storable(seeded))).toContain(
      '{"$type":"Temporal.PlainDateTime","$value":"2026-12-01T20:15:00"}',
    );
    expect(JSON.stringify(storable(seeded))).toContain('"daenzoal29.com"');
    expect(JSON.stringify(storable(seeded))).not.toContain('"$type":"URL"');
    expect(JSON.stringify(storable(seeded))).toContain(
      '{"$type":"Temporal.PlainDate","$value":"2026-12-01"}',
    );
  });

  it('shows them where they’re written, on another phone, and after a reload', () => {
    const sent: unknown = JSON.parse(JSON.stringify(messageFor(seeded, {})));
    const whole: unknown = JSON.parse(JSON.stringify(messageFor(compact(seeded), {})));

    for (const copy of [
      seeded,
      receive(emptyCopy(), sent),
      receive(emptyCopy(), whole),
      reloaded(seeded),
    ]) {
      expect(showRoom(copy)).toMatchObject(shown);
    }
  });

  it('keeps each the same object after a change to something else, however the copy was made', () => {
    const read = roomReader();
    const before = read(seeded);
    const renamed = edited(seeded, [{ kind: 'renamePerson', person: ana, name: 'Anna' }]);
    const copies = [
      renamed,
      reloaded(renamed),
      joinCopies(renamed, reloaded(renamed)),
      receive(emptyCopy(), JSON.parse(JSON.stringify(messageFor(compact(renamed), {})))),
    ];

    for (const copy of copies) {
      const after = read(copy);
      expect(after.participants[0]?.name).toBe('Anna');
      expect(after.website).toBe(before.website);
      expect(after.purchasedAt).toBe(before.purchasedAt);
      expect(after.rateDate).toBe(before.rateDate);
    }
  });

  it('gives the rate’s date anew when it changes, and none when it’s cleared', () => {
    const read = roomReader();
    const before = read(seeded);
    const [eur, usd] = [currencyCodeSchema.decode('EUR'), currencyCodeSchema.decode('USD')];
    const later = Temporal.PlainDate.from('2026-12-02');
    const { rate } = before;
    const moved = edited(seeded, [
      { kind: 'setExchange', base: eur, to: { currency: usd, rate: rate!, date: later } },
    ]);
    const cleared = edited(seeded, [
      { kind: 'setExchange', base: eur, to: { currency: usd, rate: rate!, date: null } },
    ]);

    expect(read(moved).rateDate).toStrictEqual({ kind: 'valid', value: later });
    expect(read(moved).website).toBe(before.website);
    expect(read(reloaded(cleared)).rateDate).toStrictEqual({ kind: 'empty' });
    // None is stored as `''`, as the Yjs room stores it.
    expect(storedAt(cleared, ['details', 'exchange'])).toMatchObject({ date: '' });
  });

  it('shows whatever is there that isn’t one as unreadable, and keeps it stored', () => {
    /** `seeded` once a phone has written each of `details` as it is, with no check. */
    function written(details: Readonly<Record<string, unknown>>) {
      return recordRaw(
        seeded,
        'phone-b',
        Object.entries(details).map(
          ([name, value]) => ({ kind: 'set', path: ['details', name], value }) as const,
        ),
      )!;
    }
    const typed = written({ website: 'n/a', purchasedAt: '2026-12-01' });
    const later = { $type: 'Later.Kind', $value: 'x' };
    const other = written({
      // As an earlier version of this branch stored one.
      website: { text: 'a.example', url: { $type: 'URL', $value: 'https://b.example/' } },
      purchasedAt: later,
      exchange: { base: 'EUR', currency: 'USD', rate: 1.1, date: 7 },
    });
    const cleared = written({ website: '  ', purchasedAt: null });

    // Text is never read as a date here, though it would read as one.
    expect(showRoom(typed)).toMatchObject({
      website: { kind: 'invalid', raw: 'n/a' },
      purchasedAt: { kind: 'invalid', raw: '2026-12-01' },
    });
    expect(showRoom(other)).toMatchObject({
      website: { kind: 'invalid' },
      purchasedAt: { kind: 'invalid', raw: JSON.stringify(later) },
      rateDate: { kind: 'invalid', raw: '7' },
    });
    expect(showRoom(cleared)).toMatchObject({
      website: { kind: 'empty' },
      purchasedAt: { kind: 'empty' },
    });
    expect(storedAt(storable(other), ['details', 'purchasedAt'])).toStrictEqual(later);
  });

  it('leaves out what a receipt doesn’t print', () => {
    const {
      website: _w,
      purchasedAt: _p,
      rateDate: _r,
      displayCurrency: _d,
      rate: _rate,
      ...plain
    } = receiptSeedSchema.encode(seed);
    const bare = edited(emptyCopy(), [
      { kind: 'seed', seed: receiptSeedSchema.decode(plain), people: [ana] },
    ]);

    expect(storedAt(bare, ['details', 'website'])).toBeUndefined();
    expect(storable(bare)).toBe(bare);
    expect(showRoom(bare)).toMatchObject({
      website: { kind: 'empty' },
      purchasedAt: { kind: 'empty' },
      rateDate: { kind: 'empty' },
    });
  });
});

describe('a room a newer app changed', () => {
  /** What a copy that only stores and passes on gives of `copy`: the server's, say. */
  function passedOn(copy: SharedCopy): SharedCopy {
    return receive(emptyCopy(), messageFor(compact(copy), {}));
  }

  it('keeps what this app doesn’t know, and shows the rest', () => {
    const copy = recordRaw(room, 'newer', [
      { kind: 'set', path: ['fromNewerApp'], value: 20 },
      { kind: 'set', path: ['items', [fries], 'fromNewerApp'], value: 'shared' },
      { kind: 'add', path: ['fromNewerApp', ['s1']], after: null },
      { kind: 'add', path: ['details', 'fromNewerApp', ['member']] },
    ])!;

    expect(showRoom(copy)).toStrictEqual(showRoom(room));
    const given = passedOn(copy);
    expect(storedAt(given, ['fromNewerApp'])).toBe(20);
    expect(storedAt(given, ['items', [fries], 'fromNewerApp'])).toBe('shared');
    expect(given.state).toStrictEqual(compact(copy).state);
  });

  it('shows a part a newer app holds as another kind as though nothing were there, and keeps both', () => {
    // A list where this app has a value, a value where it has a list, and one where it has a record.
    const copy = recordRaw(room, 'newer', [
      { kind: 'add', path: ['details', 'title', ['a']], after: null },
      { kind: 'set', path: ['details', 'title', ['a'], 'text'], value: 'Newer' },
      { kind: 'set', path: ['people'], value: 'everyone' },
      { kind: 'set', path: ['details'], value: { title: 'Newer' } },
      { kind: 'set', path: ['items', [fries], 'claimedBy'], value: [ana] },
    ])!;

    expect(showRoom(copy)).toStrictEqual(showRoom(room));
    expect(passedOn(copy).state).toStrictEqual(compact(copy).state);
    // This app still writes its own kind beside the other.
    const renamed = editRoom(copy, 'phone-a', { kind: 'renamePerson', person: ana, name: 'Anna' })!;
    expect(showRoom(renamed).participants[0]).toMatchObject({ name: 'Anna' });
    expect(storedAt(renamed, ['people'])).toBe('everyone');
  });
});

describe('a large room', () => {
  it('fits in half the 1 MiB Convex stores in one document, with 200 items that 20 people all claim', () => {
    const people = Array.from({ length: 20 }, (_, n) => shortPersonIdFor(`guest ${String(n)}`));
    const items = Array.from({ length: 200 }, (_, n) =>
      itemIdSchema.parse(`item-${String(n)}-${shortPersonIdFor(String(n))}`),
    );
    const copy = edited(emptyCopy(), [
      receiptOf(items),
      ...adding(people),
      ...items.map((item) => ({ kind: 'claim', item, people, claimed: true }) as const),
    ]);
    const whole = messageFor(compact(copy), {});

    expect(JSON.stringify(whole).length).toBeLessThan(2 ** 19);
    expect(showRoom(receive(emptyCopy(), whole))).toStrictEqual(showRoom(copy));
    // 4,220 edits of a growing room take seconds with coverage on, and a loaded machine.
  }, 60_000);
});
