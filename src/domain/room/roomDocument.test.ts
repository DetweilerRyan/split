import { afterEach, assert, describe, expect, expectTypeOf, it, vi } from 'vitest';
import * as Y from 'yjs';

import { amountSchema, rateSchema } from '@/domain/money/amount';
import { currencyCodeSchema, defaultCurrencyCode } from '@/domain/money/currency';
import { rateDateSchema } from '@/domain/money/rateDate';
import { type ParticipantId, participantIdSchema } from '@/domain/receipt/participantId';
import { receiptSeedSchema } from '@/domain/receipt/receiptSeed';
import {
  type ItemId,
  itemIdSchema,
  receiptItemFieldsSchema,
  roomMetaSchema,
  shownName,
} from '@/domain/receipt/roomSnapshot';

import {
  type ClaimKey,
  addPerson,
  claimKey,
  readItems,
  readPeople,
  removePerson,
  renamePerson,
  seedRoom,
  setClaims,
  setExchange,
  setMeta,
  storedMeta,
  toggleClaim,
} from './roomDocument';

/** The person id numbered `n`, in the room's own form. */
function person(n: number): ParticipantId {
  return participantIdSchema.parse(
    `urn:split:person:00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}`,
  );
}

function item(id: string): ItemId {
  return itemIdSchema.parse(id);
}

/** Has `doc` hold an item under `id`, last in the order, as the server stores one. */
function holdItem(
  doc: Y.Doc,
  id: ItemId,
  fields: { readonly name: string; readonly en: string; readonly eur: number },
): void {
  doc.getMap('items').set(id, new Y.Map<unknown>(Object.entries(fields)));
  doc.getArray('itemOrder').push([id]);
}

/** `n` decoded as an amount, as the app writes one. */
function amount(n: number) {
  return amountSchema(defaultCurrencyCode).decode(n);
}

const fieldsSchema = receiptItemFieldsSchema(defaultCurrencyCode);

/** The items the room lists, with who claims each. */
function itemsIn(doc: Y.Doc) {
  return readItems(doc, (stored) => fieldsSchema.parse(stored), readPeople(doc));
}

/** The names the room lists, in its order. */
/** The names `doc`'s people are shown by, in order. */
function namesIn(doc: Y.Doc): readonly string[] {
  return readPeople(doc).map(shownName);
}

/** A copy of `doc` as another phone holds it now. */
function phoneWith(doc: Y.Doc): Y.Doc {
  const phone = new Y.Doc();
  Y.applyUpdate(phone, Y.encodeStateAsUpdate(doc));
  return phone;
}

