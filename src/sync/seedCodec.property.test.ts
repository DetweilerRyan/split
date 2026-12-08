import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { currencyCodeSchema, fromMinor, toMinor } from '../domain/money/currency';
import { receiptSeedSchema } from '../domain/receipt/receiptSeed';
import { hydrateFromSeed, seedUpdate } from './seedCodec';

// Ids that never start `item-`, the form an empty id is stored as, so every id stays distinct.
const itemId = fc.oneof(fc.constant(''), fc.stringMatching(/^[a-z0-9]{1,12}$/));
// Any price, fractions of a minor unit included, up to 1e11 either way: a KWD seed's items then
// add up to under 2^53 minor units, so the sum is exact and its total counts alike.
const item = fc.record({
  id: itemId,
  name: fc.string({ maxLength: 40 }),
  en: fc.string({ maxLength: 40 }),
  eur: fc.double({ min: -1e11, max: 1e11, noNaN: true }),
});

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
const amount = fc.double({ noNaN: true, noDefaultInfinity: true });
// A detail the room keeps, leaves out when blank, or trims.
const detail = fc.option(fc.constantFrom('', '  ', 'Via Roma 1', '  +39 06 1234 '), {
  nil: undefined,
});

// Every part hydration writes: items with and without ids, a roster with blank, repeated and
// look-alike names, each optional detail set, blank or left out, and the currencies with and
// without a display currency.
const seed = fc
  .record({
    title: fc.string({ minLength: 1, maxLength: 30 }),
    items: fc.uniqueArray(item, { selector: (i) => i.id, maxLength: 12 }),
    roster: fc.array(fc.constantFrom('Ana', 'ana', ' Ana ', 'Bo', '', '!!', 'Cy'), {
      maxLength: 6,
    }),
    cardTipEur: amount,
    cashTipEur: amount,
    bankUsd: amount,
    address: detail,
    phone: detail,
    currency: fc.option(fc.constantFrom('EUR', 'JPY', 'KWD'), { nil: undefined }),
    displayCurrency: fc.option(fc.constantFrom('USD', 'EUR'), { nil: undefined }),
  })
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

describe("a new room's document as one update", () => {
  it('holds what hydrating an empty room writes, for any seed', () => {
    fc.assert(
      fc.property(seed, (receipt) => {
        const hydrated = new Y.Doc();
        hydrateFromSeed(hydrated, receipt);
        const fromUpdate = new Y.Doc();

        Y.applyUpdate(fromUpdate, seedUpdate(receipt));
        // toEqual, not toStrictEqual: an item id such as "constructor" is an own key of the map's
        // JSON, which toStrictEqual compares as the object's type.
        for (const map of ['meta', 'participants', 'items', 'claims']) {
          expect(fromUpdate.getMap(map).toJSON()).toEqual(hydrated.getMap(map).toJSON());
        }
      }),
      {
        examples: [
          // Found by a soak run on #242.
          [constructorItem],
        ],
      },
    );
  });
});
