import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { maxAmount } from '../domain/money/amount';
import { currencyCodeSchema, fromMinor, toMinor } from '../domain/money/currency';
import { receiptSeedSchema } from '../domain/receipt/receiptSeed';
import { ReceiptStore } from './receiptStore';
import { seedUpdate } from './seedCodec';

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
        Y.applyUpdate(doc, seedUpdate(receiptSeed));
        const store = new ReceiptStore(doc);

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
