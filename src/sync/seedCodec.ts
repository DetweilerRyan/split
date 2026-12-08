import LZString from 'lz-string';
import * as Y from 'yjs';
import type { z } from 'zod';
import { currencyCodeSchema, defaultCurrencyCode } from '../domain/money/currency';
import {
  type ReceiptSeed,
  formatSeedIssues,
  receiptSeedSchema,
} from '../domain/receipt/receiptSeed';
import { findParticipant, participantId } from '../domain/receipt/roomSnapshot';
import { type RoomId, createRoomId } from '../domain/room/roomId';
import { decodeRoomId, encodeRoomId, roomPath } from '../domain/room/roomPath';
import { storedParticipants } from './storedParticipants';

export type HydrationOptions = {
  readonly forceReset?: boolean | undefined;
};

export type ParsedIngestUrl = {
  readonly seed: ReceiptSeed;
  readonly roomId: RoomId;
  readonly encodedRoom: string;
  readonly redirectUrl: string;
};

/** A seed in its stored form, as JSON and links carry it. */
type StoredSeed = z.input<typeof receiptSeedSchema>;

/**
 * What reading a seed's text gave: the decoded seed, text that holds no seed at all, or a seed the
 * schema refuses. Each error says what's wrong, naming each field that doesn't decode.
 */
export type SeedReading =
  | { readonly kind: 'seed'; readonly seed: ReceiptSeed }
  | { readonly kind: 'unreadable'; readonly error: string }
  | { readonly kind: 'invalid'; readonly error: string };

export const INGEST_PATH = '/ingest';

/** The seed as JSON text, in its stored form. */
export function seedJson(seed: ReceiptSeed): string {
  return JSON.stringify(receiptSeedSchema.encode(seed));
}

export function encodeSeed(seed: ReceiptSeed): string {
  return LZString.compressToEncodedURIComponent(seedJson(seed));
}

export function buildIngestUrl(origin: string, seed: ReceiptSeed): string {
  return `${origin.replace(/\/+$/, '')}${INGEST_PATH}#ingest=${encodeURIComponent(seedJson(seed))}`;
}

/** The value `text` holds as JSON, or as JSON lz-string compressed, or `undefined` for neither. */
function seedValue(text: string): unknown {
  const content = text.trim();
  try {
    return JSON.parse(content);
  } catch {}
  // lz-string's type says it returns a string, but it gives `null` or `''` for text it can't read.
  const json: unknown = LZString.decompressFromEncodedURIComponent(content);
  if (typeof json !== 'string' || json === '') return undefined;
  try {
    return JSON.parse(json);
  } catch {
    return undefined;
  }
}

/**
 * Reads a seed from `text`: JSON, or JSON lz-string compressed, as `seedJson` and `encodeSeed`
 * write it. The seed is decoded with `receiptSeedSchema`.
 */
export function readSeed(text: string): SeedReading {
  const value = seedValue(text);
  if (value === undefined) {
    return { kind: 'unreadable', error: 'The text is neither seed JSON nor a compressed seed.' };
  }
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return { kind: 'invalid', error: 'Seed must be a JSON object.' };
  }
  const result = receiptSeedSchema.safeParse(value);
  return result.success
    ? { kind: 'seed', seed: result.data }
    : {
        kind: 'invalid',
        error: `Invalid seed: ${formatSeedIssues(result.error.issues).join('; ')}.`,
      };
}

export function parseIngestUrl(href: string): ParsedIngestUrl | { readonly error: string } | null {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return { error: 'The ingest link is not a valid URL.' };
  }

  const hashParams = new URLSearchParams(url.hash.slice(1));
  const rawIngest = hashParams.has('ingest')
    ? hashParams.get('ingest')
    : url.searchParams.get('ingest');
  if (rawIngest === null) return null;

  const reading = readSeed(rawIngest);
  if (reading.kind !== 'seed') return { error: linkSeedError(reading, 'ingest link') };
  const roomId = createRoomId();
  const encodedRoom = encodeRoomId(roomId);
  return {
    seed: reading.seed,
    roomId,
    encodedRoom,
    redirectUrl: `${url.origin}${roomPath(roomId)}`,
  };
}

/** Why a link's seed was refused, for the page the link opens to show. */
function linkSeedError(
  reading: Exclude<SeedReading, { readonly kind: 'seed' }>,
  link: 'ingest link' | 'room link',
): string {
  return reading.kind === 'unreadable'
    ? `The ${link} does not contain valid JSON.`
    : `Receipt data failed validation: ${reading.error}`;
}

/** The `sessionStorage` key for a seed waiting to be applied to a room. */
export type PendingSeedKey = `splitsmart-ingest-${RoomId}`;

export function pendingSeedKey(roomId: RoomId): PendingSeedKey {
  return `splitsmart-ingest-${roomId}` as const;
}

/**
 * The room an old room link's hash names, `null` for none or one the app never generated, and the
 * seed it carries, decoded, `null` for none. A seed that doesn't read gives an error instead, as
 * the owner decided for #183, so the link doesn't open.
 */
