import * as Y from 'yjs';
import { type Amount, type Rate, encodeAmount, rateSchema } from '../domain/money/amount';
import { type CurrencyCode, currencyCodeSchema } from '../domain/money/currency';
import { type RateDate, rateDateSchema } from '../domain/money/rateDate';
import {
  type ItemFields,
  type ItemId,
  type Participant,
  type ParticipantId,
  type ReceiptItem,
  type RoomMeta,
  type RoomMetaFields,
  type RoomSnapshot,
  type ReceiptCopy,
  type WhoIsHere,
  findParticipant,
  parseItemId,
  participantFieldsSchema,
  participantId,
  participantOrderSchema,
  receiptItemFieldsSchema,
  roomMetaSchema,
} from '../domain/receipt/roomSnapshot';
import { storedParticipantId, storedParticipants } from './storedParticipants';
import { storedTextSchema } from '@/utils/schemas/storedText';

/**
 * Orders two ids that tie, such as two items with one `order`, by their UTF-16 code units. It reads
 * no locale, so every peer lists the room's items and people in the same order, whatever its
 * language and engine (#300).
 */
function compareIds(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** The key of a participant's claim on an item in the room's `claims` map. */
export type ClaimKey = `${ItemId}::${ParticipantId}`;

export function claimKey(itemId: ItemId, participantId: ParticipantId): ClaimKey {
  return `${itemId}::${participantId}` as const;
}

/**
 * The id of an item stored in the room's `items` map under `key`: its `id` field, or `key` when
 * that isn't text. `null`, with a console warning naming it, when that isn't an item id, which
 * leaves the item and its claims out of the snapshot, as the owner chose on #124.
 */
function storedItemId(value: unknown, key: string): ItemId | null {
  const stored = storedTextSchema(key).parse(value);
  const id = parseItemId(stored);
  if (id === null) {
    console.warn(
      `SplitSmart left out the item stored as ${JSON.stringify(stored)}, and its claims: that isn't an item id.`,
    );
  }
  return id;
}

/** A participant as the room stores them, with where they're listed. */
type ListedParticipant = { readonly participant: Participant; readonly order: number };

/**
 * The participant stored in the room's `participants` map under `key`, with a fallback for each
 * field, and where they're listed: their stored order, or, in a room stored before people had one,
 * their colour, which is how such a room listed them. `null` when the entry isn't a map, or when its
 * id doesn't parse, as `storedParticipantId` says.
 */
function storedParticipant(map: unknown, key: string): ListedParticipant | null {
  if (!(map instanceof Y.Map)) return null;
  const stored = map.toJSON();
  const id = storedParticipantId(stored.id, key);
  if (id === null) return null;
  const participant = { id, ...participantFieldsSchema.parse(stored) };
  const order = participantOrderSchema.parse(stored.order) ?? participant.colorIdx;
  return { participant, order };
}

/**
 * Each participant stored in the room's `participants` map, in the order the room lists them: by
 * their order, then by id, so every phone holding the same document lists them alike.
 */
function listedParticipants(participants: Y.Map<unknown>): readonly ListedParticipant[] {
  const listed: ListedParticipant[] = [];
  participants.forEach((map, key) => {
    const participant = storedParticipant(map, key);
    if (participant !== null) listed.push(participant);
  });
  return listed.sort((a, b) =>
    a.order !== b.order ? a.order - b.order : compareIds(a.participant.id, b.participant.id),
  );
}

/**
 * The item stored in the room's `items` map under `key`, with its fields as `readFields` reads
 * them, each with a fallback and the price against the room's currency, and each participant's
 * claim on it: the one in the room's `claims` map, else the one an older version stored on the item
 * itself. `null` when the entry isn't a map, or when its id doesn't parse, as `storedItemId` says.
 */
function storedItem(
  map: unknown,
  key: string,
  readFields: (stored: unknown) => Omit<ReceiptItem, 'id' | 'claims'>,
  participants: readonly Participant[],
  claims: Y.Map<unknown>,
): ReceiptItem | null {
  if (!(map instanceof Y.Map)) return null;
  const stored = map.toJSON();
  const id = storedItemId(stored.id, key);
  if (id === null) return null;
  const fields = readFields(stored);
  const legacyClaims: unknown = map.get('claims');
  const claimState: Record<ParticipantId, boolean> = {};
  participants.forEach(({ id: participantId }) => {
    const claim = claimKey(id, participantId);
    claimState[participantId] = claims.has(claim)
      ? claims.get(claim) === true
      : legacyClaims instanceof Y.Map && legacyClaims.get(participantId) === true;
  });
  return { id, ...fields, claims: claimState };
}

/**
 * Whether two stored records hold the same keys, each with the same value by `Object.is`. A value
 * that is itself a map or an array is a new object each time it's read, so it never counts as the
 * same; that only means it's decoded again.
 */
function sameEntries(
  a: Readonly<Record<string, unknown>>,
  b: Readonly<Record<string, unknown>>,
): boolean {
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    keys.every((key) => Object.hasOwn(b, key) && Object.is(a[key], b[key]))
  );
}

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