/** Has each of `docs` hear all the others. */
function hearEachOther(...docs: readonly Y.Doc[]): void {
  docs.forEach((doc) => docs.forEach((other) => Y.applyUpdate(doc, Y.encodeStateAsUpdate(other))));
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('adding a person', () => {
  it('stores their name as typed, trimmed, under their id, and their id at the end of the join order', () => {
    const doc = new Y.Doc();
    addPerson(doc, 'Alex', person(1));
    addPerson(doc, '  Sam ', person(2));

    expect(doc.getMap('persons').toJSON()).toStrictEqual({
      [person(1)]: { name: 'Alex' },
      [person(2)]: { name: 'Sam' },
    });
    expect(doc.getArray('joinOrder').toArray()).toStrictEqual([person(1), person(2)]);
  });

  it('returns each person as the room lists them, coloured by where they joined', () => {
    const doc = new Y.Doc();
    const added = ['Alex', 'Sam', 'Jamie'].map((name, index) =>
      addPerson(doc, name, person(index)),
    );

    expect(added).toStrictEqual(readPeople(doc));
    expect(added.map((added) => added?.colorIdx)).toStrictEqual([0, 1, 2]);
  });

  it('wraps the colours after the seventh person', () => {
    const doc = new Y.Doc();
    Array.from({ length: 8 }, (_, index) => addPerson(doc, `A${index}`, person(index)));

    expect(readPeople(doc).map(({ colorIdx }) => colorIdx)).toStrictEqual([0, 1, 2, 3, 4, 5, 6, 0]);
  });

  it('refuses a name with no letter or digit, and adds nobody', () => {
    const doc = new Y.Doc();

    expect(addPerson(doc, '!!!', person(1))).toBeNull();
    expect(readPeople(doc)).toStrictEqual([]);
    expect(doc.getArray('joinOrder').length).toBe(0);
  });

  it('adds a name someone already has as a person of their own, shown with a number', () => {
    const doc = new Y.Doc();
    addPerson(doc, 'Bob', person(1));

    const second = addPerson(doc, 'bob', person(2));

    expect(second).toStrictEqual({ id: person(2), name: 'bob', number: 2, colorIdx: 1 });
    expect(doc.getMap('persons').toJSON()).toStrictEqual({
      [person(1)]: { name: 'Bob' },
      [person(2)]: { name: 'bob' },
    });
  });
});

describe('listing the people on the receipt', () => {
  it('lists two people who joined at the same moment in the same order on every phone', () => {
    // The table in #397: Zoe and Dana each join on their own phone before either hears of the
    // other.
    const room = new Y.Doc();
    addPerson(room, 'Alice', person(1));
    const zoes = phoneWith(room);
    const danas = phoneWith(room);
    addPerson(zoes, 'Zoe', person(2));
    addPerson(danas, 'Dana', person(3));

    hearEachOther(room, zoes, danas);

    expect(namesIn(zoes)).toStrictEqual(namesIn(danas));
    expect(namesIn(room)).toStrictEqual(namesIn(zoes));
    expect(namesIn(room).slice(1).toSorted()).toStrictEqual(['Dana', 'Zoe']);
  });

  it('keeps two people who joined with one name at the same moment, shown alike on every phone', () => {
    const room = new Y.Doc();
    const carols = phoneWith(room);
    const carolines = phoneWith(room);
    addPerson(carols, 'Carol', person(1));
    addPerson(carolines, 'Carol', person(2));

    hearEachOther(room, carols, carolines);

    expect(namesIn(carols)).toStrictEqual(['Carol', 'Carol 2']);
    expect(readPeople(carols)).toStrictEqual(readPeople(carolines));
  });

  it('skips an id in the join order with no row, and a row with no place in it, and keeps colours', () => {
    const doc = new Y.Doc();
    doc.getArray('joinOrder').push([person(1), person(2), person(3)]);
    doc.getMap('persons').set(person(1), new Y.Map([['name', 'Alice']]));
    doc.getMap('persons').set(person(3), new Y.Map([['name', 'Cy']]));
    doc.getMap('persons').set(person(4), new Y.Map([['name', 'Unlisted']]));

    expect(readPeople(doc)).toStrictEqual([
      { id: person(1), name: 'Alice', number: null, colorIdx: 0 },
      { id: person(3), name: 'Cy', number: null, colorIdx: 2 },
    ]);
  });

  it('lists an id listed twice once, where it first joined', () => {
    const doc = new Y.Doc();
    doc.getArray('joinOrder').push([person(1), person(2), person(1)]);
    doc.getMap('persons').set(person(1), new Y.Map([['name', 'Alice']]));
    doc.getMap('persons').set(person(2), new Y.Map([['name', 'Bo']]));

    expect(namesIn(doc)).toStrictEqual(['Alice', 'Bo']);
  });

  it('leaves out a value in the join order that is not a person id, with a warning, keeping its place', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const doc = new Y.Doc();
    doc.getArray('joinOrder').push(['p-alice', person(2)]);
    doc.getMap('persons').set('p-alice', new Y.Map([['name', 'Alice']]));
    doc.getMap('persons').set(person(2), new Y.Map([['name', 'Bo']]));

    expect(readPeople(doc)).toStrictEqual([
      { id: person(2), name: 'Bo', number: null, colorIdx: 1 },
    ]);
    expect(warn).toHaveBeenCalledWith(
      'SplitSmart left out the person listed as "p-alice": that isn\'t a person id.',
    );
  });

  it('skips a row that is not a map, and reads a row with no name as Friend', () => {
    const doc = new Y.Doc();
    doc.getArray('joinOrder').push([person(1), person(2)]);
    doc.getMap('persons').set(person(1), 'not a map');
    doc.getMap('persons').set(person(2), new Y.Map());

    expect(readPeople(doc)).toStrictEqual([
      { id: person(2), name: 'Friend', number: null, colorIdx: 1 },
    ]);
  });
});

