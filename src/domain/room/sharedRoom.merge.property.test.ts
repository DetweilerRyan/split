import { expect } from 'vitest';

import { amountSchema, rateSchema } from '@/domain/money/amount';
import { currencyCodeSchema } from '@/domain/money/currency';
import { rateDateSchema } from '@/domain/money/rateDate';
import { receiptSeedSchema } from '@/domain/receipt/receiptSeed';
import type { ChangeableAmount, ItemId, ParticipantId } from '@/domain/receipt/roomSnapshot';
import { shortPersonIdFor } from '@/domain/receipt/roomSnapshot.testing';
import {
  type Draw,
  type Settled,
  describeMerging,
} from '@/utils/shared-document/sharedDocument.testing';

import { type RoomEdit, type ShownRoom, editRoom, showRoom } from './sharedRoom';

// How a receipt's edits merge. A new kind of edit needs an entry in `edits`, which says how to make
// one; everything a merge must do is then checked for it. A business rule goes in `always` or
// `settled`.

const eur = currencyCodeSchema.decode('EUR');
const currencies = ['EUR', 'USD', 'JPY'].map((code) => currencyCodeSchema.decode(code));
const tips = [0, 5, 8.25].map((tip) => amountSchema(eur).decode(tip));
const names = ['Bob', 'bob', 'Ana', 'Zoë', '李', ' Cleo '];
const words = ['Wine', 'Pâtes', 'Bread', ''];

const ana = shortPersonIdFor('Ana');
const bob = shortPersonIdFor('Bob');
// A receipt that recorded no tip, so each can still be set. Nobody changes its items (#499).
const receipt = receiptSeedSchema.decode({
  title: 'Trattoria',
  currency: 'EUR',
  items: [
    { id: 'fries', name: 'Frites', en: 'Fries', eur: 4 },
    { id: 'wine', name: 'Vin', en: 'Wine', eur: 12.5 },
  ],
  total: 16.5,
  cardTipEur: 0,
  cashTipEur: 0,
  bankUsd: 0,
  roster: [],
});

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
    { kind: 'seed', seed: receipt, people: [] },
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
    claim: (draw) => ({
      kind: 'claim',
      item: anItem(draw),
      people: draw.pick([[aPerson(draw)], draw.shown.participants.map(({ id }) => id)]),
      claimed: draw.pick([true, false]),
    }),
    setAmount: ({ pick }) => ({
      kind: 'setAmount',
      key: pick<ChangeableAmount>(['cardTipEur', 'cashTipEur', 'bankUsd']),
      amount: pick(tips),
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
        // A URL, and a date or a date and time, which two seeds may each set at once.
        website: pick(['daenzoal29.com', 'https://a.example/menu', '']),
        purchasedAt: pick(['2026-12-01T20:15', '2026-12-02', '']),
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
    'each item is as its receipt printed it': (room) => {
      const printed = [receipt, ...madeOf(room, 'seed').map(({ seed }) => seed)].flatMap(
        ({ items }) => items,
      );
      room.shown.items.forEach((item) => {
        const from = printed.find(({ id }) => id === item.id);
        expect(item.eur).toStrictEqual({ kind: 'valid', value: from?.eur });
      });
    },
    'each tip is as it was last set, since the last receipt': (room) => {
      for (const key of ['cardTipEur', 'cashTipEur'] as const) {
        const last = room.shownOf(
          (edit) => edit.kind === 'seed' || (edit.kind === 'setAmount' && edit.key === key),
        );
        // A later receipt sets each tip again, to what it printed.
        if (last?.kind !== 'setAmount') continue;
        expect(room.shown[key]).toStrictEqual({ kind: 'valid', value: last.amount });
      }
    },
    'each claim is as it was last made or taken back, and made when both were done at once': (
      room,
    ) => {
      room.shown.items.forEach((item) => {
        room.shown.participants.forEach(({ id }) => {
          const last = room.unreplacedOf(
            (edit) => edit.kind === 'claim' && edit.item === item.id && edit.people.includes(id),
          );
          expect(item.claims[id]).toBe(last.some((edit) => edit.kind === 'claim' && edit.claimed));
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
