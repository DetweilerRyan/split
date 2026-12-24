import { assert, describe, expect, expectTypeOf, it } from 'vitest';
import * as Y from 'yjs';
import type { z } from 'zod';

import { rateDateText } from '@/domain/money/rateDate';
import { type ReceiptSeed, receiptSeedSchema } from '@/domain/receipt/receiptSeed';
import { createRoomId, roomIdSchema } from '@/domain/room/roomId';
import { encodeRoomId, roomPath } from '@/domain/room/roomPath';

import { fakePage } from './phoneSignals.testing';
import { idsInTurn, personIdNumbered, personIdsInTurn, storeOver } from './receiptStore.testing';
import { savedIdentityKey, type SavedIdentityKey } from './savedIdentity';
import { seedUpdate } from './seedCodec';
import { type OpenRoomConfig, type OpenRoomDeps, openRoom, indexedDbName } from './yjsProvider';

/** A seed as an agent writes it. */
type WrittenSeed = z.input<typeof receiptSeedSchema>;

/** `written` decoded, as the MCP tool hands it on. */
function decoded(written: WrittenSeed): ReceiptSeed {
  return receiptSeedSchema.parse(written);
}

/** The new room's document the server writes for `written`, as a browser that joins it reads it. */
function roomFrom(written: WrittenSeed): Y.Doc {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, seedUpdate(decoded(written), personIdsInTurn()));
  return doc;
}

const taco = { id: 'item-0', name: 'Taco (1/2)', en: 'Taco', eur: 5 };

const written = {
  title: 'Taverna',
  total: 5,
  cardTipEur: 0,
  cashTipEur: 0,
  bankUsd: 0,
  roster: [],
  items: [taco],
} satisfies WrittenSeed;

/** A seed with a value with rules in each field, each written as its codec doesn't store it. */
const detailed = {
  ...written,
  phone: ' +39 06 1234 ',
  website: '  daenzoal29.com ',
  purchasedAt: '2026-11-24 19:30:15',
  currency: 'eur',
  displayCurrency: 'usd',
  rate: 1.08,
  rateDate: ' 2026-11-30 ',
  total: 2,
  items: [{ id: '', name: 'Pane', en: 'Bread', eur: 2 }],
} satisfies WrittenSeed;

describe('receipt currency in a new room', () => {
  it('stores USD for a seed with no currency, and the code of an explicit one', () => {
    expect(roomFrom(written).getMap('meta').get('currency')).toBe('USD');
    expect(
      roomFrom({ ...written, currency: 'jpy' })
        .getMap('meta')
        .get('currency'),
    ).toBe('JPY');
  });

  it('keeps a display currency and its rate from the seed', () => {
    const doc = roomFrom({
      ...written,
      currency: 'EUR',
      displayCurrency: 'usd',
      rate: 1.08,
      rateDate: '2026-11-01',
    });

    const snapshot = storeOver(doc).getSnapshot();
    expect([snapshot.displayCurrency, snapshot.rate, rateDateText(snapshot.rateDate)]).toEqual([
      'USD',
      1.08,
      '2026-11-01',
    ]);
  });
});

