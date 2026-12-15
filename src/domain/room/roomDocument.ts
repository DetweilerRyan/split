import * as Y from 'yjs';

import { type Rate, encodeAmount, rateSchema } from '@/domain/money/amount';
import {
  type CurrencyCode,
  currencyCodeSchema,
  defaultCurrencyCode,
} from '@/domain/money/currency';
import { type RateDate, rateDateSchema } from '@/domain/money/rateDate';
import { type ReceiptSeed, receiptSeedSchema } from '@/domain/receipt/receiptSeed';
import {
  type ItemFields,
  type ItemId,
  type Participant,
  type ParticipantId,
  type ReceiptItem,
  type RoomMetaFields,
  PARTICIPANT_COLOURS,
  findParticipant,
  nameKey,
  parseItemId,
  parseParticipantId,
  participantFieldsSchema,
} from '@/domain/receipt/roomSnapshot';

import { shownNumbers } from './shownNames';

// The room's document is a small star schema, each table a top-level shared type. Its layout, and
// each business rule its shape keeps, are in docs/engineering/sync.md's "The room document". Any
// phone can write anything under any key, so every read checks what it finds and skips a foreign
// key whose row is missing.

/** The room's `meta` table, as docs/engineering/sync.md#the-room-document lays it out. */
function metaOf(doc: Y.Doc): Y.Map<unknown> {
  return doc.getMap<unknown>('meta');
}

/** The room's `persons` table, as docs/engineering/sync.md#the-room-document lays it out. */
function personsOf(doc: Y.Doc): Y.Map<unknown> {
  return doc.getMap<unknown>('persons');
}

/** The room's `joinOrder` table, as docs/engineering/sync.md#the-room-document lays it out. */
function joinOrderOf(doc: Y.Doc): Y.Array<unknown> {
  return doc.getArray<unknown>('joinOrder');
}

/** The room's `items` table, as docs/engineering/sync.md#the-room-document lays it out. */
function itemsOf(doc: Y.Doc): Y.Map<unknown> {
  return doc.getMap<unknown>('items');
}

/** The room's `itemOrder` table, as docs/engineering/sync.md#the-room-document lays it out. */
function itemOrderOf(doc: Y.Doc): Y.Array<unknown> {
  return doc.getArray<unknown>('itemOrder');
}

/** The room's `claims` table, as docs/engineering/sync.md#the-room-document lays it out. */
function claimsOf(doc: Y.Doc): Y.Map<unknown> {
  return doc.getMap<unknown>('claims');
}

/** The key of a participant's claim on an item in the room's `claims` map. */
export type ClaimKey = `${ItemId}::${ParticipantId}`;

export function claimKey(itemId: ItemId, participantId: ParticipantId): ClaimKey {
  return `${itemId}::${participantId}` as const;
}

/**
 * Calls `listener` after each change to the room's document, from this phone or another, and
 * returns a function that stops it.
 */
export function followRoom(doc: Y.Doc, listener: () => void): () => void {
  const tables = [
    metaOf(doc),
    personsOf(doc),
    joinOrderOf(doc),
    itemsOf(doc),
    itemOrderOf(doc),
    claimsOf(doc),
  ];
  tables.forEach((table) => table.observeDeep(listener));
  return () => tables.forEach((table) => table.unobserveDeep(listener));
}

// Reading

/** The room's details as stored, for `roomMetaSchema` to read. */
export function storedMeta(doc: Y.Doc): Readonly<Record<string, unknown>> {
  return metaOf(doc).toJSON();
}

/**
 * A stored value as a warning names it, in a way that can't throw, whatever a phone stored: text
 * quoted, a list or object by its kind, and anything else, such as a number, as `String` gives it.
 */
function describeStored(value: unknown): string {
  if (typeof value === 'string') return JSON.stringify(value);
  if (Array.isArray(value)) return 'a list';
  return typeof value === 'object' && value !== null ? 'an object' : String(value);
}

/** What each order has warned about already, so each bad value warns once, not on every read. */
const warnedAbout = new WeakMap<Y.Array<unknown>, ReadonlySet<string>>();

/** Warns, once for `order`, that the value `described` in it was left out. */
function warnOnce(order: Y.Array<unknown>, described: string, warning: string): void {
  const warned = warnedAbout.get(order) ?? new Set<string>();
  if (warned.has(described)) return;
  warnedAbout.set(order, new Set([...warned, described]));
  console.warn(warning);
}

