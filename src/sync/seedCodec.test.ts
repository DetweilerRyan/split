import LZString from 'lz-string';
import { assert, describe, expect, expectTypeOf, it, vi } from 'vitest';
import * as Y from 'yjs';
import type { z } from 'zod';
import {
  buildIngestUrl,
  encodeSeed,
  hydrateFromSeed,
  parseIngestUrl,
  parseRoomHash,
  pendingSeedKey,
  readSeed,
  seedJson,
  seedUpdate,
} from './seedCodec';
import { rateDateText } from '../domain/money/rateDate';
import { type ReceiptSeed, receiptSeedSchema } from '../domain/receipt/receiptSeed';
import { createRoomId, roomIdSchema } from '../domain/room/roomId';
import { encodeRoomId, roomPath } from '../domain/room/roomPath';
import { savedIdentityKey, type SavedIdentityKey } from './savedIdentity';
import { getRoomProvider, indexedDbName } from './yjsProvider';
import { ReceiptStore } from './receiptStore';

/** A seed as an agent writes it. */
type WrittenSeed = z.input<typeof receiptSeedSchema>;

/** `value` as JSON, compressed as a seed is, though it may hold no seed. */
function compressed(value: unknown): string {
  return LZString.compressToEncodedURIComponent(JSON.stringify(value));
}