describe("a new room's items", () => {
  it('stores each item under its id, in the order the seed gives', () => {
    const items = [
      { id: 'soup', name: 'Soup', en: 'Soup', eur: 4 },
      { id: 'bread', name: 'Bread', en: 'Bread', eur: 2 },
    ];

    expect(
      roomFrom({ ...written, total: 6, items })
        .getMap('items')
        .toJSON(),
    ).toStrictEqual({
      soup: { name: 'Soup', en: 'Soup', eur: 4 },
      bread: { name: 'Bread', en: 'Bread', eur: 2 },
    });
    expect(
      roomFrom({ ...written, total: 6, items })
        .getArray('itemOrder')
        .toArray(),
    ).toStrictEqual(['soup', 'bread']);
  });

  it('stores an item whose id was empty under the id decoding gave it', () => {
    const items = [
      { id: 'soup', name: 'Soup', en: 'Soup', eur: 4 },
      { id: '', name: 'Bread', en: 'Bread', eur: 2 },
    ];

    const doc = roomFrom({ ...written, total: 6, items });
    expect(
      storeOver(doc)
        .getSnapshot()
        .items.map(({ id }) => id),
    ).toEqual(['soup', 'item-1']);
  });

  it('names an item with no printed name Receipt Item', () => {
    const items = [{ id: 'item-0', name: '', en: 'Soup', eur: 4 }];

    const doc = roomFrom({ ...written, total: 4, items });
    expect(doc.getMap('items').toJSON()).toStrictEqual({
      'item-0': { name: 'Receipt Item', en: 'Soup', eur: 4 },
    });
  });

  // Found by a soak run on #242.
  it('holds an item whose id is a key every object has under that id', () => {
    const doc = roomFrom({
      ...written,
      total: 0,
      items: [{ id: 'constructor', name: '', en: '', eur: 0 }],
    });

    const items = doc.getMap('items');
    expect([...items.keys()]).toStrictEqual(['constructor']);
    const stored = items.get('constructor');
    assert(stored instanceof Y.Map, 'the item is stored as a map');
    expect(stored.toJSON()).toEqual({
      name: 'Receipt Item',
      en: '',
      eur: 0,
    });
  });

  it('starts with no claims', () => {
    expect(roomFrom(written).getMap('claims').size).toBe(0);
  });
});

describe("a new room's details", () => {
  it('stores each value in the form its codec writes, as the room reads it (#183)', () => {
    const doc = roomFrom(detailed);

    expect(doc.getMap('meta').toJSON()).toStrictEqual({
      title: 'Taverna',
      phone: '+39 06 1234',
      website: 'daenzoal29.com',
      purchasedAt: '2026-11-24T19:30',
      total: 2,
      cardTipEur: 0,
      cashTipEur: 0,
      bankUsd: 0,
      tipsRecorded: { cardTipEur: false, cashTipEur: false },
      currency: 'EUR',
      exchange: { base: 'EUR', currency: 'USD', rate: 1.08, date: '2026-11-30' },
    });
    expect(doc.getMap('items').toJSON()).toStrictEqual({
      'item-0': { name: 'Pane', en: 'Bread', eur: 2 },
    });
  });

  it('stores the tax and service charge, which the room splits by claims, and leaves out none', () => {
    const meta = roomFrom({ ...written, total: 7.1, tax: 0.6, serviceCharge: 1.5 }).getMap('meta');
    expect([meta.get('tax'), meta.get('serviceCharge')]).toStrictEqual([0.6, 1.5]);
    const untaxed = roomFrom(written).getMap('meta');
    expect([untaxed.has('tax'), untaxed.has('serviceCharge')]).toStrictEqual([false, false]);
    expect(storeOver(roomFrom(written)).getSnapshot().tax).toStrictEqual({ kind: 'empty' });
  });

  it('trims each detail, and leaves out one that is blank', () => {
    const meta = roomFrom({ ...written, address: '  1 Main St  ', phone: '   ' }).getMap('meta');

    expect(meta.get('address')).toBe('1 Main St');
    expect(meta.has('phone')).toBe(false);
    expect(meta.has('website')).toBe(false);
  });

  it('stores a display currency with no rate as rate 0 and no date', () => {
    const meta = roomFrom({ ...written, displayCurrency: 'eur' }).getMap('meta');

    expect(meta.get('exchange')).toStrictEqual({
      base: 'USD',
      currency: 'EUR',
      rate: 0,
      date: '',
    });
  });

  it('stores no exchange when the seed has no display currency', () => {
    const meta = roomFrom({ ...written, rate: 1.08, rateDate: '2026-11-01' }).getMap('meta');

    expect(meta.has('exchange')).toBe(false);
  });

  it('stores no exchange when the display currency is the receipt currency', () => {
    const meta = roomFrom({
      ...written,
      currency: 'EUR',
      displayCurrency: 'eur',
      rate: 1.08,
    }).getMap('meta');

    expect(meta.get('currency')).toBe('EUR');
    expect(meta.has('exchange')).toBe(false);
  });
});