// oxlint-disable-next-line functional/no-classes -- it wraps Yjs's own stateful types (a Y.Doc and its Y.Maps) for useSyncExternalStore, as the owner decided on #83.
export class ReceiptStore {
  // Any peer can store anything under any key, so each entry is checked where it's read.
  private readonly meta: Y.Map<unknown>;
  private readonly participants: Y.Map<unknown>;
  private readonly items: Y.Map<unknown>;
  private readonly claims: Y.Map<unknown>;
  private listeners = new Set<() => void>();
  private whoIsHere: WhoIsHere = { status: 'opening' };
  private copy: ReceiptCopy = 'none';
  private snapshot: RoomSnapshot;
  /** The room's details as last read, kept while what's stored is unchanged. */
  private storedMeta:
    | { readonly stored: Readonly<Record<string, unknown>>; readonly meta: RoomMeta }
    | undefined;

  /**
   * A store over the room's document `ydoc`. `newItemId` makes each new item's id, such as from
   * `createItemId` and the shell's clock and randomness.
   */
  constructor(
    private readonly ydoc: Y.Doc,
    private readonly newItemId: () => ItemId,
  ) {
    this.meta = ydoc.getMap<unknown>('meta');
    this.participants = ydoc.getMap<unknown>('participants');
    this.items = ydoc.getMap<unknown>('items');
    this.claims = ydoc.getMap<unknown>('claims');
    this.snapshot = this.createSnapshot();
    [this.meta, this.participants, this.items, this.claims].forEach((map) => {
      map.observeDeep(() => this.publish());
    });
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  readonly getSnapshot = (): RoomSnapshot => this.snapshot;

  /** Which copy of the receipt the phone holds, which the room's provider tracks. */
  setCopy(copy: ReceiptCopy): void {
    if (copy === this.copy) return;
    this.copy = copy;
    this.publish();
  }

  /** Who's in the room with you now, which the room's provider works out from Liveblocks. */
  setWhoIsHere(whoIsHere: WhoIsHere): void {
    this.whoIsHere = whoIsHere;
    this.publish();
  }

  /** Writes one of the room's details, encoded through its codec. */
  setMeta<K extends keyof RoomMetaFields>(key: K, value: RoomMetaFields[K]): void {
    const encode: (value: RoomMetaFields[K]) => string | number = META_ENCODERS[key];
    this.meta.set(key, encode(value));
  }

  /**
   * Writes the currency the receipt is shown in, the rate to it, and the day of that rate, together.
   * Each is encoded through its codec, and none is written as sync.md says.
   */
  setExchangeRate(
    displayCurrency: CurrencyCode | null,
    rate: Rate | null,
    rateDate: RateDate | null,
  ): void {
    this.ydoc.transact(() => {
      this.meta.set(
        'displayCurrency',
        displayCurrency === null ? '' : currencyCodeSchema.encode(displayCurrency),
      );
      this.meta.set('rate', rate === null ? 0 : rateSchema.encode(rate));
      this.meta.set('rateDate', rateDate === null ? '' : rateDateSchema.encode(rateDate));
    });
  }

  /**
   * Adds a participant with this name, and returns it. Returns `null`, and adds nobody, when the
   * name has no letter or digit, or when it stands for a participant already on the bill.
   */
  addParticipant(name: string): Participant | null {
    const trimmed = name.trim();
    const id = participantId(trimmed);
    if (id === null || this.participants.has(id)) return null;
    if (findParticipant(storedParticipants(this.participants), trimmed) !== undefined) return null;
    const colorIdx = this.participants.size % 7;
    const participant = new Y.Map<unknown>();
    participant.set('id', id);
    participant.set('name', trimmed);
    participant.set('colorIdx', colorIdx);
    // After everyone on this phone's receipt. Someone joining at the same moment on another phone
    // may get the same order; the ids then decide, alike on every phone (#397).
    participant.set('order', (listedParticipants(this.participants).at(-1)?.order ?? -1) + 1);
    this.participants.set(id, participant);
    return { id, name: trimmed, colorIdx };
  }

  removeParticipant(id: ParticipantId): void {
    this.ydoc.transact(() => {
      this.participants.delete(id);
      this.claims.forEach((_value, key) => {
        if (key.endsWith(`::${id}`)) this.claims.delete(key);
      });
    });
  }

  toggleClaim(itemId: ItemId, participantId: ParticipantId): void {
    const key = claimKey(itemId, participantId);
    const item = this.items.get(itemId);
    if (!(item instanceof Y.Map)) return;
    const legacyClaims: unknown = item.get('claims');
    const legacyValue =
      legacyClaims instanceof Y.Map ? legacyClaims.get(participantId) === true : false;
    const current = this.claims.has(key) ? this.claims.get(key) === true : legacyValue;
    this.claims.set(key, !current);
  }

  setClaims(itemId: ItemId, participantIds: readonly ParticipantId[], selected: boolean): void {
    this.ydoc.transact(() => {
      participantIds.forEach((id) => this.claims.set(claimKey(itemId, id), selected));
    });
  }

  /** Writes one of an item's fields, encoded through its codec. */
  updateItem<K extends keyof ItemFields>(id: ItemId, field: K, value: ItemFields[K]): void {
    const encode: (value: ItemFields[K]) => string | number = ITEM_ENCODERS[field];
    const item = this.items.get(id);
    if (item instanceof Y.Map) item.set(field, encode(value));
  }

  addItem(name: string, en: string, eur: Amount): void {
    const id = this.newItemId();
    const item = new Y.Map<unknown>();
    item.set('id', id);
    item.set('order', this.items.size);
    item.set('name', name);
    item.set('en', en);
    item.set('eur', encodeAmount(eur));
    this.items.set(id, item);
  }

  deleteItem(id: ItemId): void {
    this.items.delete(id);
  }

  private publish(): void {
    this.snapshot = this.createSnapshot();
    this.listeners.forEach((listener) => listener());
  }

  /**
   * The room's details, decoded. While what's stored is unchanged, it's the same object as last
   * time, so a component given a decoded value, such as the purchase time, isn't given a new one
   * each time an item or a claim changes.
   */
  private readMeta(): RoomMeta {
    const stored = this.meta.toJSON();
    if (this.storedMeta === undefined || !sameEntries(this.storedMeta.stored, stored)) {
      this.storedMeta = { stored, meta: roomMetaSchema.parse(stored) };
    }
    return this.storedMeta.meta;
  }

  private createSnapshot(): RoomSnapshot {
    const participants = listedParticipants(this.participants).map(
      ({ participant }) => participant,
    );

    // Items' prices are read against the room's currency.
    const meta = this.readMeta();
    // One schema reads every item, so a room's 200 items don't each build their own.
    const fieldsSchema = receiptItemFieldsSchema(meta.currency);
    const items: ReceiptItem[] = [];
    this.items.forEach((map, key) => {
      const item = storedItem(
        map,
        key,
        (stored) => fieldsSchema.parse(stored),
        participants,
        this.claims,
      );
      if (item !== null) items.push(item);
    });
    items.sort((a, b) => {
      // Each order is a finite number, as roomSnapshot.ts reads it; the ids decide a tie.
      const byOrder = a.order - b.order;
      return byOrder !== 0 ? byOrder : compareIds(a.id, b.id);
    });

    return {
      ...meta,
      participants,
      items,
      copy: this.copy,
      whoIsHere: this.whoIsHere,
    };
  }
}
