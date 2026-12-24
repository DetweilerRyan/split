import fc from 'fast-check';
import { expect, it } from 'vitest';
import * as Y from 'yjs';

import { amountSchema, rateSchema } from '@/domain/money/amount';
import { currencyCodeSchema } from '@/domain/money/currency';
import { rateDateSchema } from '@/domain/money/rateDate';
import { receiptSeedSchema } from '@/domain/receipt/receiptSeed';
import {
  type ChangeableAmount,
  type Participant,
  itemIdSchema,
  receiptItemFieldsSchema,
  roomMetaSchema,
} from '@/domain/receipt/roomSnapshot';
import { personIdFor } from '@/domain/receipt/roomSnapshot.testing';
import { type SharedCopy, emptyCopy } from '@/utils/shared-document/sharedDocument';

import * as today from './roomDocument';
import { type RoomEdit, editRoom, showRoom } from './sharedRoom';

// The room on Convex shows what the room on Yjs shows after the same edits, so the app's screens
// can move from one to the other unchanged. Only colours differ, which the new room stores. Delete
// this with roomDocument.ts.

const eur = currencyCodeSchema.decode('EUR');
const jpy = currencyCodeSchema.decode('JPY');
const tip = fc.constantFrom(0, 5.25).map((value) => amountSchema(eur).decode(value));
const person = fc.constantFrom('a', 'b', 'c').map(personIdFor);
const item = fc.constantFrom('fries', 'wine').map((id) => itemIdSchema.parse(id));
const name = fc.constantFrom('Bob', 'bob', ' Ana ', '李', '?');
const currency = fc.constantFrom(eur, jpy);

function edit<K extends RoomEdit['kind'], T extends object>(
  kind: K,
  fields: { readonly [F in keyof T]: fc.Arbitrary<T[F]> },
) {
  return fc.record<T>(fields).map((drawn) => ({ kind, ...drawn }));
}

const edits: fc.Arbitrary<RoomEdit> = fc.oneof(
  edit('addPerson', { person, name }),
  edit('renamePerson', { person, name }),
  edit('removePerson', { person }),
  edit('claim', {
    item,
    people: fc.uniqueArray(person, { minLength: 1 }),
    claimed: fc.boolean(),
  }),
  edit('setAmount', {
    key: fc.constantFrom<ChangeableAmount>('cardTipEur', 'cashTipEur', 'bankUsd'),
    amount: tip,
  }),
  edit('setExchange', {
    base: currency,
    to: fc.option(
      fc.record({
        currency,
        rate: fc.constantFrom(null, rateSchema.decode(1.08)),
        date: fc.constantFrom(null, rateDateSchema.decode('2026-12-01')),
      }),
    ),
  }),
);

/** Makes `change` to a Yjs room, as the app's store does. */
function makeToday(doc: Y.Doc, change: RoomEdit): void {
  switch (change.kind) {
    case 'addPerson':
      today.addPerson(doc, change.name, change.person);
      return;
    case 'renamePerson':
      today.renamePerson(doc, change.person, change.name);
      return;
    case 'removePerson':
      today.removePerson(doc, change.person);
      return;
    case 'claim':
      today.setClaims(doc, change.item, change.people, change.claimed);
      return;
    case 'setAmount':
      today.setMeta(doc, change.key, change.amount);
      return;
    case 'setExchange': {
      const {
        currency: code,
        rate,
        date,
      } = change.to ?? { currency: null, rate: null, date: null };
      today.setExchange(doc, change.base, code, rate, date);
      return;
    }
    case 'seed':
      throw new Error('A seeded room has its own test.');
  }
}

/** What the app's screens show of a Yjs room. */
function showToday(doc: Y.Doc) {
  const details = roomMetaSchema.parse(today.storedMeta(doc));
  const participants = today.readPeople(doc);
  const fields = receiptItemFieldsSchema(details.currency);
  const items = today.readItems(doc, (stored) => fields.parse(stored), participants);
  return { ...details, participants: withoutColours(participants), items };
}