/** `written` decoded, as a link or the MCP tool hands it on. */
function decoded(written: WrittenSeed): ReceiptSeed {
  return receiptSeedSchema.parse(written);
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

const seed = decoded(written);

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

/** `detailed` as it's stored, each value as its codec writes it. */
const detailedStored = {
  ...detailed,
  phone: '+39 06 1234',
  website: 'daenzoal29.com',
  purchasedAt: '2026-11-24T19:30',
  currency: 'EUR',
  displayCurrency: 'USD',
  rateDate: '2026-11-30',
  items: [{ id: 'item-0', name: 'Pane', en: 'Bread', eur: 2 }],
};

describe('room hashes and ingest links', () => {
  it('reads the encoded room id and the decoded seed from a hash', () => {
    const roomId = createRoomId();

    const parsed = parseRoomHash(`#room=${encodeRoomId(roomId)}&seed=${encodeSeed(seed)}`);
    expect(parsed).toEqual({ roomId, seed });
    assert('seed' in parsed, 'the hash should read');
    expect(parsed.seed?.items[0]?.eur).toBe(5);
  });

  it('decodes the seed in a hash through each value’s codec', () => {
    const roomId = createRoomId();
    const hashSeed = encodeURIComponent(JSON.stringify(detailed));

    const parsed = parseRoomHash(`#room=${encodeRoomId(roomId)}&seed=${hashSeed}`);
    assert('seed' in parsed && parsed.seed !== null, 'the hash should hold a seed');
    expect(receiptSeedSchema.encode(parsed.seed)).toStrictEqual(detailedStored);
  });

  it('refuses a hash whose seed is not one, or does not decode, saying why (#183)', () => {
    const roomId = createRoomId();
    const email = encodeURIComponent(JSON.stringify({ ...written, website: 'info@taverna.gr' }));

    expect(parseRoomHash(`#room=${encodeRoomId(roomId)}&seed=seed-value`)).toEqual({
      error: 'The room link does not contain valid JSON.',
    });
    expect(parseRoomHash(`#room=${encodeRoomId(roomId)}&seed=${email}`)).toEqual({
      error:
        'Receipt data failed validation: Invalid seed: website must be a website, such as daenzoal29.com or https://daenzoal29.com/menu.',
    });
  });

  it('continues to accept room IDs from existing links', () => {
    expect(parseRoomHash('#room=split-k3x9')).toEqual({
      roomId: 'split-k3x9',
      seed: null,
    });
  });

  it('rejects room IDs that the app never generated, such as one typed into an old link', () => {
    expect(parseRoomHash('#room=split-legacy')).toEqual({ roomId: null, seed: null });
  });

  it('keeps the pending-seed key the app has always used', () => {
    const roomId = roomIdSchema.parse('urn:split:room:3f2b1c4d-1111-4222-8333-444455556666');
    expect(pendingSeedKey(roomId)).toBe(
      'splitsmart-ingest-urn:split:room:3f2b1c4d-1111-4222-8333-444455556666',
    );
    expect(pendingSeedKey(roomIdSchema.parse('split-k3x9'))).toBe('splitsmart-ingest-split-k3x9');
  });

  it('parses valid uncompressed ingest links from the hash and query string', () => {
    const given = {
      title: 'Café Ünï – 日本',
      cardTipEur: 0,
      cashTipEur: 1.5,
      bankUsd: 0,
      roster: [],
      items: [{ id: 'item-0', name: 'Crème brûlée', en: 'Crème brûlée', eur: 6 }],
    };
    const encodedSeed = encodeURIComponent(JSON.stringify(given));

    for (const href of [
      `https://split.detweiler.me/#ingest=${encodedSeed}`,
      `https://split.detweiler.me/?ingest=${encodedSeed}`,
    ]) {
      const parsed = parseIngestUrl(href);
      expect(parsed).not.toBeNull();
      if (parsed === null || 'error' in parsed) continue;
      expect(parsed.seed).toEqual(given);
      expect(parsed.roomId).toMatch(/^urn:split:room:[0-9a-f-]{36}$/i);
      expect(parsed.encodedRoom).not.toContain('=');
      expect(parsed.redirectUrl).toBe(`https://split.detweiler.me/r/${parsed.encodedRoom}`);
    }
  });

  it('reports malformed JSON and seed validation errors in ingest links', () => {
    expect(parseIngestUrl('https://example.test/#ingest=%7B')).toEqual({
      error: 'The ingest link does not contain valid JSON.',
    });

    const invalidSeed = encodeURIComponent(JSON.stringify({ title: 'Missing items' }));
    const result = parseIngestUrl(`https://example.test/#ingest=${invalidSeed}`);
    expect(result).toEqual({
      error:
        'Receipt data failed validation: Invalid seed: total must be a finite number; cardTipEur must be a finite number; cashTipEur must be a finite number; bankUsd must be a finite number; roster must be an array of strings; items must be an array.',
    });
  });

  it('refuses an ingest link whose website, phone, time or rate date does not decode (#183)', () => {
    const bad = encodeURIComponent(
      JSON.stringify({
        ...written,
        website: 'info@taverna.gr',
        phone: 'n/a',
        purchasedAt: '24/11/2026',
        rateDate: 'yesterday',
      }),
    );
    expect(parseIngestUrl(`https://example.test/#ingest=${bad}`)).toEqual({
      error:
        'Receipt data failed validation: Invalid seed: phone must be a phone number, with at least one digit; website must be a website, such as daenzoal29.com or https://daenzoal29.com/menu; purchasedAt must be a date written YYYY-MM-DD, or a date and time written YYYY-MM-DDTHH:MM; rateDate must be an ISO 8601 date, such as 2026-11-30.',
    });
  });
});

describe('ingest links', () => {
  it('round-trips a built ingest link through parseIngestUrl', () => {
    const url = buildIngestUrl('https://split.detweiler.me/', seed);
    expect(url.startsWith('https://split.detweiler.me/ingest#ingest=')).toBe(true);
    const parsed = parseIngestUrl(url);
    expect(parsed !== null && 'seed' in parsed && parsed.seed).toEqual(seed);
  });

  it('carries the seed in its stored form', () => {
    const url = new URL(buildIngestUrl('https://split.detweiler.me', decoded(detailed)));
    const carried: unknown = JSON.parse(new URLSearchParams(url.hash.slice(1)).get('ingest') ?? '');
    expect(carried).toStrictEqual(detailedStored);
  });
});

describe('writing a seed out', () => {
  it('writes the seed as JSON in its stored form', () => {
    expect(JSON.parse(seedJson(decoded(detailed)))).toStrictEqual(detailedStored);
  });
});

describe('reading a seed', () => {
  it('reads a seed written as JSON or compressed', () => {
    expect(readSeed(seedJson(seed))).toEqual({ kind: 'seed', seed });
    expect(readSeed(encodeSeed(seed))).toEqual({ kind: 'seed', seed });
    expect(readSeed(`  ${encodeSeed(seed)}\n`)).toEqual({ kind: 'seed', seed });
  });

  it('decodes each value with rules, and fills in an empty item id', () => {
    const reading = readSeed(JSON.stringify(detailed));
    expect(reading.kind === 'seed' && receiptSeedSchema.encode(reading.seed)).toStrictEqual(
      detailedStored,
    );
  });

  it.each([
    ['nothing', ''],
    ['text that holds no seed', 'not a seed'],
    ['JSON cut short', '{"title":'],
  ])('says %s is neither JSON nor a compressed seed', (_, value) => {
    expect(readSeed(value)).toEqual({
      kind: 'unreadable',
      error: 'The text is neither seed JSON nor a compressed seed.',
    });
  });

  it.each([
    ['null', 'null'],
    ['an array', JSON.stringify([written])],
    ['a number', '42'],
  ])('says %s is not a JSON object', (_, value) => {
    expect(readSeed(value)).toEqual({ kind: 'invalid', error: 'Seed must be a JSON object.' });
  });

  it.each([
    [
      'a seed with only a title and items',
      JSON.stringify({ title: 'No roster', items: [] }),
      'total must be a finite number; cardTipEur must be a finite number; cashTipEur must be a finite number; bankUsd must be a finite number; roster must be an array of strings',
    ],
    [
      'a seed whose item has no price',
      JSON.stringify({ ...written, items: [{ id: 'item-0' }] }),
      'items[0].name must be a string; items[0].en must be a string; items[0].eur must be a finite number',
    ],
    [
      'a compressed seed with no roster',
      compressed({ ...written, roster: undefined }),
      'roster must be an array of strings',
    ],
    [
      'a seed whose item id is longer than 64 characters',
      JSON.stringify({ ...written, items: [{ ...taco, id: 'x'.repeat(65) }] }),
      'items[0].id must be at most 64 characters',
    ],
    [
      'a seed whose website is an email',
      JSON.stringify({ ...written, website: 'info@taverna.gr' }),
      'website must be a website, such as daenzoal29.com or https://daenzoal29.com/menu',
    ],
    [
      'a seed whose rate date is not ISO 8601',
      compressed({ ...written, rateDate: '30/11/2026' }),
      'rateDate must be an ISO 8601 date, such as 2026-11-30',
    ],
  ])('refuses %s, naming each field to correct', (_, value, issues) => {
    expect(readSeed(value)).toEqual({ kind: 'invalid', error: `Invalid seed: ${issues}.` });
  });

  it('accepts an item id of up to 64 characters', () => {
    const long = decoded({ ...written, items: [{ ...taco, id: 'x'.repeat(64) }] });
    expect(readSeed(seedJson(long))).toEqual({ kind: 'seed', seed: long });
  });

  it('accepts a blank website, phone, time or rate date, read as not printed', () => {
    const blank = { ...written, website: '', phone: '  ', purchasedAt: '\t', rateDate: ' ' };
    const reading = readSeed(JSON.stringify(blank));
    expect(reading.kind === 'seed' && receiptSeedSchema.encode(reading.seed)).toStrictEqual({
      ...written,
      website: '',
      phone: '',
      purchasedAt: '',
      rateDate: '',
    });
  });
});

describe('receipt currency in seeds', () => {
  it('stores USD for a seed with no currency, and the code of an explicit one', () => {
    const base = {
      title: 't',
      total: 0,
      cardTipEur: 0,
      cashTipEur: 0,
      bankUsd: 0,
      roster: [],
      items: [],
    };

    const legacy = new Y.Doc();
    hydrateFromSeed(legacy, decoded(base));
    expect(legacy.getMap('meta').get('currency')).toBe('USD');

    const jpy = new Y.Doc();
    hydrateFromSeed(jpy, decoded({ ...base, currency: 'jpy' }));
    expect(jpy.getMap('meta').get('currency')).toBe('JPY');
  });
});

describe('seed hydration into a room that already has data', () => {
  it('fills in the fields an item already in the room is missing, and keeps the rest', () => {
    const doc = new Y.Doc();
    const stored = new Y.Map<unknown>();
    stored.set('name', 'Edited taco');
    doc.getMap('items').set('item-0', stored);

    hydrateFromSeed(doc, seed);
    expect(new ReceiptStore(doc).getSnapshot().items).toEqual([
      {
        id: 'item-0',
        name: 'Edited taco',
        en: 'Taco',
        eur: { kind: 'valid', value: 5 },
        order: 0,
        claims: {},
      },
    ]);
  });

  it('keeps a display currency and its rate from the seed', () => {
    const doc = new Y.Doc();

    hydrateFromSeed(
      doc,
      decoded({
        ...written,
        currency: 'EUR',
        displayCurrency: 'usd',
        rate: 1.08,
        rateDate: '2026-11-01',
      }),
    );
    const snapshot = new ReceiptStore(doc).getSnapshot();
    expect([snapshot.displayCurrency, snapshot.rate, rateDateText(snapshot.rateDate)]).toEqual([
      'USD',
      1.08,
      '2026-11-01',
    ]);
  });

  it("keeps the room's details already set, and adds those it lacks", () => {
    const doc = new Y.Doc();
    doc.getMap('meta').set('title', 'Edited title');

    hydrateFromSeed(doc, decoded({ ...written, currency: 'EUR' }));
    const snapshot = new ReceiptStore(doc).getSnapshot();
    expect([snapshot.title, snapshot.currency]).toEqual(['Edited title', 'EUR']);
  });

  it("leaves an entry in the room's items that isn't a map as it is", () => {
    const doc = new Y.Doc();
    doc.getMap('items').set('item-0', 'not a map');

    hydrateFromSeed(doc, seed);
    expect(doc.getMap('items').get('item-0')).toBe('not a map');
  });

  it('names an item with no printed name Receipt Item, new or filled in', () => {
    const doc = new Y.Doc();
    const stored = new Y.Map<unknown>();
    stored.set('eur', 7);
    doc.getMap('items').set('item-1', stored);
    const items = [
      { id: 'item-0', name: '', en: 'Soup', eur: 4 },
      { id: 'item-1', name: '', en: 'Bread', eur: 2 },
    ];

    hydrateFromSeed(doc, decoded({ ...written, total: 6, items }));
    expect(new ReceiptStore(doc).getSnapshot().items).toEqual([
      {
        id: 'item-0',
        name: 'Receipt Item',
        en: 'Soup',
        eur: { kind: 'valid', value: 4 },
        order: 0,
        claims: {},
      },
      {
        id: 'item-1',
        name: 'Receipt Item',
        en: 'Bread',
        eur: { kind: 'valid', value: 7 },
        order: 1,
        claims: {},
      },
    ]);
  });
});

describe("a new room's document as one update", () => {
  it('holds what hydrating an empty room writes', () => {
    const hydrated = new Y.Doc();
    hydrateFromSeed(hydrated, decoded(detailed));
    const fromUpdate = new Y.Doc();

    Y.applyUpdate(fromUpdate, seedUpdate(decoded(detailed)));
    for (const map of ['meta', 'participants', 'items', 'claims']) {
      expect(fromUpdate.getMap(map).toJSON()).toStrictEqual(hydrated.getMap(map).toJSON());
    }
    expect(fromUpdate.getMap('items').toJSON()).toStrictEqual({
      'item-0': { id: 'item-0', order: 0, name: 'Pane', en: 'Bread', eur: 2 },
    });
  });
});

describe("a new room's document as one update, for an item whose id is a key every object has", () => {
  // Found by a soak run on #242.
  it('holds the item under that id', () => {
    const doc = new Y.Doc();
    const update = seedUpdate(
      decoded({ ...written, total: 0, items: [{ id: 'constructor', name: '', en: '', eur: 0 }] }),
    );

    Y.applyUpdate(doc, update);
    const items = doc.getMap('items');
    expect([...items.keys()]).toStrictEqual(['constructor']);
    const stored = items.get('constructor');
    assert(stored instanceof Y.Map, 'the item is stored as a map');
    expect(stored.toJSON()).toEqual({
      id: 'constructor',
      order: 0,
      name: 'Receipt Item',
      en: '',
      eur: 0,
    });
  });
});

describe("the room's details in seeds", () => {
  it('stores each value in the form its codec writes, as the room reads it (#183)', () => {
    const doc = new Y.Doc();

    hydrateFromSeed(doc, decoded(detailed));
    expect(doc.getMap('meta').toJSON()).toStrictEqual({
      title: 'Taverna',
      phone: '+39 06 1234',
      website: 'daenzoal29.com',
      purchasedAt: '2026-11-24T19:30',
      total: 2,
      cardTipEur: 0,
      cashTipEur: 0,
      bankUsd: 0,
      currency: 'EUR',
      displayCurrency: 'USD',
      rate: 1.08,
      rateDate: '2026-11-30',
    });
    expect(doc.getMap('items').toJSON()).toStrictEqual({
      'item-0': { id: 'item-0', order: 0, name: 'Pane', en: 'Bread', eur: 2 },
    });
  });

  it('trims each detail, and leaves out one that is blank', () => {
    const doc = new Y.Doc();

    hydrateFromSeed(doc, decoded({ ...written, address: '  1 Main St  ', phone: '   ' }));
    expect(doc.getMap('meta').get('address')).toBe('1 Main St');
    expect(doc.getMap('meta').has('phone')).toBe(false);
    expect(doc.getMap('meta').has('website')).toBe(false);
  });

  it('stores a display currency with no rate as rate 0 and no date', () => {
    const doc = new Y.Doc();

    hydrateFromSeed(doc, decoded({ ...written, displayCurrency: 'eur' }));
    const meta = doc.getMap('meta');
    expect([meta.get('displayCurrency'), meta.get('rate'), meta.get('rateDate')]).toEqual([
      'EUR',
      0,
      '',
    ]);
  });

  it('stores no display currency, rate or date when the seed has no display currency', () => {
    const doc = new Y.Doc();

    hydrateFromSeed(doc, decoded({ ...written, rate: 1.08, rateDate: '2026-11-01' }));
    const meta = doc.getMap('meta');
    expect(['displayCurrency', 'rate', 'rateDate'].filter((key) => meta.has(key))).toEqual([]);
  });

  it("stores no display currency, rate or date when a link's display currency is its receipt currency", () => {
    const reading = readSeed(
      JSON.stringify({ ...written, currency: 'EUR', displayCurrency: 'eur', rate: 1.08 }),
    );
    assert(reading.kind === 'seed', 'the seed reads');
    const doc = new Y.Doc();

    hydrateFromSeed(doc, reading.seed);
    const meta = doc.getMap('meta');
    expect(meta.get('currency')).toBe('EUR');
    expect(['displayCurrency', 'rate', 'rateDate'].filter((key) => meta.has(key))).toEqual([]);
  });
});

describe('seed hydration with forceReset', () => {
  it("replaces the room's details, people, items and claims with the seed's", () => {
    const doc = new Y.Doc();
    hydrateFromSeed(
      doc,
      decoded({
        ...written,
        address: '1 Main St',
        roster: ['Sam'],
        total: 8,
        items: [...written.items, { id: 'item-9', name: 'Flan', en: 'Flan', eur: 3 }],
      }),
    );
    doc.getMap('meta').set('title', 'Edited title');
    doc.getMap<Y.Map<unknown>>('items').get('item-0')?.set('name', 'Edited taco');
    doc.getMap('claims').set('item-0::p-sam', true);

    hydrateFromSeed(doc, decoded({ ...written, title: 'Cantina', roster: ['Amy'] }), {
      forceReset: true,
    });
    const snapshot = new ReceiptStore(doc).getSnapshot();
    expect(snapshot.title).toBe('Cantina');
    expect(doc.getMap('meta').has('address')).toBe(false);
    expect(snapshot.participants.map(({ id }) => id)).toEqual(['p-amy']);
    expect(snapshot.items).toEqual([
      {
        id: 'item-0',
        name: 'Taco (1/2)',
        en: 'Taco',
        eur: { kind: 'valid', value: 5 },
        order: 0,
        claims: { 'p-amy': false },
      },
    ]);
    expect(doc.getMap('claims').size).toBe(0);
  });
});

describe('item ids in seeds', () => {
  it('stores an item whose id was empty under the id decoding gave it', () => {
    const doc = new Y.Doc();
    const items = [
      { id: 'soup', name: 'Soup', en: 'Soup', eur: 4 },
      { id: '', name: 'Bread', en: 'Bread', eur: 2 },
    ];

    hydrateFromSeed(doc, decoded({ ...written, total: 6, items }));
    expect(new ReceiptStore(doc).getSnapshot().items.map(({ id }) => id)).toEqual([
      'soup',
      'item-1',
    ]);
  });
});

describe('the roster in seeds', () => {
  const base = { title: 't', total: 0, cardTipEur: 0, cashTipEur: 0, bankUsd: 0, items: [] };

  it('adds nobody for a roster name with no letter or digit', () => {
    const doc = new Y.Doc();
    hydrateFromSeed(doc, decoded({ ...base, roster: ['李', '!!!', 'Мария'] }));
    expect(new ReceiptStore(doc).getSnapshot().participants.map(({ id }) => id)).toEqual([
      'p-李',
      'p-мария',
    ]);
  });

  it('keeps a participant stored under an older id, rather than adding them again', () => {
    const doc = new Y.Doc();
    const jose = new Y.Map<unknown>();
    jose.set('id', 'p-jos');
    jose.set('name', 'José');
    jose.set('colorIdx', 0);
    doc.getMap('participants').set('p-jos', jose);

    hydrateFromSeed(doc, decoded({ ...base, roster: ['José', 'Sam'] }));
    expect(new ReceiptStore(doc).getSnapshot().participants.map(({ id }) => id)).toEqual([
      'p-jos',
      'p-sam',
    ]);
  });

  it('adds a roster name stored under p-, since the participant stored there is left out', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const doc = new Y.Doc();
    const maria = new Y.Map<unknown>();
    maria.set('id', 'p-');
    maria.set('name', 'Мария');
    maria.set('colorIdx', 0);
    doc.getMap('participants').set('p-', maria);

    hydrateFromSeed(doc, decoded({ ...base, roster: ['Мария'] }));
    expect(new ReceiptStore(doc).getSnapshot().participants.map(({ id }) => id)).toEqual([
      'p-мария',
    ]);
    expect(warn).toHaveBeenCalledWith(
      'SplitSmart left out the participant stored as "p-", and its claims: that isn\'t a participant id.',
    );
    warn.mockRestore();
  });
});

