import { expect } from 'vitest';

import { amountSchema, rateSchema } from '@/domain/money/amount';
import { currencyCodeSchema } from '@/domain/money/currency';
import { rateDateSchema } from '@/domain/money/rateDate';
import { receiptSeedSchema } from '@/domain/receipt/receiptSeed';
import { type ItemId, type ParticipantId, itemIdSchema } from '@/domain/receipt/roomSnapshot';
import { shortPersonIdFor } from '@/domain/receipt/roomSnapshot.testing';
import { type Draw, type Settled, describeMerging } from '@/utils/sharedDocument.testing';

import { type RoomEdit, type ShownRoom, editRoom, showRoom } from './sharedRoom';

// How a receipt's edits merge. A new kind of edit needs an entry in `edits`, which says how to make
// one; everything a merge must do is then checked for it. A business rule goes in `always` or
// `settled`.

const eur = currencyCodeSchema.decode('EUR');
const currencies = ['EUR', 'USD', 'JPY'].map((code) => currencyCodeSchema.decode(code));
const prices = [4, 12.5, -3, 0].map((price) => amountSchema(eur).decode(price));
const tips = [0, 5, 8.25].map((tip) => amountSchema(eur).decode(tip));
const names = ['Bob', 'bob', 'Ana', 'Zoë', '李', ' Cleo '];
const words = ['Wine', 'Pâtes', 'Bread', ''];

const ana = shortPersonIdFor('Ana');
const bob = shortPersonIdFor('Bob');
const fries = itemIdSchema.parse('fries');
const wine = itemIdSchema.parse('wine');

function anItem({ shown, pick }: Draw<ShownRoom>): ItemId {
  return pick(shown.items).id;
}

function aPerson({ shown, pick }: Draw<ShownRoom>): ParticipantId {
  return pick(shown.participants).id;
}

type Edits<K extends RoomEdit['kind']> = readonly Extract<RoomEdit, { readonly kind: K }>[];

/** The edits of one kind, in the order their stamps put them. */
function madeOf<K extends RoomEdit['kind']>(
  { made }: Settled<RoomEdit, ShownRoom>,
  kind: K,
): Edits<K> {
  return made.flatMap(({ edit }) => (edit.kind === kind ? [edit] : [])) as unknown as Edits<K>;
}