function withoutColours(people: readonly Participant[]) {
  return people.map(({ id, name: shown, number }) => ({ id, name: shown, number }));
}

/** What the same screens show of a room on the new layout. */
function showNew(copy: SharedCopy) {
  const room = showRoom(copy);
  return { ...room, participants: withoutColours(room.participants) };
}

/** A receipt with two items, which recorded the tips given, or neither when they're 0. */
function receipt(cardTipEur: number, cashTipEur: number) {
  return receiptSeedSchema.decode({
    title: 'Trattoria',
    currency: 'EUR',
    items: [
      { id: 'fries', name: 'Frites', en: 'Fries', eur: 4 },
      { id: 'wine', name: 'Vin', en: 'Wine', eur: 6 },
    ],
    total: 10,
    cardTipEur,
    cashTipEur,
    bankUsd: 0,
    roster: [],
  });
}

it('shows what the Yjs room shows after each of the same edits', () => {
  const tips = fc.constantFrom(0, 2);
  fc.assert(
    fc.property(tips, tips, fc.array(edits, { maxLength: 30 }), (card, cash, made) => {
      const seed = receipt(card, cash);
      const doc = new Y.Doc();
      today.seedRoom(doc, seed, () => personIdFor('nobody'));
      let copy = editRoom(emptyCopy(), 'phone', { kind: 'seed', seed, people: [] })!;
      for (const each of made) {
        const next = editRoom(copy, 'phone', each);
        // The app never offers an edit the new room refuses, such as of a person who isn't shown.
        // But for a tip the receipt recorded, which the Yjs room leaves as it is too.
        if (next === null && each.kind !== 'setAmount') continue;
        copy = next ?? copy;
        makeToday(doc, each);
        expect(showNew(copy)).toStrictEqual(showToday(doc));
      }
    }),
  );
});

it('shows what the Yjs room shows when both start from the same receipt', () => {
  const printed = fc.option(fc.constantFrom('', ' ', 'Via Roma 1'), { nil: undefined });
  const charge = fc.option(fc.constantFrom(0, 2.5), { nil: undefined });
  const seeds = fc.record({
    title: fc.constantFrom('', 'Trattoria'),
    address: printed,
    mealType: printed,
    tax: charge,
    serviceCharge: charge,
    cardTipEur: fc.constantFrom(0, 3),
    cashTipEur: fc.constantFrom(0, 1),
    bankUsd: fc.constantFrom(0, 33),
    currency: fc.constantFrom('EUR', 'JPY', undefined),
    displayCurrency: fc.constantFrom('GBP', undefined),
    rate: fc.constantFrom(1.5, undefined),
    roster: fc.array(fc.constantFrom('Ana', 'ana', ' Bob ', 'Bob 2', '?', '')),
    items: fc.uniqueArray(
      fc.record({
        id: fc.constantFrom('a', 'b', 'c', ''),
        name: fc.constantFrom('', 'Vin'),
        en: fc.constantFrom('', 'Wine'),
        eur: fc.constantFrom(4, -1),
      }),
      { selector: ({ id }) => id, minLength: 1 },
    ),
  });
  fc.assert(
    fc.property(seeds, (written) => {
      // A receipt's printed total has to be what its lines add up to.
      const lines = [
        written.tax ?? 0,
        written.serviceCharge ?? 0,
        ...written.items.map(({ eur: paid }) => paid),
      ];
      const total = lines.reduce<number>((sum, line) => sum + line, 0);
      const seed = receiptSeedSchema.decode({ ...written, total });
      const ids = written.roster.map((_, index) => personIdFor(`person ${String(index)}`));
      const doc = new Y.Doc();
      const unused = ids.values();
      today.seedRoom(doc, seed, () => unused.next().value!);
      const copy = editRoom(emptyCopy(), 'phone', { kind: 'seed', seed, people: ids });

      expect(showNew(copy!)).toStrictEqual(showToday(doc));
    }),
  );
});
