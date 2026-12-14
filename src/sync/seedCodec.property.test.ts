import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { maxAmount } from '../domain/money/amount';
import { currencyCodeSchema, fromMinor, toMinor } from '../domain/money/currency';
import { type ReceiptSeed, receiptSeedSchema } from '../domain/receipt/receiptSeed';
import { nameKey } from '../domain/receipt/roomSnapshot';
import { readPeople } from '../domain/room/roomDocument';
import { personIdsInTurn } from './receiptStore.testing';
import { seedUpdate } from './seedCodec';

// Ids that never start `item-`, the form an empty id is stored as, so every id stays distinct.
const itemId = fc.oneof(fc.constant(''), fc.stringMatching(/^[a-z0-9]{1,12}$/));
/** Any amount, fractions of a minor unit included, up to `limit` either way. */
function amountUpTo(limit: number) {
  return fc.double({ min: -limit, max: limit, noNaN: true });
}

/** Any tip, fractions of a minor unit included, from 0 to `limit`. */
function tipUpTo(limit: number) {
  return fc.double({ min: 0, max: limit, noNaN: true });
}

/** The limit of an amount in `currency`, USD when it names none. */
function limitIn(currency: string | undefined): number {
  return maxAmount(currencyCodeSchema.decode(currency ?? 'USD'));
}