export function parseRoomHash(
  hash: string,
):
  | { readonly roomId: RoomId | null; readonly seed: ReceiptSeed | null }
  | { readonly error: string } {
  const params = new URLSearchParams(hash.replace(/^#/, ''));
  const roomId = decodeRoomId(params.get('room'));
  const seedText = params.get('seed');
  if (seedText === null) return { roomId, seed: null };
  const reading = readSeed(seedText);
  return reading.kind === 'seed'
    ? { roomId, seed: reading.seed }
    : { error: linkSeedError(reading, 'room link') };
}

/**
 * Writes `seed` into the room's document, in its stored form, as `receiptSeedSchema` encodes it.
 * The seed is already decoded, so nothing here checks it again.
 */
export function hydrateFromSeed(
  ydoc: Y.Doc,
  seed: ReceiptSeed,
  { forceReset = false }: HydrationOptions = {},
): void {
  const items = ydoc.getMap<unknown>('items');
  const participants = ydoc.getMap<unknown>('participants');
  const meta = ydoc.getMap<unknown>('meta');
  const claims = ydoc.getMap<unknown>('claims');
  const stored = receiptSeedSchema.encode(seed);

  ydoc.transact(() => {
    if (forceReset) {
      items.forEach((_value, key) => items.delete(key));
      participants.forEach((_value, key) => participants.delete(key));
      claims.forEach((_value, key) => claims.delete(key));
      meta.forEach((_value, key) => meta.delete(key));
    }

    addDetails(meta, stored);
    addRoster(participants, stored.roster);
    addItems(items, stored.items, forceReset);
  });
}

/**
 * A new room's document holding `seed`, as one Yjs update, for the server to write into the room
 * it creates. A browser that joins the room reads what `hydrateFromSeed` would have written.
 */
export function seedUpdate(seed: ReceiptSeed): Uint8Array {
  const doc = new Y.Doc();
  hydrateFromSeed(doc, seed);
  return Y.encodeStateAsUpdate(doc);
}

/**
 * Stores the seed's details of the room in its `meta` map: its title, address and the rest, total,
 * tips and currencies. A detail the room already has is kept: `forceReset` clears them all first.
 * A blank address, phone, website, time or meal type is left out. A missing currency is stored as
 * USD. The display currency, rate and rate date are stored only when the seed has a display
 * currency, with a missing rate as 0 and a missing date as `''`.
 */
function addDetails(meta: Y.Map<unknown>, seed: StoredSeed): void {
  for (const [key, value] of Object.entries({
    title: seed.title,
    ...Object.fromEntries(
      (['address', 'phone', 'website', 'purchasedAt', 'mealType'] as const)
        .map((key) => [key, seed[key]?.trim() ?? ''] as const)
        .filter(([, value]) => value !== ''),
    ),
    total: seed.total,
    cardTipEur: seed.cardTipEur,
    cashTipEur: seed.cashTipEur,
    bankUsd: seed.bankUsd,
    currency: seed.currency ?? currencyCodeSchema.encode(defaultCurrencyCode),
    ...(seed.displayCurrency !== undefined
      ? {
          displayCurrency: seed.displayCurrency,
          rate: seed.rate ?? 0,
          rateDate: seed.rateDate ?? '',
        }
      : {}),
  })) {
    if (!meta.has(key)) meta.set(key, value);
  }
}

/**
 * Stores each of the seed's items in the room's `items` map, under its id, which decoding filled
 * in when it was empty. An item the room already has keeps its fields and gets only those it lacks,
 * unless `forceReset` says to replace it. An entry there that isn't a map is left as it is.
 */
function addItems(
  items: Y.Map<unknown>,
  seedItems: StoredSeed['items'],
  forceReset: boolean,
): void {
  seedItems.forEach((item, index) => {
    const { id } = item;
    if (items.has(id) && !forceReset) {
      const existing = items.get(id);
      if (!(existing instanceof Y.Map)) return;
      if (!existing.has('id')) existing.set('id', id);
      if (!existing.has('order')) existing.set('order', index);
      if (!existing.has('name')) existing.set('name', itemName(item.name));
      if (!existing.has('en')) existing.set('en', item.en);
      if (!existing.has('eur')) existing.set('eur', item.eur);
      return;
    }

    const added = new Y.Map<unknown>();
    added.set('id', id);
    added.set('order', index);
    added.set('name', itemName(item.name));
    added.set('en', item.en);
    added.set('eur', item.eur);
    items.set(id, added);
  });
}

/** An item's name, or a stand-in when the receipt printed none. */
function itemName(name: string): string {
  return name !== '' ? name : 'Receipt Item';
}

/**
 * Adds each roster name as a participant, coloured by its place in the roster. Skips a name with
 * no letter or digit, and a name that stands for a participant already in the room, including one
 * stored under an older id.
 */
function addRoster(participants: Y.Map<unknown>, roster: readonly string[]): void {
  roster.forEach((name, index) => {
    const id = participantId(name);
    if (id === null || participants.has(id)) return;
    if (findParticipant(storedParticipants(participants), name) !== undefined) return;
    const participant = new Y.Map<unknown>();
    participant.set('id', id);
    participant.set('name', name.trim());
    participant.set('colorIdx', index % 7);
    participants.set(id, participant);
  });
}