/**
 * Each distinct value in `order` that `parse` reads as an id, with its position, the first time it
 * appears. A value that isn't an id is left out with a console warning naming it, as the owner
 * chose on #124, once for each such value, and still holds its position, so the rest keep theirs.
 */
function idsInOrder<Id extends string>(
  order: Y.Array<unknown>,
  parse: (value: unknown) => Id | null,
  what: 'item' | 'person',
): readonly { readonly id: Id; readonly position: number }[] {
  const ids = order.toArray().map((value) => {
    const id = parse(value);
    if (id === null) {
      const described = describeStored(value);
      warnOnce(
        order,
        described,
        `SplitSmart left out the ${what} listed as ${described}: that isn't ${what === 'item' ? 'an item' : 'a person'} id.`,
      );
    }
    return id;
  });
  return ids.flatMap((id, position) =>
    id === null || ids.indexOf(id) !== position ? [] : [{ id, position }],
  );
}

/**
 * The people on the receipt, in `joinOrder`'s order, each with the colour of their place there and
 * the number `shownNumbers` gives them. An id whose row is gone is skipped but keeps its place, a
 * row with no place isn't listed, and a row that isn't a map is skipped.
 */
export function readPeople(doc: Y.Doc): readonly Participant[] {
  const persons = personsOf(doc);
  const people = idsInOrder(joinOrderOf(doc), parseParticipantId, 'person').flatMap(
    ({ id, position }) => {
      const row = persons.get(id);
      if (!(row instanceof Y.Map)) return [];
      const { name } = participantFieldsSchema.parse(row.toJSON());
      return [{ id, name, number: null, colorIdx: position % PARTICIPANT_COLOURS }];
    },
  );
  const numbers = shownNumbers(people.map(({ name }) => name));
  return people.map((person, index) => ({ ...person, number: numbers[index] ?? null }));
}

/**
 * The receipt's items, in `itemOrder`'s order, each with its fields as `readFields` reads them and
 * whether each of `people` claims it. An id whose row is gone, or a row that isn't a map, is
 * skipped; so is a claim whose item or person is gone, since only `people`'s claims are read.
 */
export function readItems(
  doc: Y.Doc,
  readFields: (stored: unknown) => Omit<ReceiptItem, 'id' | 'claims'>,
  people: readonly Participant[],
): readonly ReceiptItem[] {
  const items = itemsOf(doc);
  const claims = claimsOf(doc);
  return idsInOrder(itemOrderOf(doc), parseItemId, 'item').flatMap(({ id }) => {
    const row = items.get(id);
    if (!(row instanceof Y.Map)) return [];
    const claimed: Record<ParticipantId, boolean> = {};
    people.forEach((person) => {
      claimed[person.id] = claims.get(claimKey(id, person.id)) === true;
    });
    return [{ id, ...readFields(row.toJSON()), claims: claimed }];
  });
}

// Changing

/**
 * How each detail is stored: through its codec, or as written, for plain text. A printed total of
 * none is stored as `''`, since 0 is a total.
 */
const META_ENCODERS: {
  readonly [K in keyof RoomMetaFields]: (value: RoomMetaFields[K]) => string | number;
} = {
  title: (title) => title,
  total: (amount) => (amount === null ? '' : encodeAmount(amount)),
  tax: (amount) => encodeAmount(amount),
  serviceCharge: (amount) => encodeAmount(amount),
  cardTipEur: (amount) => encodeAmount(amount),
  cashTipEur: (amount) => encodeAmount(amount),
  bankUsd: (amount) => encodeAmount(amount),
  currency: (code) => currencyCodeSchema.encode(code),
};

/** How each of an item's fields is stored. */
const ITEM_ENCODERS: {
  readonly [K in keyof ItemFields]: (value: ItemFields[K]) => string | number;
} = {
  name: (name) => name,
  en: (en) => en,
  eur: (amount) => encodeAmount(amount),
};

/** Writes one of the room's details, encoded through its codec. */
export function setMeta<K extends keyof RoomMetaFields>(
  doc: Y.Doc,
  key: K,
  value: RoomMetaFields[K],
): void {
  const encode: (value: RoomMetaFields[K]) => string | number = META_ENCODERS[key];
  metaOf(doc).set(key, encode(value));
}

/**
 * The exchange as the room stores it: one plain object, with the receipt's currency the rate is
 * from, `base`, and none written as `''`, 0 and `''`.
 */
type StoredExchange = {
  readonly base: string;
  readonly currency: string;
  readonly rate: number | string;
  readonly date: string;
};