// Any price up to a 12th of its currency's limit either way: the 12 items a seed here holds at
// most then add up to a total within it.
function item(limit: number) {
  return fc.record({
    id: itemId,
    name: fc.string({ maxLength: 40 }),
    en: fc.string({ maxLength: 40 }),
    eur: amountUpTo(limit / 12),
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
// A detail the room keeps, leaves out when blank, or trims.
const detail = fc.option(fc.constantFrom('', '  ', 'Via Roma 1', '  +39 06 1234 '), {
  nil: undefined,
});

// A rate the seed may give, or none.
const rate = fc.option(fc.double({ min: 0.001, max: 1e6, noNaN: true }), { nil: undefined });
// A rate's date, blank, or none.
const rateDate = fc.option(fc.constantFrom('', ' ', '2026-11-30', ' 2026-11-30 '), {
  nil: undefined,
});

// A website as printed, blank, or none.
const website = fc.option(
  fc.constantFrom('', '  ', 'daenzoal29.com', ' https://daenzoal29.com/menu '),
  { nil: undefined },
);
// When the meal was paid, with or without a time, blank, or none.
const purchasedAt = fc.option(fc.constantFrom('', '  ', '2026-11-24', ' 2026-11-24 19:30 '), {
  nil: undefined,
});

// Every part the room is written from: items with and without ids, a roster with blank, repeated
// and look-alike names, each optional detail set, blank or left out, and the currencies with and
// without a display currency, a rate and its date.
// Each amount is within its currency's limit, and each tip 0 or more. The bank charge is in USD or EUR, the display
// currencies here, both with 2 decimals.
const seed = fc
  .option(fc.constantFrom('EUR', 'JPY', 'KWD'), { nil: undefined })
  .chain((currency) =>
    fc.record({
      title: fc.string({ minLength: 1, maxLength: 30 }),
      items: fc.uniqueArray(item(limitIn(currency)), {
        selector: (i) => i.id,
        minLength: 1,
        maxLength: 12,
      }),
      roster: fc.array(fc.constantFrom('Ana', 'ana', ' Ana ', 'Bo', '', '!!', 'Cy'), {
        maxLength: 6,
      }),
      cardTipEur: tipUpTo(limitIn(currency)),
      cashTipEur: tipUpTo(limitIn(currency)),
      bankUsd: amountUpTo(limitIn('USD')),
      address: detail,
      phone: detail,
      website,
      purchasedAt,
      mealType: detail,
      currency: fc.constant(currency),
      displayCurrency: fc.option(fc.constantFrom('USD', 'EUR'), { nil: undefined }),
      rate,
      rateDate,
    }),
  )
  .map((written) =>
    receiptSeedSchema.parse({ ...written, total: totalOf(written.items, written.currency) }),
  );

/** A seed whose one item's id is "constructor", a key every object has. */
const constructorItem = receiptSeedSchema.parse({
  title: ' ',
  total: 0,
  cardTipEur: 0,
  cashTipEur: 0,
  bankUsd: 0,
  roster: [],
  items: [{ id: 'constructor', name: '', en: '', eur: 0 }],
});

/** The room the server writes for `receipt`, as a browser that joins it reads it. */
function roomFrom(receipt: ReceiptSeed): Y.Doc {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, seedUpdate(receipt, personIdsInTurn()));
  return doc;
}

/** A map stored in the room's `map`, as JSON, `undefined` when it holds none under `key`. */
function storedJson(doc: Y.Doc, map: string, key: string): unknown {
  const stored = doc.getMap<unknown>(map).get(key);
  return stored instanceof Y.Map ? stored.toJSON() : undefined;
}

describe("a new room's document as one update", () => {
  it("holds each of the seed's items under its id, in the seed's order, and nothing else", () => {
    fc.assert(
      fc.property(seed, (receipt) => {
        const doc = roomFrom(receipt);

        const { items } = receiptSeedSchema.encode(receipt);
        expect(doc.getMap('items').size).toBe(items.length);
        expect(doc.getArray('itemOrder').toArray()).toStrictEqual(items.map(({ id }) => id));
        items.forEach(({ id, name, en, eur }) => {
          // toEqual, not toStrictEqual: an item id such as "constructor" is an own key of the
          // map's JSON, which toStrictEqual compares as the object's type.
          expect(storedJson(doc, 'items', id)).toEqual({
            // A receipt may print no name: the item is then stored as "Receipt Item".
            name: name !== '' ? name : 'Receipt Item',
            en,
            eur,
          });
        });
        expect(doc.getMap('claims').size).toBe(0);
      }),
      {
        examples: [
          // Found by a soak run on #242.
          [constructorItem],
        ],
      },
    );
  });

  it('holds one person for each name the roster gives, however often, in its order, as first written', () => {
    fc.assert(
      fc.property(seed, (receipt) => {
        const doc = roomFrom(receipt);

        const named = receipt.roster.filter((name) => nameKey(name) !== null);
        const firsts = named.filter(
          (name, index) => named.findIndex((other) => nameKey(other) === nameKey(name)) === index,
        );
        expect(readPeople(doc).map(({ name }) => name)).toStrictEqual(
          firsts.map((name) => name.trim()),
        );
        expect(doc.getArray('joinOrder').length).toBe(firsts.length);
      }),
    );
  });

  it("holds the seed's title, total, tips and currency, USD when it names none", () => {
    fc.assert(
      fc.property(seed, (receipt) => {
        const meta = roomFrom(receipt).getMap('meta');

        const stored = receiptSeedSchema.encode(receipt);
        expect({
          title: meta.get('title'),
          total: meta.get('total'),
          cardTipEur: meta.get('cardTipEur'),
          cashTipEur: meta.get('cashTipEur'),
          bankUsd: meta.get('bankUsd'),
          currency: meta.get('currency'),
        }).toStrictEqual({
          title: stored.title,
          total: stored.total,
          cardTipEur: stored.cardTipEur,
          cashTipEur: stored.cashTipEur,
          bankUsd: stored.bankUsd,
          currency: stored.currency ?? 'USD',
        });
      }),
    );
  });

  it('holds each detail trimmed, and leaves out one that is blank or missing', () => {
    fc.assert(
      fc.property(seed, (receipt) => {
        const meta = roomFrom(receipt).getMap('meta');

        const stored = receiptSeedSchema.encode(receipt);
        for (const key of ['address', 'phone', 'website', 'purchasedAt', 'mealType'] as const) {
          const trimmed = stored[key]?.trim() ?? '';
          expect(meta.get(key)).toBe(trimmed !== '' ? trimmed : undefined);
        }
      }),
    );
  });

  it('holds the exchange, as one value, only when the seed has a display currency', () => {
    fc.assert(
      fc.property(seed, (receipt) => {
        const meta = roomFrom(receipt).getMap('meta');

        const stored = receiptSeedSchema.encode(receipt);
        expect(meta.get('exchange')).toStrictEqual(
          // A missing rate is stored as 0, and a missing date as no date.
          stored.displayCurrency !== undefined
            ? {
                base: stored.currency ?? 'USD',
                currency: stored.displayCurrency,
                rate: stored.rate ?? 0,
                date: stored.rateDate ?? '',
              }
            : undefined,
        );
      }),
    );
  });
});
