import { assert, describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';

import { amountSchema } from '@/domain/money/amount';
import { currencyCodeSchema, defaultCurrencyCode } from '@/domain/money/currency';
import { computeReceiptMath } from '@/domain/receipt/math';
import { receiptSeedSchema } from '@/domain/receipt/receiptSeed';
import { itemIdSchema } from '@/domain/receipt/roomSnapshot';

import { ReceiptStore } from './receiptStore';
import { personIdNumbered, personIdsInTurn, storeOver } from './receiptStore.testing';
import { seedUpdate } from './seedCodec';

// The document's layout and its changes are the domain's, and src/domain/room/roomDocument's tests
// cover them. These cover what the store adds: publishing each change, and keeping what it read.

/** `n` decoded as an amount, as the app writes one. */
function amount(n: number) {
  return amountSchema(defaultCurrencyCode).decode(n);
}

describe('Yjs synchronization of a room the server wrote', () => {
  const sampleSeed = receiptSeedSchema.parse({
    title: 'Sample receipt',
    total: 12,
    cardTipEur: 0,
    cashTipEur: 0,
    bankUsd: 0,
    roster: ['Alex', 'Sam'],
    items: [
      { id: 'item-0', name: 'Coffee', en: 'Coffee', eur: 6 },
      { id: 'item-1', name: 'Tea', en: 'Tea', eur: 6 },
    ],
  });

  it('publishes nested item changes through the deep-observed store', () => {
    const doc = new Y.Doc();
    Y.applyUpdate(doc, seedUpdate(sampleSeed, personIdsInTurn()));
    const store = storeOver(doc);
    const listener = vi.fn();
    store.subscribe(listener);

    doc.getMap<Y.Map<unknown>>('items').get('item-0')?.set('name', 'Updated item');

    expect(listener).toHaveBeenCalled();
    expect(store.getSnapshot().items[0]?.name).toBe('Updated item');
    doc.destroy();
  });

  it('merges claims from peers that each loaded the room the server wrote', () => {
    const written = seedUpdate(sampleSeed, personIdsInTurn());
    const docA = new Y.Doc();
    const docB = new Y.Doc();
    Y.applyUpdate(docA, written);
    Y.applyUpdate(docB, written);

    const [alex, sam] = storeOver(docA)
      .getSnapshot()
      .participants.map(({ id }) => id);
    assert(alex !== undefined && sam !== undefined, 'the roster added Alex and Sam');
    storeOver(docA, 1).toggleClaim(itemIdSchema.parse('item-0'), alex);
    const onB = storeOver(docB, 2);
    onB.toggleClaim(itemIdSchema.parse('item-0'), sam);
    onB.toggleClaim(itemIdSchema.parse('item-1'), sam);

    Y.applyUpdate(docB, Y.encodeStateAsUpdate(docA));
    Y.applyUpdate(docA, Y.encodeStateAsUpdate(docB));

    const snapshotA = storeOver(docA).getSnapshot();
    const snapshotB = storeOver(docB).getSnapshot();
    expect(snapshotA).toEqual(snapshotB);
    expect(snapshotA.items.find((item) => item.id === 'item-0')?.claims).toEqual({
      [alex]: true,
      [sam]: true,
    });
    expect(snapshotA.items.find((item) => item.id === 'item-1')?.claims[sam]).toBe(true);

    const math = computeReceiptMath(snapshotA);
    expect(math.perPerson[alex]?.itemsSubtotal).toBe(3);
    expect(math.perPerson[sam]?.itemsSubtotal).toBe(9);
    docA.destroy();
    docB.destroy();
  });
});

describe("reading the room's details", () => {
  /** A store on a room with a card tip, a purchase time and one item. */
  function storeWithDetails() {
    const doc = new Y.Doc();
    const store = storeOver(doc);
    store.setMeta('cardTipEur', amount(2));
    doc.getMap('meta').set('purchasedAt', '2026-11-30');
    store.addItem('Soup', '', amount(4));
    return { doc, store };
  }

  it('reads a bigint a peer stored without throwing, as no rate', () => {
    const doc = new Y.Doc();
    const store = storeOver(doc);
    doc.getMap('meta').set('exchange', { currency: 'USD', rate: BigInt(10), date: '' });
    expect(store.getSnapshot().rate).toBeNull();
  });

  it('keeps the decoded details while only an item or a claim changes', () => {
    const { store } = storeWithDetails();
    const before = store.getSnapshot();
    const [soup] = before.items;
    assert(soup !== undefined, 'the room has an item');
    store.updateItem(soup.id, 'name', 'Broth');
    store.toggleClaim(soup.id, personIdNumbered(1));
    const after = store.getSnapshot();
    expect(after.items[0]?.name).toBe('Broth');
    expect(after.cardTipEur).toBe(before.cardTipEur);
    expect(after.purchasedAt).toBe(before.purchasedAt);
  });

  it('decodes the details afresh once a stored detail changes', () => {
    const { store } = storeWithDetails();
    const before = store.getSnapshot();
    store.setMeta('title', 'Lunch');
    const after = store.getSnapshot();
    expect(after.title).toBe('Lunch');
    expect(after.cardTipEur).not.toBe(before.cardTipEur);
    expect(after.cardTipEur).toStrictEqual(before.cardTipEur);
  });

  it('reads a detail changed from NaN to null afresh, though JSON writes both as null', () => {
    const doc = new Y.Doc();
    const store = storeOver(doc);
    doc.getMap('meta').set('cardTipEur', Number.NaN);
    expect(store.getSnapshot().cardTipEur).toStrictEqual({ kind: 'invalid', raw: 'NaN' });
    doc.getMap('meta').set('cardTipEur', null);
    expect(store.getSnapshot().cardTipEur).toStrictEqual({ kind: 'empty' });
  });
});

describe("changing the receipt's currency", () => {
  it('reads an amount past the new currency’s limit as unreadable, keeping it stored, and counts it as 0', () => {
    const doc = new Y.Doc();
    const store = storeOver(doc);
    const jpy = currencyCodeSchema.decode('JPY');
    const price = amountSchema(jpy).decode(20_000_000_000);
    store.setMeta('currency', jpy);
    store.setMeta('cardTipEur', price);
    store.addItem('Banquet', '', price);
    expect(store.getSnapshot().cardTipEur).toStrictEqual({ kind: 'valid', value: 20_000_000_000 });

    // KWD's limit is 10^10: the amounts stay stored, but no longer decode.
    store.setMeta('currency', currencyCodeSchema.decode('KWD'));
    const unreadable = { kind: 'invalid', raw: '20000000000' };
    const snapshot = store.getSnapshot();
    expect(snapshot.cardTipEur).toStrictEqual(unreadable);
    expect(snapshot.items.map(({ eur }) => eur)).toStrictEqual([unreadable]);
    expect(doc.getMap('meta').get('cardTipEur')).toBe(20_000_000_000);
    expect(computeReceiptMath(snapshot).grandTotal).toBe(0);

    // Changing back reads them again.
    store.setMeta('currency', jpy);
    expect(store.getSnapshot().items.map(({ eur }) => eur)).toStrictEqual([
      { kind: 'valid', value: 20_000_000_000 },
    ]);
  });
});

describe('the ids of what the store adds', () => {
  it('gives each added item the next id its source makes, and keys it by that id', () => {
    const doc = new Y.Doc();
    const ids = ['item-1764000000000-di', 'item-1764000000000-00ms4'].map((id) =>
      itemIdSchema.parse(id),
    );
    const store = new ReceiptStore(doc, {
      newItemId: () => ids.shift() ?? itemIdSchema.parse('none-left'),
      newPersonId: personIdsInTurn(),
    });

    store.addItem('Soup', '', amount(4));
    store.addItem('Bread', '', amount(3));

    expect(store.getSnapshot().items.map(({ id, name }) => [id, name])).toStrictEqual([
      ['item-1764000000000-di', 'Soup'],
      ['item-1764000000000-00ms4', 'Bread'],
    ]);
    expect([...doc.getMap('items').keys()].toSorted()).toStrictEqual([
      'item-1764000000000-00ms4',
      'item-1764000000000-di',
    ]);
  });

  it('gives each added person the next id its source makes, though two share a name', () => {
    const store = storeOver();

    store.addParticipant('Bob');
    store.addParticipant('Bob');

    expect(store.getSnapshot().participants).toStrictEqual([
      { id: personIdNumbered(1), name: 'Bob', number: null, colorIdx: 0 },
      { id: personIdNumbered(2), name: 'Bob', number: 2, colorIdx: 1 },
    ]);
  });
});

describe('renaming someone', () => {
  it('publishes the new name, keeping their id, colour and the number their place gives them', () => {
    const store = storeOver();
    store.addParticipant('Bob');
    const rob = store.addParticipant('Rob');
    assert(rob !== null);
    const published = vi.fn();
    store.subscribe(published);

    store.renameParticipant(rob.id, 'Bob');

    expect(published).toHaveBeenCalledOnce();
    expect(store.getSnapshot().participants).toStrictEqual([
      { id: personIdNumbered(1), name: 'Bob', number: null, colorIdx: 0 },
      { id: personIdNumbered(2), name: 'Bob', number: 2, colorIdx: 1 },
    ]);
  });
});