function storedExchange(
  base: string,
  currency: string | null,
  rate: number | string | null,
  date: string | null,
): StoredExchange {
  return { base, currency: currency ?? '', rate: rate ?? 0, date: date ?? '' };
}

/**
 * Writes the currency the receipt is shown in, the rate to it from `base`, the receipt's currency
 * the rate is for, and the day of that rate, as one plain object under `exchange`. Yjs keeps a plain
 * object as one value, so two phones writing it at once never mix one's currency with the other's
 * rate: the last write wins whole. The room reads the rate as none once the receipt's currency
 * isn't `base`, so a rate never sits beside a receipt currency it wasn't fetched for.
 */
export function setExchange(
  doc: Y.Doc,
  base: CurrencyCode,
  displayCurrency: CurrencyCode | null,
  rate: Rate | null,
  rateDate: RateDate | null,
): void {
  metaOf(doc).set(
    'exchange',
    storedExchange(
      currencyCodeSchema.encode(base),
      displayCurrency === null ? null : currencyCodeSchema.encode(displayCurrency),
      rate === null ? null : rateSchema.encode(rate),
      rateDate === null ? null : rateDateSchema.encode(rateDate),
    ),
  );
}

/**
 * Adds a person named `name`, trimmed, with the id `id`, at the end of `joinOrder`, and returns
 * them as the room lists them. Returns `null`, and adds nobody, when the name has no letter or
 * digit. A name someone already has is added too, as a person of its own (#401).
 */
export function addPerson(doc: Y.Doc, name: string, id: ParticipantId): Participant | null {
  const trimmed = name.trim();
  if (nameKey(trimmed) === null) return null;
  const joinOrder = joinOrderOf(doc);
  doc.transact(() => {
    personsOf(doc).set(id, new Y.Map<unknown>([['name', trimmed]]));
    joinOrder.push([id]);
  });
  return readPeople(doc).find((person) => person.id === id) ?? null;
}

/**
 * Removes the person `id`: deletes their row and their claims. Their id stays in `joinOrder`, so
 * nobody else's colour shifts, and a claim they make on another phone at the same moment is never
 * read, since their row is gone and nobody else ever gets their id.
 */
export function removePerson(doc: Y.Doc, id: ParticipantId): void {
  const claims = claimsOf(doc);
  doc.transact(() => {
    personsOf(doc).delete(id);
    claims.forEach((_value, key) => {
      if (key.endsWith(`::${id}`)) claims.delete(key);
    });
  });
}

/**
 * Gives the person `id` the name `name`, trimmed, written over their stored `name` (#404). They
 * keep their id, so their claims, and their place in `joinOrder`, so their colour; their number is
 * worked out again on read. Writes nothing when the name has no letter or digit, or when they've
 * been removed, so a rename made at the same moment as a removal never brings them back. Two
 * renames at the same moment end, on every phone, with the same one of the two names, as a Yjs map
 * keeps one value for a key.
 */
export function renamePerson(doc: Y.Doc, id: ParticipantId, name: string): void {
  const trimmed = name.trim();
  if (nameKey(trimmed) === null) return;
  const row = personsOf(doc).get(id);
  if (row instanceof Y.Map) row.set('name', trimmed);
}

/** Claims the item for the person, or takes their claim back if they have one. */
export function toggleClaim(doc: Y.Doc, itemId: ItemId, personId: ParticipantId): void {
  if (!(itemsOf(doc).get(itemId) instanceof Y.Map)) return;
  const claims = claimsOf(doc);
  const key = claimKey(itemId, personId);
  claims.set(key, claims.get(key) !== true);
}

/** Claims the item for each of the people, or takes each one's claim back. */
export function setClaims(
  doc: Y.Doc,
  itemId: ItemId,
  personIds: readonly ParticipantId[],
  selected: boolean,
): void {
  const claims = claimsOf(doc);
  doc.transact(() => {
    personIds.forEach((id) => claims.set(claimKey(itemId, id), selected));
  });
}

/** Writes one of an item's fields, encoded through its codec. */
export function updateItem<K extends keyof ItemFields>(
  doc: Y.Doc,
  id: ItemId,
  field: K,
  value: ItemFields[K],
): void {
  const encode: (value: ItemFields[K]) => string | number = ITEM_ENCODERS[field];
  const item = itemsOf(doc).get(id);
  if (item instanceof Y.Map) item.set(field, encode(value));
}

