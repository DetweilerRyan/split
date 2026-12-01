import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { receiptSeedSchema } from '../domain/receipt/receiptSeed';
import { ReceiptStore } from './receiptStore';

// Ids that never start `item-`, the form an empty id is stored as, so every id stays distinct.
const itemId = fc.oneof(fc.constant(''), fc.stringMatching(/^[a-z0-9]{1,12}$/));
const item = fc.record({
  id: itemId,
  name: fc.string({ maxLength: 40 }),
  en: fc.string({ maxLength: 40 }),
  eur: fc.double({ noNaN: true, noDefaultInfinity: true }),
});

const seed = fc.uniqueArray(item, { selector: (i) => i.id, maxLength: 20 }).map((items) =>
  receiptSeedSchema.parse({
    title: 'Lunch',
    cardTipEur: 0,
    cashTipEur: 0,
    bankUsd: 0,
    roster: [],
    items,
  }),
);

describe('reading a hydrated seed back', () => {
  it("lists one item per seed item, in the seed's order, with its id and name", () => {
    fc.assert(
      fc.property(seed, (receiptSeed) => {
        const store = new ReceiptStore(new Y.Doc());
        store.hydrateSeed(receiptSeed);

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
