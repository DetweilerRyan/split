import { afterEach, assert, describe, expect, expectTypeOf, it, vi } from 'vitest';
import * as Y from 'yjs';
import { amountSchema, rateSchema } from '../domain/money/amount';
import { currencyCodeSchema, defaultCurrencyCode } from '../domain/money/currency';
import { rateDateSchema } from '../domain/money/rateDate';
import { computeReceiptMath } from '../domain/receipt/math';
import { receiptSeedSchema } from '../domain/receipt/receiptSeed';
import { itemIdSchema, participantIdSchema } from '../domain/receipt/roomSnapshot';
import { seedUpdate } from './seedCodec';
import { type ClaimKey, ReceiptStore, claimKey } from './receiptStore';
import { storeOver } from './receiptStore.testing';

const alex = participantIdSchema.parse('p-alex');
const sam = participantIdSchema.parse('p-sam');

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
    Y.applyUpdate(doc, seedUpdate(sampleSeed));
    const store = storeOver(doc);
    const listener = vi.fn();
    store.subscribe(listener);

    doc.getMap<Y.Map<unknown>>('items').get('item-0')?.set('name', 'Updated item');

    expect(listener).toHaveBeenCalled();
    expect(store.getSnapshot().items[0]?.name).toBe('Updated item');
    doc.destroy();
  });

  it('merges claims from peers that each loaded the room the server wrote', () => {
    const written = seedUpdate(sampleSeed);
    const docA = new Y.Doc();
    const docB = new Y.Doc();
    Y.applyUpdate(docA, written);
    Y.applyUpdate(docB, written);

    docA.getMap<boolean>('claims').set('item-0::p-alex', true);
    docB.getMap<boolean>('claims').set('item-0::p-sam', true);
    docB.getMap<boolean>('claims').set('item-1::p-sam', true);

    Y.applyUpdate(docB, Y.encodeStateAsUpdate(docA));
    Y.applyUpdate(docA, Y.encodeStateAsUpdate(docB));

    const snapshotA = storeOver(docA).getSnapshot();
    const snapshotB = storeOver(docB).getSnapshot();
    expect(snapshotA).toEqual(snapshotB);
    expect(snapshotA.items.find((item) => item.id === 'item-0')?.claims).toEqual({
      'p-alex': true,
      'p-sam': true,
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
    doc.getMap('meta').set('rate', BigInt(10));
    expect(store.getSnapshot().rate).toBeNull();
  });

  it('keeps the decoded details while only an item or a claim changes', () => {
    const { store } = storeWithDetails();
    const before = store.getSnapshot();
    const [soup] = before.items;
    assert(soup !== undefined, 'the room has an item');
    store.updateItem(soup.id, 'name', 'Broth');
    store.toggleClaim(soup.id, alex);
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

describe("writing the room's details", () => {
  it('stores an amount as its number', () => {
    const doc = new Y.Doc();
    storeOver(doc).setMeta('cardTipEur', amountSchema(defaultCurrencyCode).decode('2.5'));
    expect(doc.getMap('meta').get('cardTipEur')).toBe(2.5);
  });

  it.each(['cashTipEur', 'bankUsd', 'tax', 'serviceCharge'] as const)(
    'stores %s as its number',
    (key) => {
      const doc = new Y.Doc();
      storeOver(doc).setMeta(key, amountSchema(defaultCurrencyCode).decode('7.25'));
      expect(doc.getMap('meta').get(key)).toBe(7.25);
    },
  );

  it('stores a total of 0 as 0, and no total as empty text, which reads back as none', () => {
    const doc = new Y.Doc();
    const store = storeOver(doc);
    store.setMeta('total', amount(0));
    expect(doc.getMap('meta').get('total')).toBe(0);
    expect(store.getSnapshot().total).toStrictEqual({ kind: 'valid', value: 0 });
    store.setMeta('total', null);
    expect(doc.getMap('meta').get('total')).toBe('');
    expect(store.getSnapshot().total).toStrictEqual({ kind: 'empty' });
  });

  it('stores a currency as its code', () => {
    const doc = new Y.Doc();
    storeOver(doc).setMeta('currency', currencyCodeSchema.decode('eur'));
    expect(doc.getMap('meta').get('currency')).toBe('EUR');
  });

  it("stores no display currency, rate or rate date as '', 0 and '', as older versions read them", () => {
    const doc = new Y.Doc();
    storeOver(doc).setExchangeRate(null, null, null);
    expect(doc.getMap('meta').toJSON()).toStrictEqual({
      displayCurrency: '',
      rate: 0,
      rateDate: '',
    });
  });

  it('stores a display currency as its code, a rate as its number and its date as YYYY-MM-DD', () => {
    const doc = new Y.Doc();
    storeOver(doc).setExchangeRate(
      currencyCodeSchema.decode('USD'),
      rateSchema.decode(1.08),
      rateDateSchema.decode('2026-11-30'),
    );
    expect(doc.getMap('meta').toJSON()).toStrictEqual({
      displayCurrency: 'USD',
      rate: 1.08,
      rateDate: '2026-11-30',
    });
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

describe('writing an item', () => {
  it("stores an item's price as its number", () => {
    const doc = new Y.Doc();
    const store = storeOver(doc);
    store.addItem('Soup', '', amount(4));
    const [soup] = store.getSnapshot().items;
    assert(soup !== undefined, 'the room has an item');

    store.updateItem(soup.id, 'eur', amountSchema(defaultCurrencyCode).decode('12.5'));

    expect(doc.getMap<Y.Map<unknown>>('items').get(soup.id)?.get('eur')).toBe(12.5);
  });

  it("stores an item's name and English name as written", () => {
    const doc = new Y.Doc();
    const store = storeOver(doc);
    store.addItem('Soup', '', amount(4));
    const [soup] = store.getSnapshot().items;
    assert(soup !== undefined, 'the room has an item');

    store.updateItem(soup.id, 'name', 'Sopa');
    store.updateItem(soup.id, 'en', 'Soup');

    const stored = doc.getMap<Y.Map<unknown>>('items').get(soup.id);
    expect([stored?.get('name'), stored?.get('en')]).toStrictEqual(['Sopa', 'Soup']);
  });

  it("stores an added item's price as its number", () => {
    const doc = new Y.Doc();
    storeOver(doc).addItem('Soup', 'Soup', amountSchema(defaultCurrencyCode).decode('4.25'));
    const [added] = [...doc.getMap<Y.Map<unknown>>('items').entries()];
    assert(added !== undefined, 'the item was added');
    const [id, stored] = added;
    expect(stored.toJSON()).toStrictEqual({
      id,
      name: 'Soup',
      en: 'Soup',
      eur: 4.25,
      order: 0,
    });
  });

  it('gives each added item the next id its source makes, and keys it by that id', () => {
    const doc = new Y.Doc();
    const ids = ['item-1764000000000-di', 'item-1764000000000-00ms4'].map((id) =>
      itemIdSchema.parse(id),
    );
    const store = new ReceiptStore(doc, () => ids.shift() ?? itemIdSchema.parse('none-left'));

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
});

describe('adding a participant', () => {
  it('returns the colour it stores for each participant', () => {
    const store = storeOver();
    const added = ['Alex', 'Sam', 'Jamie'].map((name) => store.addParticipant(name));
    expect(added).toEqual(store.getSnapshot().participants);
    expect(added.map((participant) => participant?.colorIdx)).toEqual([0, 1, 2]);
  });

  it('refuses a name with no letter or digit, and adds nobody', () => {
    const store = storeOver();
    expect(store.addParticipant('!!!')).toBeNull();
    expect(store.getSnapshot().participants).toEqual([]);
  });

  it('gives names in different non-Latin scripts different participants', () => {
    const store = storeOver();
    store.addParticipant('李');
    store.addParticipant('Мария');
    expect(store.getSnapshot().participants.map(({ id, name }) => ({ id, name }))).toEqual([
      { id: 'p-李', name: '李' },
      { id: 'p-мария', name: 'Мария' },
    ]);
  });

  it('refuses the name of a participant stored under an older id, and keeps their id', () => {
    const doc = new Y.Doc();
    const jose = new Y.Map<unknown>();
    jose.set('id', 'p-jos');
    jose.set('name', 'José');
    jose.set('colorIdx', 0);
    doc.getMap<Y.Map<unknown>>('participants').set('p-jos', jose);
    const store = storeOver(doc);

    expect(store.addParticipant('josé')).toBeNull();
    expect(store.getSnapshot().participants).toEqual([{ id: 'p-jos', name: 'José', colorIdx: 0 }]);
  });
});

/** A phone holding its own copy of the room in `doc`, as it stands now. */
function phoneWith(doc: Y.Doc): Y.Doc {
  const phone = new Y.Doc();
  Y.applyUpdate(phone, Y.encodeStateAsUpdate(doc));
  return phone;
}

/** The names a store lists, in its order. */
function namesListed(store: Pick<ReceiptStore, 'getSnapshot'>): readonly string[] {
  return store.getSnapshot().participants.map(({ name }) => name);
}

describe('listing the people on the receipt', () => {
  it('lists someone added after a removal after everyone still on the receipt', () => {
    const store = storeOver();
    ['Alice', 'Bob', 'Zed'].forEach((name) => store.addParticipant(name));
    store.removeParticipant(participantIdSchema.parse('p-bob'));

    store.addParticipant('Ann');

    expect(namesListed(store)).toStrictEqual(['Alice', 'Zed', 'Ann']);
  });

  it('lists a second join heard later above the first, when both joined before hearing of each other', () => {
    // The table in #397: Zoe and Dana each join on their own phone before either hears of the
    // other, and an onlooker hears Zoe first, then Dana.
    const room = new Y.Doc();
    const host = storeOver(room);
    host.addParticipant('Alice');
    host.addParticipant('Bob');
    const zoes = phoneWith(room);
    const danas = phoneWith(room);
    const onlookers = phoneWith(room);
    const onlooker = storeOver(onlookers);
    storeOver(zoes).addParticipant('Zoe');
    storeOver(danas).addParticipant('Dana');

    Y.applyUpdate(onlookers, Y.encodeStateAsUpdate(zoes));
    expect(namesListed(onlooker)).toStrictEqual(['Alice', 'Bob', 'Zoe']);
    Y.applyUpdate(onlookers, Y.encodeStateAsUpdate(danas));
    expect(namesListed(onlooker)).toStrictEqual(['Alice', 'Bob', 'Dana', 'Zoe']);
  });

  it('lists people by their order, an order that is not a number as 0, and by id when orders tie', () => {
    const doc = new Y.Doc();
    const participants = doc.getMap<Y.Map<unknown>>('participants');
    [
      { id: 'p-di', order: 1 },
      { id: 'p-cy', order: 'first' },
      { id: 'p-bo', order: 0 },
      { id: 'p-al', order: 1 },
    ].forEach(({ id, order }) => {
      participants.set(id, new Y.Map<unknown>(Object.entries({ id, colorIdx: 0, order })));
    });

    expect(
      storeOver(doc)
        .getSnapshot()
        .participants.map(({ id }) => id),
    ).toStrictEqual(['p-bo', 'p-cy', 'p-al', 'p-di']);
  });

  it('lists people stored before they had an order by colour, then id, and a newcomer after them', () => {
    const doc = new Y.Doc();
    const participants = doc.getMap<Y.Map<unknown>>('participants');
    [
      { id: 'p-cy', name: 'Cy', colorIdx: 1 },
      { id: 'p-bo', name: 'Bo', colorIdx: 0 },
      { id: 'p-al', name: 'Al', colorIdx: 1 },
    ].forEach((stored) => participants.set(stored.id, new Y.Map(Object.entries(stored))));
    const store = storeOver(doc);

    store.addParticipant('Ann');

    expect(namesListed(store)).toStrictEqual(['Bo', 'Al', 'Cy', 'Ann']);
  });
});

describe('removing a participant', () => {
  it("deletes their claims from the room, and keeps everyone else's", () => {
    const doc = new Y.Doc();
    const store = storeOver(doc);
    store.addItem('Pizza', '', amount(10));
    store.addItem('Bread', '', amount(3));
    const alex = store.addParticipant('Alex');
    const sam = store.addParticipant('Sam');
    const pizza = store.getSnapshot().items.find((item) => item.name === 'Pizza');
    const bread = store.getSnapshot().items.find((item) => item.name === 'Bread');
    assert(alex !== null && sam !== null && pizza !== undefined && bread !== undefined);
    store.setClaims(pizza.id, [alex.id, sam.id], true);
    store.toggleClaim(bread.id, sam.id);

    store.removeParticipant(sam.id);

    function claimsOf(name: string) {
      return store.getSnapshot().items.find((item) => item.name === name)?.claims;
    }
    expect(claimsOf('Pizza')).toStrictEqual({ [alex.id]: true });
    expect(claimsOf('Bread')).toStrictEqual({ [alex.id]: false });
    expect([...doc.getMap<boolean>('claims').keys()]).toStrictEqual([claimKey(pizza.id, alex.id)]);
  });
});

describe('ids stored in the document', () => {
  // A stored participant, item or claim whose id doesn't parse is left out of what the app
  // reads, with a warning, and the document is left as it is, as the owner chose on #124.
  afterEach(() => {
    vi.restoreAllMocks();
  });

  function storeParticipant(doc: Y.Doc, key: string, id: unknown, name: string) {
    const participant = new Y.Map<unknown>();
    participant.set('id', id);
    participant.set('name', name);
    participant.set('colorIdx', 0);
    doc.getMap<Y.Map<unknown>>('participants').set(key, participant);
  }

  function storeItem(doc: Y.Doc, key: string, id: unknown) {
    const item = new Y.Map<unknown>();
    item.set('id', id);
    item.set('name', 'Soup');
    item.set('eur', 4);
    item.set('order', 0);
    doc.getMap<Y.Map<unknown>>('items').set(key, item);
  }

  it("reads an id a peer stored as Y.Text by its text, rather than the entry's key", () => {
    const doc = new Y.Doc();
    storeParticipant(doc, 'p-sam', new Y.Text('p-sam'), 'Sam');
    storeParticipant(doc, 'key-not-an-id', new Y.Text('p-amy'), 'Amy');
    storeItem(doc, 'key-not-an-item', new Y.Text('item-0'));
    const snapshot = storeOver(doc).getSnapshot();
    expect(snapshot.participants.map(({ id }) => id).toSorted()).toEqual(['p-amy', 'p-sam']);
    expect(snapshot.items.map(({ id }) => id)).toEqual(['item-0']);
  });

  it('leaves out a participant stored as p-, and its claims, with a warning', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const doc = new Y.Doc();
    storeParticipant(doc, 'p-', 'p-', 'Мария');
    storeParticipant(doc, 'p-sam', 'p-sam', 'Sam');
    storeItem(doc, 'item-0', 'item-0');
    doc.getMap<boolean>('claims').set('item-0::p-', true);
    doc.getMap<boolean>('claims').set('item-0::p-sam', true);

    const snapshot = storeOver(doc).getSnapshot();

    expect(snapshot.participants).toEqual([{ id: 'p-sam', name: 'Sam', colorIdx: 0 }]);
    expect(snapshot.items[0]?.claims).toEqual({ 'p-sam': true });
    expect(warn).toHaveBeenCalledWith(
      'SplitSmart left out the participant stored as "p-", and its claims: that isn\'t a participant id.',
    );
    expect(doc.getMap('participants').has('p-')).toBe(true);
    expect(doc.getMap('claims').get('item-0::p-')).toBe(true);
  });

  it('leaves out a participant whose id field is a malformed string, under a good key', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const doc = new Y.Doc();
    storeParticipant(doc, 'p-sam', 'Sam Lee', 'Sam');

    expect(storeOver(doc).getSnapshot().participants).toEqual([]);
    expect(warn).toHaveBeenCalledWith(
      'SplitSmart left out the participant stored as "Sam Lee", and its claims: that isn\'t a participant id.',
    );
  });

  it("reads a participant whose id field isn't text by its key, as before ids had a type", () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const doc = new Y.Doc();
    storeParticipant(doc, 'p-sam', 42, 'Sam');

    expect(storeOver(doc).getSnapshot().participants).toEqual([
      { id: 'p-sam', name: 'Sam', colorIdx: 0 },
    ]);
    expect(warn).not.toHaveBeenCalled();
  });

  it('leaves out an item whose id is longer than 64 characters, with a warning', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const doc = new Y.Doc();
    const long = 'x'.repeat(65);
    storeItem(doc, long, long);
    storeItem(doc, 'item-0', 'item-0');

    const snapshot = storeOver(doc).getSnapshot();

    expect(snapshot.items.map(({ id }) => id)).toEqual(['item-0']);
    expect(warn).toHaveBeenCalledWith(
      `SplitSmart left out the item stored as "${long}", and its claims: that isn't an item id.`,
    );
    expect(doc.getMap('items').has(long)).toBe(true);
  });

  it('adds a participant whose name was stored under p-, since the one stored there is left out', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const doc = new Y.Doc();
    storeParticipant(doc, 'p-', 'p-', 'Мария');
    const store = storeOver(doc);

    expect(store.addParticipant('Мария')).toEqual({ id: 'p-мария', name: 'Мария', colorIdx: 1 });
    expect(store.getSnapshot().participants.map(({ id }) => id)).toEqual(['p-мария']);
  });

  it('skips an entry that is not a map, and reads a missing field as its fallback', () => {
    const doc = new Y.Doc();
    doc.getMap<unknown>('participants').set('p-ghost', 'not a map');
    doc.getMap<unknown>('items').set('item-ghost', 'not a map');
    const zoe = new Y.Map<unknown>();
    zoe.set('name', 'Zoe');
    doc.getMap<Y.Map<unknown>>('participants').set('p-zoe', zoe);
    storeParticipant(doc, 'p-amy', 'p-amy', 'Amy');
    const legacyClaims = new Y.Map<boolean>();
    const bread = new Y.Map<unknown>();
    bread.set('claims', legacyClaims);
    doc.getMap<Y.Map<unknown>>('items').set('bread', bread);
    legacyClaims.set('p-zoe', true);

    const snapshot = storeOver(doc).getSnapshot();

    expect(snapshot.participants).toEqual([
      { id: 'p-amy', name: 'Amy', colorIdx: 0 },
      { id: 'p-zoe', name: 'Zoe', colorIdx: 0 },
    ]);
    expect(snapshot.items).toEqual([
      {
        id: 'bread',
        name: 'Item',
        en: '',
        eur: { kind: 'empty' },
        order: 999,
        claims: { 'p-amy': false, 'p-zoe': true },
      },
    ]);
  });

  it('leaves an item entry that is not a map as it is, when a claim or a field is written to it', () => {
    const doc = new Y.Doc();
    doc.getMap<unknown>('items').set('item-ghost', 'not a map');
    const store = storeOver(doc);
    const ghost = itemIdSchema.parse('item-ghost');

    store.toggleClaim(ghost, sam);
    store.updateItem(ghost, 'name', 'Soup');

    expect(doc.getMap<unknown>('items').get('item-ghost')).toBe('not a map');
    expect([...doc.getMap<unknown>('claims').keys()]).toStrictEqual([]);
  });

  it('reads a participant with no name as Friend, and one with no order by colour, then id', () => {
    const doc = new Y.Doc();
    const participants = doc.getMap<Y.Map<unknown>>('participants');
    [
      { id: 'p-cy', colorIdx: 1 },
      { id: 'p-bo', colorIdx: 0 },
      { id: 'p-al', colorIdx: 1 },
    ].forEach(({ id, colorIdx }) => {
      const participant = new Y.Map<unknown>();
      participant.set('id', id);
      participant.set('colorIdx', colorIdx);
      participants.set(id, participant);
    });

    expect(storeOver(doc).getSnapshot().participants).toEqual([
      { id: 'p-bo', name: 'Friend', colorIdx: 0 },
      { id: 'p-al', name: 'Friend', colorIdx: 1 },
      { id: 'p-cy', name: 'Friend', colorIdx: 1 },
    ]);
  });

  it('orders items by order, an order that is not a number as 0, and by id when orders tie', () => {
    const doc = new Y.Doc();
    const items = doc.getMap<unknown>('items');
    [
      { id: 'item-d', order: 1 },
      { id: 'item-c', order: 'first' },
      { id: 'item-b', order: 0 },
      { id: 'item-a', order: 1 },
      { id: 'item-0', order: undefined },
    ].forEach(({ id, order }) => {
      const item = new Y.Map<unknown>();
      item.set('id', id);
      if (order !== undefined) item.set('order', order);
      items.set(id, item);
    });

    expect(
      storeOver(doc)
        .getSnapshot()
        .items.map(({ id }) => id),
    ).toEqual(['item-b', 'item-c', 'item-a', 'item-d', 'item-0']);
  });

  it("orders tied ids by code unit, as no language's collation does, so every peer agrees", () => {
    // English collation would give a, B, é, z; Danish puts å after z. Code units put capitals first.
    const doc = new Y.Doc();
    const items = doc.getMap<unknown>('items');
    for (const id of ['item-z', 'item-é', 'item-å', 'item-a', 'item-B']) {
      const item = new Y.Map<unknown>();
      item.set('id', id);
      item.set('order', 0);
      items.set(id, item);
    }

    expect(
      storeOver(doc)
        .getSnapshot()
        .items.map(({ id }) => id),
    ).toEqual(['item-B', 'item-a', 'item-z', 'item-å', 'item-é']);
  });

  it('reads a claim from the claims map over one stored on the item', () => {
    const doc = new Y.Doc();
    storeParticipant(doc, 'p-sam', 'p-sam', 'Sam');
    storeParticipant(doc, 'p-amy', 'p-amy', 'Amy');
    storeItem(doc, 'item-0', 'item-0');
    const legacyClaims = new Y.Map<boolean>();
    legacyClaims.set('p-sam', true);
    legacyClaims.set('p-amy', true);
    doc.getMap<Y.Map<unknown>>('items').get('item-0')?.set('claims', legacyClaims);
    doc.getMap<boolean>('claims').set('item-0::p-sam', false);

    expect(storeOver(doc).getSnapshot().items[0]?.claims).toEqual({
      'p-amy': true,
      'p-sam': false,
    });
  });

  it('claims with keys built from an item id and a participant id', () => {
    const store = storeOver();
    store.addParticipant('Sam');
    store.addItem('Soup', 'Soup', amount(4));
    const [item] = store.getSnapshot().items;
    assert(item !== undefined, 'the item was added');

    store.toggleClaim(item.id, sam);

    expect(claimKey(item.id, sam)).toBe(`${item.id}::p-sam`);
    expect(store.getSnapshot().items[0]?.claims).toEqual({ 'p-sam': true });
  });

  // Each @ts-expect-error fails `npm run typecheck` if the line it marks ever type-checks.
  it('rejects a plain string where a participant id, an item id or a claim key is meant', () => {
    const item = itemIdSchema.parse('item-0');

    expectTypeOf<ReceiptStore['toggleClaim']>().toBeCallableWith(item, sam);
    // @ts-expect-error a plain string is not an ItemId
    expectTypeOf<ReceiptStore['toggleClaim']>().toBeCallableWith('item-0', sam);
    // @ts-expect-error a plain string is not a ParticipantId
    expectTypeOf<ReceiptStore['toggleClaim']>().toBeCallableWith(item, 'p-sam');
    // @ts-expect-error a participant id is not an item id
    expectTypeOf<ReceiptStore['deleteItem']>().toBeCallableWith(sam);
    // @ts-expect-error a key written by hand is not a ClaimKey
    const handWritten: ClaimKey = 'item-0::p-sam';
    expect(handWritten).toBeTypeOf('string');
  });
});