describe('removing a person', () => {
  it('deletes their row, keeps their place, so nobody else changes colour, and lists a newcomer last', () => {
    const doc = new Y.Doc();
    ['Alice', 'Bob', 'Zed'].forEach((name, index) => addPerson(doc, name, person(index + 1)));

    removePerson(doc, person(2));
    addPerson(doc, 'Ann', person(4));

    expect(doc.getMap('persons').has(person(2))).toBe(false);
    expect(doc.getArray('joinOrder').toArray()).toContain(person(2));
    expect(readPeople(doc).map(({ name, colorIdx }) => [name, colorIdx])).toStrictEqual([
      ['Alice', 0],
      ['Zed', 2],
      ['Ann', 3],
    ]);
  });

  it("deletes their claims from the room, and keeps everyone else's", () => {
    const doc = new Y.Doc();
    holdItem(doc, item('pizza'), { name: 'Pizza', en: '', eur: amount(10) });
    holdItem(doc, item('bread'), { name: 'Bread', en: '', eur: amount(3) });
    addPerson(doc, 'Alex', person(1));
    addPerson(doc, 'Sam', person(2));
    setClaims(doc, item('pizza'), [person(1), person(2)], true);
    toggleClaim(doc, item('bread'), person(2));

    removePerson(doc, person(2));

    expect(itemsIn(doc).map(({ claims }) => claims)).toStrictEqual([
      { [person(1)]: true },
      { [person(1)]: false },
    ]);
    expect([...doc.getMap('claims').keys()]).toStrictEqual([claimKey(item('pizza'), person(1))]);
  });

  it('never passes a claim they made at the same moment to someone joining later with their name', () => {
    const room = new Y.Doc();
    holdItem(room, item('burger'), { name: 'Burger', en: '', eur: amount(12) });
    addPerson(room, 'Alice', person(1));
    addPerson(room, 'Bob', person(2));
    const bobs = phoneWith(room);
    toggleClaim(bobs, item('burger'), person(2));
    removePerson(room, person(2));

    hearEachOther(room, bobs);
    addPerson(room, 'Bob', person(3));

    expect(itemsIn(room)[0]?.claims).toStrictEqual({ [person(1)]: false, [person(3)]: false });
  });
});

describe('renaming a person', () => {
  it('writes the new name, trimmed, over the stored one, keeping their id, place, colour and claims', () => {
    const doc = new Y.Doc();
    holdItem(doc, item('burger'), { name: 'Burger', en: '', eur: amount(12) });
    addPerson(doc, 'Alice', person(1));
    addPerson(doc, 'Bob', person(2));
    toggleClaim(doc, item('burger'), person(2));

    renamePerson(doc, person(2), '  Robert ');

    const row = doc.getMap('persons').get(person(2));
    assert(row instanceof Y.Map);
    expect(row.toJSON()).toStrictEqual({ name: 'Robert' });
    expect(readPeople(doc)).toStrictEqual([
      { id: person(1), name: 'Alice', number: null, colorIdx: 0 },
      { id: person(2), name: 'Robert', number: null, colorIdx: 1 },
    ]);
    expect(itemsIn(doc)[0]?.claims).toStrictEqual({ [person(1)]: false, [person(2)]: true });
  });

  it('writes nothing for a name with no letter or digit', () => {
    const doc = new Y.Doc();
    addPerson(doc, 'Bob', person(1));

    renamePerson(doc, person(1), ' -- ');

    expect(namesIn(doc)).toStrictEqual(['Bob']);
  });

  it('writes nothing for someone removed, and adds nobody', () => {
    const doc = new Y.Doc();
    addPerson(doc, 'Alice', person(1));
    addPerson(doc, 'Bob', person(2));
    removePerson(doc, person(2));

    renamePerson(doc, person(2), 'Robert');

    expect(namesIn(doc)).toStrictEqual(['Alice']);
    expect(doc.getMap('persons').has(person(2))).toBe(false);
  });

  it('shows someone renamed to a name someone earlier has with a number, by their place', () => {
    const doc = new Y.Doc();
    addPerson(doc, 'Bob', person(1));
    addPerson(doc, 'Rob', person(2));

    renamePerson(doc, person(2), 'bob');

    expect(namesIn(doc)).toStrictEqual(['Bob', 'bob 2']);
  });

  it('shows the next with the name by the name alone, once the first renamed is renamed away', () => {
    const doc = new Y.Doc();
    addPerson(doc, 'Bob', person(1));
    addPerson(doc, 'Bob', person(2));

    renamePerson(doc, person(1), 'Robert');

    expect(namesIn(doc)).toStrictEqual(['Robert', 'Bob']);
  });

  it('ends two renames of one person at the same moment with the same name on both phones', () => {
    const room = new Y.Doc();
    addPerson(room, 'Bob', person(1));
    const other = phoneWith(room);
    renamePerson(room, person(1), 'Robert');
    renamePerson(other, person(1), 'Bobby');

    hearEachOther(room, other);

    expect(namesIn(other)).toStrictEqual(namesIn(room));
    expect(['Robert', 'Bobby']).toContain(namesIn(room)[0]);
  });

  it('keeps someone removed at the same moment as a rename removed, on both phones', () => {
    const room = new Y.Doc();
    addPerson(room, 'Alice', person(1));
    addPerson(room, 'Bob', person(2));
    const other = phoneWith(room);
    removePerson(room, person(2));
    renamePerson(other, person(2), 'Robert');

    hearEachOther(room, other);

    expect(namesIn(room)).toStrictEqual(['Alice']);
    expect(namesIn(other)).toStrictEqual(['Alice']);
  });
});