/** Adds an item with the id `id` at the end of the receipt. */
export function addItem(doc: Y.Doc, id: ItemId, fields: ItemFields): void {
  doc.transact(() => {
    itemsOf(doc).set(id, itemRow(fields.name, fields.en, encodeAmount(fields.eur)));
    itemOrderOf(doc).push([id]);
  });
}

function itemRow(name: string, en: string, eur: unknown): Y.Map<unknown> {
  return new Y.Map<unknown>([
    ['name', name],
    ['en', en],
    ['eur', eur],
  ]);
}

/**
 * Deletes the item `id` from the receipt, from its order, and with its claims. A claim made on it on
 * another phone at the same moment stays, but is never read, since its row is gone and no new item
 * gets its id.
 */
export function deleteItem(doc: Y.Doc, id: ItemId): void {
  const itemOrder = itemOrderOf(doc);
  const claims = claimsOf(doc);
  doc.transact(() => {
    itemsOf(doc).delete(id);
    // Only a person id may follow, since an item id may itself hold "::".
    const prefix = `${id}::`;
    claims.forEach((_value, key) => {
      if (key.startsWith(prefix) && parseParticipantId(key.slice(prefix.length)) !== null) {
        claims.delete(key);
      }
    });
    // From the end, so each delete leaves the places still to check where they were.
    for (let index = itemOrder.length - 1; index >= 0; index -= 1) {
      if (itemOrder.get(index) === id) itemOrder.delete(index, 1);
    }
  });
}

/** A seed in its stored form, as the room's document holds it. */
type StoredSeed = ReturnType<typeof receiptSeedSchema.encode>;

/**
 * Fills a new room's document with `seed`: its details, its items in the seed's order, and a person
 * for each roster name, in the roster's order, each with an id `newPersonId` makes. A roster name
 * with no letter or digit adds nobody, and a name an earlier one already gave adds nobody more. The
 * seed is already decoded, so nothing here checks it again.
 */
export function seedRoom(doc: Y.Doc, seed: ReceiptSeed, newPersonId: () => ParticipantId): void {
  const stored = receiptSeedSchema.encode(seed);
  doc.transact(() => {
    seedDetails(doc, stored);
    seedItems(doc, stored.items);
    seedRoster(doc, stored.roster, newPersonId);
  });
}

/**
 * Stores the seed's details of the room in its `meta` map: its title, address and the rest, total,
 * tax, service charge, tips and currencies. A tax or service charge the seed leaves out is left
 * out, which the room reads as none. A blank address, phone, website, time or meal type is left
 * out. A missing currency is stored as USD. The exchange is stored only when the seed has a display
 * currency, from the receipt's currency, with a missing rate as 0 and a missing date as `''`.
 */
function seedDetails(doc: Y.Doc, seed: StoredSeed): void {
  const meta = metaOf(doc);
  const base = seed.currency ?? currencyCodeSchema.encode(defaultCurrencyCode);
  for (const [key, value] of Object.entries({
    title: seed.title,
    ...Object.fromEntries(
      (['address', 'phone', 'website', 'purchasedAt', 'mealType'] as const)
        .map((key) => [key, seed[key]?.trim() ?? ''] as const)
        .filter(([, value]) => value !== ''),
    ),
    total: seed.total,
    ...(seed.tax !== undefined ? { tax: seed.tax } : {}),
    ...(seed.serviceCharge !== undefined ? { serviceCharge: seed.serviceCharge } : {}),
    cardTipEur: seed.cardTipEur,
    cashTipEur: seed.cashTipEur,
    bankUsd: seed.bankUsd,
    currency: base,
    ...(seed.displayCurrency !== undefined
      ? {
          exchange: storedExchange(
            base,
            seed.displayCurrency,
            seed.rate ?? null,
            seed.rateDate ?? null,
          ),
        }
      : {}),
  })) {
    meta.set(key, value);
  }
}

/**
 * Stores each of the seed's items under its id, which decoding filled in when it was empty, in the
 * seed's order. An item the receipt printed no name for is named "Receipt Item".
 */
function seedItems(doc: Y.Doc, items: StoredSeed['items']): void {
  items.forEach((item) => {
    itemsOf(doc).set(
      item.id,
      itemRow(item.name !== '' ? item.name : 'Receipt Item', item.en, item.eur),
    );
  });
  itemOrderOf(doc).push(items.map((item) => item.id));
}

function seedRoster(doc: Y.Doc, roster: readonly string[], newPersonId: () => ParticipantId): void {
  roster.forEach((name) => {
    if (findParticipant(readPeople(doc), name) !== undefined) return;
    addPerson(doc, name, newPersonId());
  });
}
