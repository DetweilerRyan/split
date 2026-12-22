import { type Rate, rateSchema } from '@/domain/money/amount';
import {
  type CurrencyCode,
  currencyCodeSchema,
  defaultCurrencyCode,
  toMinor,
} from '@/domain/money/currency';
import { type RateDate, rateDateSchema } from '@/domain/money/rateDate';
import { type ReceiptSeed, receiptSeedSchema } from '@/domain/receipt/receiptSeed';
import {
  type ItemId,
  type TipsRecorded,
  findParticipant,
  nameKey,
} from '@/domain/receipt/roomSnapshot';

import { shownNumbers } from './shownNames';

// How a new room's details and items, and its exchange, are written down, as JSON holds them.
// `roomMetaSchema` and `receiptItemFieldsSchema` read them back. Once a room is made, only its
// exchange, its bank charge and a tip the receipt didn't record change (#499).

type Stored = string | number;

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

/**
 * Which of the seed's tips the receipt recorded: each that comes to a minor unit or more, since a
 * seed gives 0 for a tip it doesn't know. Nobody changes one of those once the room is made.
 */
function tipsRecordedIn(seed: ReceiptSeed): TipsRecorded {
  const currency = seed.currency ?? defaultCurrencyCode;
  return {
    cardTipEur: toMinor(seed.cardTipEur, currency) > 0,
    cashTipEur: toMinor(seed.cashTipEur, currency) > 0,
  };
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
 * A seed, as a new room stores it: its details, with which tips it recorded, its items in order, each under the id decoding gave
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
    details: { ...seedDetails(stored), tipsRecorded: tipsRecordedIn(seed) },
    items: seed.items.map(({ id }, index) => {
      const { name = '', en = '', eur = 0 } = stored.items[index] ?? {};
      return { id, values: { name: name !== '' ? name : 'Receipt Item', en, eur } };
    }),
    people: newNames(stored.roster),
  };
}