describe('RoomId at compile time', () => {
  // Each @ts-expect-error fails `npm run typecheck` if the call it marks ever type-checks:
  // a plain string, or the URL's encoded segment, must not stand in for a room id.
  it('rejects a plain string where a room id is meant', () => {
    const roomId = roomIdSchema.parse('split-k3x9');
    const encodedSegment: string = encodeRoomId(createRoomId());

    expectTypeOf(roomPath).toBeCallableWith(roomId);
    // @ts-expect-error a plain string is not a RoomId
    expectTypeOf(roomPath).toBeCallableWith('split-k3x9');
    // @ts-expect-error the encoded URL segment is not a RoomId
    expectTypeOf(getRoomProvider).toBeCallableWith(encodedSegment);
    // @ts-expect-error a plain string is not a RoomId
    expectTypeOf(pendingSeedKey).toBeCallableWith('split-k3x9');
    // @ts-expect-error a plain string is not a RoomId
    expectTypeOf(savedIdentityKey).toBeCallableWith('split-k3x9');
    // @ts-expect-error a plain string is not a RoomId
    expectTypeOf(indexedDbName).toBeCallableWith('split-k3x9');
    // @ts-expect-error a key written by hand is not a SavedIdentityKey
    const handWritten: SavedIdentityKey = 'splitsmart-user-split-k3x9';
    expect(handWritten).toBeTypeOf('string');
  });
});
