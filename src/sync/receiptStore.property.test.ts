import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { maxAmount } from '../domain/money/amount';
import { currencyCodeSchema, fromMinor, toMinor } from '../domain/money/currency';
import { receiptSeedSchema } from '../domain/receipt/receiptSeed';
import { seedUpdate } from './seedCodec';
import { personIdsInTurn, storeOver } from './receiptStore.testing';

// Ids that never start `item-`, the form an empty id is stored as, so every id stays distinct.
const itemId = fc.oneof(fc.constant(''), fc.stringMatching(/^[a-z0-9]{1,12}$/));
// Any price in `currency`, USD when it names none, fractions of a minor unit included, up to a
// 20th of its limit either way: the 20 items a seed here holds at most then add up to a total
// within it.
function item(currency: string | undefined) {
  const most = maxAmount(currencyCodeSchema.decode(currency ?? 'USD')) / 20;
  return fc.record({
    id: itemId,
    name: fc.string({ maxLength: 40 }),
    en: fc.string({ maxLength: 40 }),
    eur: fc.double({ min: -most, max: most, noNaN: true }),
  });
}

/**
 * The total of a receipt in `currency`, USD when it names none, holding `items`: their sum, each
 * counted in whole minor units, as the receipt's printed lines would add up.
 */
function totalOf(items: readonly { readonly eur: number }[], currency: string | undefined): number {
  const code = currencyCodeSchema.decode(currency ?? 'USD');
  return fromMinor(
    items.reduce((sum, { eur }) => sum + toMinor(eur, code), 0),
    code,
  );
}

const seed = fc
  .option(fc.constantFrom('EUR', 'JPY', 'KWD'), { nil: undefined })
  .chain((currency) =>
    fc.record({
      items: fc.uniqueArray(item(currency), { selector: (i) => i.id, minLength: 1, maxLength: 20 }),
      currency: fc.constant(currency),
    }),
  )
  .map(({ items, currency }) =>
    receiptSeedSchema.parse({
      title: 'Lunch',
      ...(currency !== undefined ? { currency } : {}),
      total: totalOf(items, currency),
      cardTipEur: 0,
      cashTipEur: 0,
      bankUsd: 0,
      roster: [],
      items,
    }),
  );

describe('reading back a room the server wrote from a seed', () => {
  it("lists one item per seed item, in the seed's order, with its id and name", () => {
    fc.assert(
      fc.property(seed, (receiptSeed) => {
        const doc = new Y.Doc();
        Y.applyUpdate(doc, seedUpdate(receiptSeed, personIdsInTurn()));
        const store = storeOver(doc);

        expect(store.getSnapshot().items.map(({ id, name }) => ({ id, name }))).toStrictEqual(
          receiptSeed.items.map((seedItem, index) => ({
            // A receipt may print neither: the item is then stored by its place, as "Receipt Item".
            id: seedItem.id === '' ? `item-${index}` : seedItem.id,
            name: seedItem.name === '' ? 'Receipt Item' : seedItem.name,
          })),
        );
      }),
    );
  });
});

/** A phone's copy of a room: its document, and the store over it. */
type Phone = { readonly doc: Y.Doc; readonly store: ReturnType<typeof storeOver> };

/** What happens on the phones in a room, in turn: a join, a removal, or one phone hearing another. */
type Happening =
  | { readonly kind: 'join'; readonly phone: number; readonly name: string }
  | { readonly kind: 'remove'; readonly phone: number; readonly which: number }
  | { readonly kind: 'hear'; readonly phone: number; readonly from: number };

const PHONES = 4;
// Few names, in different scripts and cases, so two phones often add the same one or one already
// there, and ids tie, sort by code unit and collide.
const names = fc.constantFrom('Ana', 'ana', 'Ben', 'Zoë', 'Dana', 'Zoe', '李', 'Éva');
const phone = fc.nat({ max: PHONES - 1 });
const happening: fc.Arbitrary<Happening> = fc.oneof(
  fc.record({ kind: fc.constant('join' as const), phone, name: names }),
  fc.record({ kind: fc.constant('remove' as const), phone, which: fc.nat() }),
  fc.record({ kind: fc.constant('hear' as const), phone, from: phone }),
);

/**
 * Phones that each opened a room holding `roster`, written by the server, before any of them
 * changed it.
 */
function phonesOpening(roster: readonly string[]): readonly Phone[] {
  const written = seedUpdate(
    receiptSeedSchema.parse({
      title: 'Lunch',
      total: 4,
      cardTipEur: 0,
      cashTipEur: 0,
      bankUsd: 0,
      roster,
      items: [{ id: 'item-0', name: 'Fries', en: 'Fries', eur: 4 }],
    }),
    personIdsInTurn(),
  );
  return Array.from({ length: PHONES }, (_phone, index) => {
    const doc = new Y.Doc();
    Y.applyUpdate(doc, written);
    // The server is phone 0, so each of these makes ids of its own.
    return { doc, store: storeOver(doc, index + 1) };
  });
}

/** Has `phone` hear everything `from` holds. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a phone holds a Yjs document, which an update changes.
function hear(phone: Phone, from: Phone): void {
  Y.applyUpdate(phone.doc, Y.encodeStateAsUpdate(from.doc));
}

/** Makes `what` happen on `phones`. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a phone holds a Yjs document, which what happens changes.
function happen(phones: readonly Phone[], what: Happening): void {
  const on = phones[what.phone];
  if (on === undefined) throw new Error(`There is no phone ${what.phone}.`);
  switch (what.kind) {
    case 'join':
      on.store.addParticipant(what.name);
      return;
    case 'remove': {
      const { participants } = on.store.getSnapshot();
      const removed = participants[what.which % Math.max(participants.length, 1)];
      if (removed !== undefined) on.store.removeParticipant(removed.id);
      return;
    }
    case 'hear': {
      const from = phones[what.from];
      if (from !== undefined) hear(on, from);
    }
  }
}

const roster = fc.uniqueArray(names, { maxLength: 3, selector: (name) => name.toLowerCase() });

describe('listing the people on a receipt that several phones change at once', () => {
  it('lists the same people in the same order on every phone, once each has heard the others', () => {
    fc.assert(
      fc.property(roster, fc.array(happening, { maxLength: 30 }), (names, happenings) => {
        const phones = phonesOpening(names);
        happenings.forEach((what) => happen(phones, what));

        phones.forEach((phone) => phones.forEach((other) => hear(phone, other)));

        const [first, ...rest] = phones.map(({ store }) => store.getSnapshot().participants);
        rest.forEach((listed) => expect(listed).toStrictEqual(first));
      }),
    );
  });

  it('lists someone joining after everyone already on the receipt of the phone they join on', () => {
    fc.assert(
      fc.property(
        roster,
        fc.array(happening, { maxLength: 30 }),
        phone,
        names,
        (names, happenings, on, name) => {
          const phones = phonesOpening(names);
          happenings.forEach((what) => happen(phones, what));
          const { store } = phones[on] ?? { store: storeOver() };

          const joined = store.addParticipant(name);

          if (joined !== null)
            expect(store.getSnapshot().participants.at(-1)).toStrictEqual(joined);
        },
      ),
    );
  });
});
