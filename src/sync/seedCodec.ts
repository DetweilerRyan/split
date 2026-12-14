import * as Y from 'yjs';
import type { z } from 'zod';
import { currencyCodeSchema, defaultCurrencyCode } from '../domain/money/currency';
import { type ReceiptSeed, receiptSeedSchema } from '../domain/receipt/receiptSeed';
import { participantId } from '../domain/receipt/roomSnapshot';

/** A seed in its stored form, as the room's document holds it. */
type StoredSeed = z.input<typeof receiptSeedSchema>;

/**
 * A new room's document holding `seed`, in its stored form, as one Yjs update, for the server to
 * write into the room it creates. The seed is already decoded, so nothing here checks it again.
 */
export function seedUpdate(seed: ReceiptSeed): Uint8Array {
  const doc = new Y.Doc();
  const stored = receiptSeedSchema.encode(seed);
  addDetails(doc.getMap<unknown>('meta'), stored);
  addRoster(doc.getMap<unknown>('participants'), stored.roster);
  addItems(doc.getMap<unknown>('items'), stored.items);
  return Y.encodeStateAsUpdate(doc);
}

/**
 * Stores the seed's details of the room in its `meta` map: its title, address and the rest, total,
 * tax, service charge, tips and currencies. A tax or service charge the seed leaves out is left
 * out, which the room reads as none. A blank address, phone, website, time or meal type is left
 * out. A missing currency is stored as USD. The display currency, rate and rate date are stored
 * only when the seed has a display currency, with a missing rate as 0 and a missing date as `''`.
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
    ...(seed.tax !== undefined ? { tax: seed.tax } : {}),
    ...(seed.serviceCharge !== undefined ? { serviceCharge: seed.serviceCharge } : {}),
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
    meta.set(key, value);
  }
}

/**
 * Stores each of the seed's items in the room's `items` map, under its id, which decoding filled
 * in when it was empty, with its place in the seed as its order. An item the receipt printed no
 * name for is named "Receipt Item".
 */
function addItems(items: Y.Map<unknown>, seedItems: StoredSeed['items']): void {
  seedItems.forEach((item, index) => {
    const added = new Y.Map<unknown>();
    added.set('id', item.id);
    added.set('order', index);
    added.set('name', item.name !== '' ? item.name : 'Receipt Item');
    added.set('en', item.en);
    added.set('eur', item.eur);
    items.set(item.id, added);
  });
}

/**
 * Adds each roster name as a participant, coloured and listed by its place in the roster. Skips a
 * name with no letter or digit, and a name that stands for a participant an earlier name added.
 */
function addRoster(participants: Y.Map<unknown>, roster: readonly string[]): void {
  roster.forEach((name, index) => {
    const id = participantId(name);
    if (id === null || participants.has(id)) return;
    const participant = new Y.Map<unknown>();
    participant.set('id', id);
    participant.set('name', name.trim());
    participant.set('colorIdx', index % 7);
    participant.set('order', index);
    participants.set(id, participant);
  });
}
