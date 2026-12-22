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
  readCopy,
  receive,
  record,
} from '@/utils/sharedDocument';

import { type RoomEdit, editRoom, showRoom } from './sharedRoom';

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
          {
            kind: 'addRow',
            table: 'people',
            id: ana,
            after: null,
            given: { colour },
            values: { name: 'Ana' },
          },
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
    function cells(values: Readonly<Record<string, unknown>>) {
      return Object.fromEntries(
        Object.entries(values).map(([key, value]) => [key, [{ value, at }]]),
      );
    }
    const exchange = { base: 'EUR', currency: 'GBP', rate: 0.85, date: '2026-12-01' };
    const storedRoom = {
      state: {
        format: 3,
        version: { a: 1 },
        values: cells({ title: 'Trattoria', currency: 'EUR', total: 12.5, tax: 1, exchange }),
        tables: {
          people: {
            [`id:${ana}`]: {
              added: { after: null, given: { colour: 3 }, at },
              values: cells({ name: 'Ana' }),
              removed: false,
            },
          },
          items: {
            'id:fries': {
              added: { after: null, given: {}, at },
              values: cells({ name: 'Frites', en: 'Fries', eur: 4.5 }),
              removed: false,
            },
          },
        },
        links: {
          claims: { [JSON.stringify(['items', 'fries', 'people', ana])]: cells({ a: true }).a },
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

describe('a room a newer app changed', () => {
  it('keeps what this app doesn’t know, and shows the rest', () => {
    const value = { kind: 'setValues', values: { fromNewerApp: 20 } } as const;
    const field = {
      kind: 'setRow',
      table: 'items',
      id: fries,
      values: { fromNewerApp: 'shared' },
    } as const;
    const row = { kind: 'addRow', table: 'fromNewerApp', id: 's1', given: {}, values: {} } as const;
    const copy = record(room, 'newer', [value, field, row])!;

    expect(showRoom(copy)).toStrictEqual(showRoom(room));
    const passedOn = readCopy(receive(emptyCopy(), messageFor(compact(copy), {})));
    expect(passedOn.values.fromNewerApp).toBe(20);
    expect(passedOn.rows('items')[0]?.values.fromNewerApp).toBe('shared');
    expect(passedOn.rows('fromNewerApp')).toHaveLength(1);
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