describe('claims', () => {
  it('claims with keys built from an item id and a person id, and toggles a claim back', () => {
    const doc = new Y.Doc();
    addPerson(doc, 'Sam', person(1));
    holdItem(doc, item('soup'), { name: 'Soup', en: 'Soup', eur: amount(4) });

    toggleClaim(doc, item('soup'), person(1));
    expect(doc.getMap('claims').toJSON()).toStrictEqual({ [`soup::${person(1)}`]: true });
    expect(itemsIn(doc)[0]?.claims).toStrictEqual({ [person(1)]: true });

    toggleClaim(doc, item('soup'), person(1));
    expect(itemsIn(doc)[0]?.claims).toStrictEqual({ [person(1)]: false });
  });

  it('leaves an item entry that is not a map as it is, when a claim is made on it', () => {
    const doc = new Y.Doc();
    doc.getMap('items').set('ghost', 'not a map');

    toggleClaim(doc, item('ghost'), person(1));

    expect(doc.getMap('items').get('ghost')).toBe('not a map');
    expect(doc.getMap('claims').size).toBe(0);
  });

  // Each @ts-expect-error fails `npm run typecheck` if the line it marks ever type-checks.
  it('rejects a plain string where a person id, an item id or a claim key is meant', () => {
    expectTypeOf(toggleClaim).toBeCallableWith(new Y.Doc(), item('soup'), person(1));
    // @ts-expect-error a plain string is not an ItemId
    expectTypeOf(toggleClaim).toBeCallableWith(new Y.Doc(), 'soup', person(1));
    // @ts-expect-error a plain string is not a ParticipantId
    expectTypeOf(toggleClaim).toBeCallableWith(new Y.Doc(), item('soup'), 'p-sam');
    // @ts-expect-error a person id is not an item id
    expectTypeOf(toggleClaim).toBeCallableWith(new Y.Doc(), person(1), person(1));
    // @ts-expect-error a key written by hand is not a ClaimKey
    const handWritten: ClaimKey = 'soup::p-sam';
    expect(handWritten).toBeTypeOf('string');
  });
});

