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
  type RoomMetaFields,
  findParticipant,
  nameKey,
} from '@/domain/receipt/roomSnapshot';

import { shownNumbers } from './shownNames';

// How a room's details, items and exchange are written down, as JSON holds them. `roomMetaSchema`
// and `receiptItemFieldsSchema` read them back.

type Stored = string | number;

/** A printed total of none is stored as `''`, since 0 is a total. */
const DETAIL_ENCODERS: {
  readonly [K in keyof RoomMetaFields]: (value: RoomMetaFields[K]) => Stored;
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

const ITEM_ENCODERS: {
  readonly [K in keyof ItemFields]: (value: ItemFields[K]) => Stored;
} = {
  name: (name) => name,
  en: (en) => en,
  eur: (amount) => encodeAmount(amount),
};

/** One of the room's details, as it's stored. */
export function storedDetail<K extends keyof RoomMetaFields>(
  key: K,
  value: RoomMetaFields[K],
): Stored {
  const encode: (value: RoomMetaFields[K]) => Stored = DETAIL_ENCODERS[key];
  return encode(value);
}

/** One of an item's fields, as it's stored. */
export function storedItemField<K extends keyof ItemFields>(
  field: K,
  value: ItemFields[K],
): Stored {
  const encode: (value: ItemFields[K]) => Stored = ITEM_ENCODERS[field];
  return encode(value);
}

/** An item's fields, as they're stored. */
export function storedItem({ name, en, eur }: ItemFields) {
  return {
    name: storedItemField('name', name),
    en: storedItemField('en', en),
    eur: storedItemField('eur', eur),
  };
}

function exchangeOf(
  base: string,
  currency: string | null,
  rate: Stored | null,
  date: string | null,
) {
  return { base, currency: currency ?? '', rate: rate ?? 0, date: date ?? '' };
}

/**
 * The exchange, as it's stored: one plain object, always written whole, so two phones writing it
 * at once never mix one's currency with the other's rate. `base` is the receipt's currency the rate
 * is from, and none is written as `''`, 0 and `''`.
 */
export function storedExchange(
  base: CurrencyCode,
  currency: CurrencyCode | null,
  rate: Rate | null,
  date: RateDate | null,
) {
  return exchangeOf(
    currencyCodeSchema.encode(base),
    currency === null ? null : currencyCodeSchema.encode(currency),
    rate === null ? null : rateSchema.encode(rate),
    date === null ? null : rateDateSchema.encode(date),
  );
}

type SeedText = ReturnType<typeof receiptSeedSchema.encode>;

/**
 * The seed's details, as they're stored. A tax, service charge, address, phone, website, time or
 * meal type the seed leaves out, or leaves blank, is left out, which the room reads as none. A
 * missing currency is USD. The exchange is there only when the seed has a display currency.
 */
function seedDetails(seed: SeedText): Readonly<Record<string, unknown>> {
  const base = seed.currency ?? currencyCodeSchema.encode(defaultCurrencyCode);
  const { displayCurrency, rate = null, rateDate = null } = seed;
  const printed = (['address', 'phone', 'website', 'purchasedAt', 'mealType'] as const)
    .map((key) => [key, seed[key]?.trim() ?? ''] as const)
    .filter(([, value]) => value !== '');
  return {
    title: seed.title,
    ...Object.fromEntries(printed),
    total: seed.total,
    ...(seed.tax !== undefined ? { tax: seed.tax } : {}),
    ...(seed.serviceCharge !== undefined ? { serviceCharge: seed.serviceCharge } : {}),
    cardTipEur: seed.cardTipEur,
    cashTipEur: seed.cashTipEur,
    bankUsd: seed.bankUsd,
    currency: base,
    ...(displayCurrency !== undefined
      ? { exchange: exchangeOf(base, displayCurrency, rate, rateDate) }
      : {}),
  };
}

/** The roster's names that name someone new, in order: not a blank one, nor one already shown. */
function newNames(roster: readonly string[]): readonly string[] {
  return roster.reduce<readonly string[]>((names, name) => {
    const numbers = shownNumbers(names);
    const people = names.map((each, index) => ({ name: each, number: numbers[index] ?? null }));
    const isNew = nameKey(name) !== null && findParticipant(people, name) === undefined;
    return isNew ? [...names, name.trim()] : names;
  }, []);
}

/**
 * A seed, as a new room stores it: its details, its items in order, each under the id decoding gave
 * it, and the names of the people to add. An item printed with no name is named "Receipt Item".
 */
export function storedSeed(seed: ReceiptSeed): {
  readonly details: Readonly<Record<string, unknown>>;
  readonly items: readonly {
    readonly id: ItemId;
    readonly values: Readonly<Record<string, unknown>>;
  }[];
  readonly people: readonly string[];
} {
  const stored = receiptSeedSchema.encode(seed);
  return {
    details: seedDetails(stored),
    items: seed.items.map(({ id }, index) => {
      const { name = '', en = '', eur = 0 } = stored.items[index] ?? {};
      return { id, values: { name: name !== '' ? name : 'Receipt Item', en, eur } };
    }),
    people: newNames(stored.roster),
  };
}