describe("a new room's roster", () => {
  it('adds each name as a person with an id of their own, listed by their place in the roster', () => {
    const doc = roomFrom({ ...written, roster: [' Ana ', 'Bo'] });
    const [ana, bo] = [personIdNumbered(1), personIdNumbered(2)];

    expect(doc.getMap('persons').toJSON()).toStrictEqual({
      [ana]: { name: 'Ana' },
      [bo]: { name: 'Bo' },
    });
    expect(doc.getArray('joinOrder').toArray()).toStrictEqual([ana, bo]);
  });

  it('wraps the colours after the seventh participant', () => {
    const roster = ['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'A8'];

    const doc = roomFrom({ ...written, roster });
    const { participants } = storeOver(doc).getSnapshot();
    expect(Object.fromEntries(participants.map(({ name, colorIdx }) => [name, colorIdx]))).toEqual({
      A1: 0,
      A2: 1,
      A3: 2,
      A4: 3,
      A5: 4,
      A6: 5,
      A7: 6,
      A8: 0,
    });
  });

  it('adds nobody for a roster name with no letter or digit', () => {
    const doc = roomFrom({ ...written, roster: ['李', '!!!', 'Мария'] });

    expect(
      storeOver(doc)
        .getSnapshot()
        .participants.map(({ name }) => name),
    ).toEqual(['李', 'Мария']);
  });

  it('adds a name that stands for one already added only once, as the first name wrote it', () => {
    const doc = roomFrom({ ...written, roster: ['Ana', ' ANA', 'Bo'] });

    expect(
      storeOver(doc)
        .getSnapshot()
        .participants.map(({ name, colorIdx }) => [name, colorIdx]),
    ).toStrictEqual([
      ['Ana', 0],
      ['Bo', 1],
    ]);
  });
});

describe('RoomId at compile time', () => {
  // Each @ts-expect-error fails `npm run typecheck` if the call it marks ever type-checks:
  // a plain string, or the URL's encoded segment, must not stand in for a room id.
  it('rejects a plain string where a room id is meant', () => {
    const plain = 'urn:split:room:5e1a0c2d-7b3f-4a19-8c6e-000000000001';
    const roomId = roomIdSchema.parse(plain);
    const encodedSegment: string = encodeRoomId(createRoomId(() => crypto.randomUUID()));

    expectTypeOf(roomPath).toBeCallableWith(roomId);
    // @ts-expect-error a plain string is not a RoomId
    expectTypeOf(roomPath).toBeCallableWith(plain);
    const deps: OpenRoomDeps = {
      scheduler: { now: () => 0, after: () => () => {} },
      connect: () => {
        throw new Error('A type check opens no connection.');
      },
      page: fakePage().page,
      newPhoneId: () => 'a phone',
      onError: () => {},
      ...idsInTurn(),
    };
    const config: OpenRoomConfig = { restoreWithinMs: 30_000 };
    expectTypeOf(openRoom).toBeCallableWith(roomId, config, deps);
    // @ts-expect-error the encoded URL segment is not a RoomId
    expectTypeOf(openRoom).toBeCallableWith(encodedSegment, config, deps);
    // @ts-expect-error a plain string is not a RoomId
    expectTypeOf(savedIdentityKey).toBeCallableWith(plain);
    // @ts-expect-error a plain string is not a RoomId
    expectTypeOf(indexedDbName).toBeCallableWith(plain);
    // @ts-expect-error a key written by hand is not a SavedIdentityKey
    const handWritten: SavedIdentityKey = `splitsmart-user-${plain}`;
    expect(handWritten).toBeTypeOf('string');
  });
});