describe('items', () => {
  it('lists items in their order, skipping an id with no row and a row that is not a map', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const doc = new Y.Doc();
    const long = 'x'.repeat(65);
    doc.getArray('itemOrder').push(['wine', 'gone', 'ghost', long, 'bread']);
    doc.getMap('items').set('bread', new Y.Map());
    doc.getMap('items').set('wine', new Y.Map([['name', 'Wine']]));
    doc.getMap('items').set('ghost', 'not a map');
    doc.getMap('items').set(long, new Y.Map());

    expect(itemsIn(doc)).toStrictEqual([
      { id: 'wine', name: 'Wine', en: '', eur: { kind: 'empty' }, claims: {} },
      { id: 'bread', name: 'Item', en: '', eur: { kind: 'empty' }, claims: {} },
    ]);
    expect(warn).toHaveBeenCalledWith(
      `SplitSmart left out the item listed as "${long}": that isn't an item id.`,
    );
  });
});

describe('a value no phone of ours writes', () => {
  it.each(['joinOrder', 'itemOrder'] as const)(
    'reads the room with an object and a list holding a bigint, a number and null in %s, warning once for each',
    (order) => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      const doc = new Y.Doc();
      addPerson(doc, 'Alice', person(1));
      holdItem(doc, item('bread'), { name: 'Bread', en: '', eur: amount(4) });
      doc.getArray(order).push([{ a: BigInt(1) }, [BigInt(1)], { a: BigInt(1) }, 7, null]);

      expect(namesIn(doc)).toStrictEqual(['Alice']);
      expect(itemsIn(doc).map(({ id }) => id)).toStrictEqual(['bread']);
      expect(namesIn(doc)).toStrictEqual(['Alice']);
      const what = order === 'joinOrder' ? 'person' : 'item';
      const article = order === 'joinOrder' ? 'a person' : 'an item';
      expect(warn.mock.calls).toStrictEqual([
        [`SplitSmart left out the ${what} listed as an object: that isn't ${article} id.`],
        [`SplitSmart left out the ${what} listed as a list: that isn't ${article} id.`],
        [`SplitSmart left out the ${what} listed as 7: that isn't ${article} id.`],
        [`SplitSmart left out the ${what} listed as null: that isn't ${article} id.`],
      ]);
    },
  );

  it('reads the room with a bigint in a name, an item, a claim and its details', () => {
    const doc = new Y.Doc();
    addPerson(doc, 'Alice', person(1));
    holdItem(doc, item('bread'), { name: 'Bread', en: '', eur: amount(4) });
    doc.getMap<Y.Map<unknown>>('persons').get(person(1))?.set('name', BigInt(1));
    doc
      .getMap<Y.Map<unknown>>('items')
      .get(item('bread'))
      ?.set('eur', { a: BigInt(1) });
    doc.getMap('claims').set(claimKey(item('bread'), person(1)), BigInt(1));
    doc.getMap('meta').set('total', BigInt(1));
    doc.getMap('meta').set('currency', BigInt(1));
    doc.getMap('meta').set('exchange', {
      base: BigInt(1),
      currency: BigInt(1),
      rate: BigInt(1),
      date: { a: BigInt(1) },
    });

    expect(namesIn(doc)).toStrictEqual(['Friend']);
    expect(itemsIn(doc)).toStrictEqual([
      {
        id: 'bread',
        name: 'Bread',
        en: '',
        eur: { kind: 'invalid', raw: '[object Object]' },
        claims: { [person(1)]: false },
      },
    ]);
    expect(roomMetaSchema.parse(storedMeta(doc))).toMatchObject({
      total: { kind: 'invalid', raw: '1' },
      currency: defaultCurrencyCode,
      displayCurrency: null,
      rate: null,
    });
  });
});

/** A room as the server makes it, from a receipt with `details`. */
function roomWith(details: Readonly<Record<string, unknown>>): Y.Doc {
  const doc = new Y.Doc();
  const seed = receiptSeedSchema.parse({
    title: 'Lunch',
    total: 4,
    cardTipEur: 0,
    cashTipEur: 0,
    bankUsd: 0,
    roster: [],
    items: [{ id: 'soup', name: 'Soup', en: 'Soup', eur: 4 }],
    ...details,
  });
  seedRoom(doc, seed, () => person(1));
  return doc;
}