describeMerging<RoomEdit, ShownRoom>('a room', {
  edit: editRoom,
  show: showRoom,
  opening: [
    { kind: 'setDetails', details: { title: 'Trattoria', currency: eur } },
    { kind: 'addItem', item: fries, fields: { name: 'Frites', en: 'Fries', eur: prices[0]! } },
    { kind: 'addItem', item: wine, fields: { name: 'Vin', en: 'Wine', eur: prices[1]! } },
    { kind: 'addPerson', person: ana, name: 'Ana' },
    { kind: 'addPerson', person: bob, name: 'Bob' },
  ],
  edits: {
    addPerson: ({ pick, fresh }) => ({
      kind: 'addPerson',
      person: shortPersonIdFor(`person ${String(fresh)}`),
      name: pick(names),
    }),
    renamePerson: (draw) => ({
      kind: 'renamePerson',
      person: aPerson(draw),
      name: draw.pick(names),
    }),
    removePerson: (draw) => ({ kind: 'removePerson', person: aPerson(draw) }),
    addItem: ({ pick, fresh }) => ({
      kind: 'addItem',
      item: itemIdSchema.parse(`item-${String(fresh)}`),
      fields: { name: pick(words), en: pick(words), eur: pick(prices) },
    }),
    changeItem: (draw) => ({
      kind: 'changeItem',
      item: anItem(draw),
      fields: draw.pick([{ name: draw.pick(words) }, { eur: draw.pick(prices) }]),
    }),
    deleteItem: (draw) => ({ kind: 'deleteItem', item: anItem(draw) }),
    claim: (draw) => ({
      kind: 'claim',
      item: anItem(draw),
      people: draw.pick([[aPerson(draw)], draw.shown.participants.map(({ id }) => id)]),
      claimed: draw.pick([true, false]),
    }),
    setDetails: ({ pick }) => ({
      kind: 'setDetails',
      details: pick([
        { title: pick(words) },
        { total: pick([...prices, null]) },
        { tax: pick(tips), serviceCharge: pick(tips) },
        { cashTipEur: pick(tips), cardTipEur: pick(tips) },
        { bankUsd: pick(tips) },
        { currency: pick(currencies) },
      ]),
    }),
    setExchange: ({ shown, pick }) => ({
      kind: 'setExchange',
      base: shown.currency,
      to: pick([
        null,
        {
          currency: pick(currencies),
          rate: pick([rateSchema.decode(1.08), rateSchema.decode(150), null]),
          date: pick([rateDateSchema.decode('2026-12-01'), null]),
        },
      ]),
    }),
    seed: ({ pick, fresh }) => ({
      kind: 'seed',
      seed: receiptSeedSchema.decode({
        title: pick(words),
        currency: 'EUR',
        items: [{ id: `seed-${String(fresh)}`, name: 'Pain', en: 'Bread', eur: 3 }],
        total: 3,
        cardTipEur: 0,
        cashTipEur: 0,
        bankUsd: 0,
        roster: ['Dan', 'dan'],
      }),
      people: [shortPersonIdFor(`seeded ${String(fresh)}`)],
    }),
  },
  always: {
    'each item says for each person shown, and nobody else, whether they claim it': (shown) => {
      const people = shown.participants.map(({ id }) => id).toSorted();
      shown.items.forEach(({ claims }) => {
        expect(Object.keys(claims).toSorted()).toStrictEqual(people);
      });
    },
    'a rate is shown only beside a currency to convert to': ({ rate, displayCurrency }) => {
      if (rate !== null) expect(displayCurrency).not.toBeNull();
    },
  },
  settled: {
    'everyone added is shown, less those removed': (room) => {
      const removed = new Set(madeOf(room, 'removePerson').map(({ person }) => person));
      const added = [
        ...madeOf(room, 'addPerson').map(({ person }) => person),
        ...madeOf(room, 'seed').flatMap(({ people }) => people),
      ];
      expect(room.shown.participants.map(({ id }) => id).toSorted()).toStrictEqual(
        added.filter((id) => !removed.has(id)).toSorted(),
      );
    },
    'each person has the name they were last given': (room) => {
      room.shown.participants.forEach((shown) => {
        const last = room.shownOf(
          (edit) =>
            (edit.kind === 'addPerson' || edit.kind === 'renamePerson') && edit.person === shown.id,
        );
        if (last?.kind !== 'addPerson' && last?.kind !== 'renamePerson') return;
        expect(shown.name).toBe(last.name.trim());
      });
    },
    'each item has the price it was last given': (room) => {
      room.shown.items.forEach((item) => {
        const last = room.shownOf(
          (edit) =>
            (edit.kind === 'addItem' || edit.kind === 'changeItem') &&
            edit.item === item.id &&
            edit.fields.eur !== undefined,
        );
        if (last?.kind !== 'addItem' && last?.kind !== 'changeItem') return;
        expect(item.eur).toStrictEqual({ kind: 'valid', value: last.fields.eur });
      });
    },
    'each claim is as it was last made or taken back': (room) => {
      room.shown.items.forEach((item) => {
        room.shown.participants.forEach(({ id }) => {
          const last = room.shownOf(
            (edit) => edit.kind === 'claim' && edit.item === item.id && edit.people.includes(id),
          );
          expect(item.claims[id]).toBe(last?.kind === 'claim' ? last.claimed : false);
        });
      });
    },
    'a rate is the last one set, and only while the receipt is in the currency it’s from': (
      room,
    ) => {
      const last = room.shownOf((edit) => edit.kind === 'setExchange');
      if (last !== undefined && last.kind !== 'setExchange') return;
      const fits = last !== undefined && last.base === room.shown.currency;
      expect(room.shown.rate).toBe(fits ? (last.to?.rate ?? null) : null);
    },
    'each person joins in a colour nobody their phone listed has, while it lists under seven': ({
      shown,
      made,
    }) => {
      made.forEach(({ edit, before }) => {
        if (edit.kind !== 'addPerson' || before.participants.length >= 7) return;
        const joined = shown.participants.find(({ id }) => id === edit.person);
        if (joined === undefined) return;
        expect(before.participants.map(({ colorIdx }) => colorIdx)).not.toContain(joined.colorIdx);
      });
    },
  },
});