describe("the room's details", () => {
  it('stores a tip and the bank charge as their numbers', () => {
    const doc = new Y.Doc();
    setMeta(doc, 'cardTipEur', amountSchema(defaultCurrencyCode).decode('2.5'));
    setMeta(doc, 'bankUsd', amount(12));

    expect(storedMeta(doc)).toStrictEqual({ cardTipEur: 2.5, bankUsd: 12 });
  });

  it.each([
    ['card', 'cardTipEur', 'cashTipEur'],
    ['cash', 'cashTipEur', 'cardTipEur'],
  ] as const)(
    'keeps a %s tip the receipt recorded, and changes the other as often as it is written',
    (_, recorded, other) => {
      const doc = roomWith({ [recorded]: 3 });

      setMeta(doc, recorded, amount(5));
      setMeta(doc, other, amount(1));
      setMeta(doc, other, amount(2));

      expect(storedMeta(doc)).toMatchObject({ [recorded]: 3, [other]: 2 });
    },
  );

  it('reads which tips the receipt recorded, leaving out one that rounds to none of its currency', () => {
    function recordedIn(doc: Y.Doc) {
      return roomMetaSchema.parse(storedMeta(doc)).tipsRecorded;
    }
    expect(recordedIn(roomWith({ cardTipEur: 3 }))).toStrictEqual({
      cardTipEur: true,
      cashTipEur: false,
    });
    expect(recordedIn(roomWith({ currency: 'JPY', cashTipEur: 0.4 }))).toStrictEqual({
      cardTipEur: false,
      cashTipEur: false,
    });
  });

  it.each([[undefined], ['yes'], [null], [{ cardTipEur: 1 }]])(
    'lets both tips change when the room holds %j for which were recorded',
    (stored) => {
      const doc = new Y.Doc();
      if (stored !== undefined) doc.getMap('meta').set('tipsRecorded', stored);

      setMeta(doc, 'cardTipEur', amount(1));
      setMeta(doc, 'cashTipEur', amount(2));

      expect(storedMeta(doc)).toMatchObject({ cardTipEur: 1, cashTipEur: 2 });
      expect(roomMetaSchema.parse(storedMeta(doc)).tipsRecorded).toStrictEqual({
        cardTipEur: false,
        cashTipEur: false,
      });
    },
  );

  it("stores no exchange as one value of '', 0 and ''", () => {
    const doc = new Y.Doc();
    setExchange(doc, defaultCurrencyCode, null, null, null);

    expect(storedMeta(doc)).toStrictEqual({
      exchange: { base: 'USD', currency: '', rate: 0, date: '' },
    });
    expect(roomMetaSchema.parse(storedMeta(doc))).toMatchObject({
      displayCurrency: null,
      rate: null,
      rateDate: { kind: 'empty' },
    });
  });

  it('stores an exchange as one value: its currency as its code, its rate as a number, its date as YYYY-MM-DD', () => {
    const doc = new Y.Doc();
    doc.getMap('meta').set('currency', 'EUR');
    setExchange(
      doc,
      currencyCodeSchema.decode('EUR'),
      currencyCodeSchema.decode('USD'),
      rateSchema.decode(1.08),
      rateDateSchema.decode('2026-11-30'),
    );

    expect(storedMeta(doc)).toStrictEqual({
      currency: 'EUR',
      exchange: { base: 'EUR', currency: 'USD', rate: 1.08, date: '2026-11-30' },
    });
    const read = roomMetaSchema.parse(storedMeta(doc));
    assert(read.rateDate.kind === 'valid', 'the date reads');
    expect([read.displayCurrency, read.rate]).toStrictEqual(['USD', 1.08]);
  });

  it("reads no rate, and no date, once the receipt's currency isn't the one the rate is from", () => {
    const doc = new Y.Doc();
    doc.getMap('meta').set('currency', 'EUR');
    setExchange(
      doc,
      currencyCodeSchema.decode('EUR'),
      currencyCodeSchema.decode('USD'),
      rateSchema.decode(1.08),
      rateDateSchema.decode('2026-11-30'),
    );
    doc.getMap('meta').set('currency', 'GBP');

    expect(roomMetaSchema.parse(storedMeta(doc))).toMatchObject({
      currency: 'GBP',
      displayCurrency: 'USD',
      rate: null,
      rateDate: { kind: 'empty' },
    });
  });
});
