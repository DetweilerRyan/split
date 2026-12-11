import { z } from 'zod';
import type { ParsedField } from '@/utils/schemas/parsedFieldGeneric';
import { type CurrencyCode, currencyExponent, defaultCurrencyCode } from './currency';
import type { Locale } from '@/domain/locale/locale';

/**
 * An amount or rate as it's stored or typed: a number, or text a field gives as the person types.
 * Text is read as `Number` reads it, except that blank text holds no number.
 */
const writtenNumber = z.union([z.number(), z.string()]);

/** The number `written` holds, or `NaN` when it holds none. Minus zero reads as 0. */
function toNumber(written: number | string): number {
  const number = typeof written === 'number' ? written : textToNumber(written);
  return number === 0 ? 0 : number;
}

function textToNumber(text: string): number {
  return text.trim() === '' ? Number.NaN : Number(text);
}

/**
 * The largest number of minor units, either way, a receipt's amount may hold: 10^13. So the largest
 * amount is `maxAmount(code)`, which is larger in a currency with fewer decimals: 10 trillion JPY,
 * 100 billion EUR, 10 billion KWD, 1 billion CLF. Its minor units stay safe integers, with room for
 * a seed's sums. The arithmetic:
 *
 * - A seed holds at most 200 items, `MAX_ITEMS`, a tax, a service charge and two tips. Its totals,
 *   and each person's shares of them, add up at most those 204 amounts: 204 × 10^13 = 2.04 × 10^15
 *   minor units.
 * - That's under `Number.MAX_SAFE_INTEGER`, about 9.007 × 10^15, with room to spare: 4.4 times.
 *
 * A room can grow past a seed's 200 items, as people add them. Its sums stay finite, but
 * aren't exact past roughly 900 amounts at the limit, in any currency.
 *
 * A total converted to the display currency isn't bounded by this. A test in `receiptSeed.test.ts`
 * checks the arithmetic against `MAX_ITEMS`.
 */
export const MAX_MINOR = 10_000_000_000_000;

/**
 * The largest amount, either way, a receipt in `code` may hold: `MAX_MINOR` minor units, in the
 * currency's major units, such as 100000000000 for EUR. It's exact, since it's a power of ten.
 */
export function maxAmount(code: CurrencyCode): number {
  return MAX_MINOR / 10 ** currencyExponent(code);
}

/**
 * Whether `value` is within `code`'s limit: from `-maxAmount(code)` to `maxAmount(code)`, the
 * limits included. `amountSchema` refuses an amount that isn't, and the receipt seed names it.
 */
export function withinLimit(value: number, code: CurrencyCode): boolean {
  return Math.abs(value) <= maxAmount(code);
}

/**
 * Why an amount past `maxAmount(code)` is refused, and what to do, after the field's name. It gives
 * the limit's digits, as an agent writes an amount.
 */
export function amountPastLimit(code: CurrencyCode): string {
  return pastLimitMessage(`-${maxAmount(code)}`, code);
}

/** Why a value past `maxAmount(code)` is refused, for a field whose values start at `least`. */
function pastLimitMessage(least: string, code: CurrencyCode): string {
  const max = maxAmount(code);
  return `must be from ${least} to ${max} ${code}, the largest amount SplitSmart splits in ${code}; check where the amount's decimal point is`;
}

/**
 * The least tip a receipt may hold: 0. A tip is money paid on top of the bill, so it can't be
 * negative, as the owner decided on #304. Money taken off the bill is a discount, an item.
 */
export const MIN_TIP = 0;

/**
 * Why a tip of `value` in `code` is refused, or `null` when it isn't: `negative` below `MIN_TIP`,
 * and `pastLimit` past `maxAmount(code)`. A tip that's both is `negative`, since the limit's range
 * wouldn't say what's wrong with it.
 */
export function tipRefusal(value: number, code: CurrencyCode): 'negative' | 'pastLimit' | null {
  if (value < MIN_TIP) return 'negative';
  return withinLimit(value, code) ? null : 'pastLimit';
}

/** Why a negative tip is refused, and what to do, after the field's name. */
export const TIP_NEGATIVE = `must be at least ${MIN_TIP}, since a tip can't be negative; enter money taken off the bill, such as a discount, as an item with a negative eur`;

/**
 * Why a negative tax or service charge is refused, and what to do, after the field's name. The
 * owner decided on #357 that neither is negative on a diner's receipt: a refund or reversal is an
 * item.
 */
export const CHARGE_NEGATIVE = `must be at least ${MIN_TIP}, since a tax or service charge can't be negative; enter a refund or reversal as an item with a negative eur`;

/** Why a tip past `maxAmount(code)` is refused, and what to do, after the field's name. */
export function tipPastLimit(code: CurrencyCode): string {
  return pastLimitMessage(String(MIN_TIP), code);
}

/**
 * An amount of money in a receipt whose currency is `code`, such as an item's price, a tip or a bank
 * charge: a number from `-maxAmount(code)` to `maxAmount(code)`, decoded from a number or from text,
 * and encoded as a number. It may be negative, as the receipt seed's amounts may, and it's never
 * minus zero, so none shows as "-0.00". Each call builds the schema afresh: a caller that reads many
 * amounts in one currency, such as a room's items, builds it once and reuses it.
 */
export function amountSchema(code: CurrencyCode) {
  const pastLimit = amountPastLimit(code);
  return checkedAmountSchema((amount) => (withinLimit(amount, code) ? null : pastLimit));
}

/**
 * A tip in a receipt whose currency is `code`: an amount from `MIN_TIP` to `maxAmount(code)`,
 * decoded and encoded as `amountSchema` does. It refuses any other with the one message
 * `tipRefusal` picks.
 */
export function tipSchema(code: CurrencyCode) {
  return atLeastZeroSchema(code, TIP_NEGATIVE);
}

/**
 * A tax or service charge in a receipt whose currency is `code`, held to a tip's range and refused
 * as a tip is, but with `CHARGE_NEGATIVE` for a negative one.
 */
export function chargeSchema(code: CurrencyCode) {
  return atLeastZeroSchema(code, CHARGE_NEGATIVE);
}

/** An amount from `MIN_TIP` to `maxAmount(code)`, refusing a negative one with `negative`. */
function atLeastZeroSchema(code: CurrencyCode, negative: string) {
  const pastLimit = tipPastLimit(code);
  return checkedAmountSchema((value) => {
    const refusal = tipRefusal(value, code);
    if (refusal === null) return null;
    return refusal === 'negative' ? negative : pastLimit;
  });
}

/**
 * An amount of money, decoded from a number or from text and encoded as a number, refused with the
 * message `refusal` gives it, when it gives one. It's never minus zero.
 */
function checkedAmountSchema(refusal: (value: number) => string | null) {
  return z.codec(
    writtenNumber,
    z
      .number()
      .superRefine((value, ctx) => {
        const message = refusal(value);
        if (message !== null) ctx.addIssue({ code: 'custom', message });
      })
      .refine((amount) => !Object.is(amount, -0))
      .brand<'Amount'>(),
    { decode: toNumber, encode: (amount) => amount },
  );
}

/**
 * An amount of money that has been checked against its receipt's currency: at most `MAX_MINOR`
 * minor units either way, so they're safe integers. Only decoding produces one.
 */
export type Amount = z.output<ReturnType<typeof amountSchema>>;

/**
 * An amount as it's stored: its number. It was checked against the receipt's currency when it was
 * decoded, so it's written as it is.
 */
export function encodeAmount(amount: Amount): number {
  return amount;
}

/** No money. */
export const zeroAmount: Amount = amountSchema(defaultCurrencyCode).decode(0);

/**
 * What totals count a stored amount as: its value when it decoded, and 0 when there's none or it
 * didn't, as the owner chose on #183. The amount itself still shows its text, marked.
 */
export function amountOrZero(field: ParsedField<Amount>): Amount {
  return field.kind === 'valid' ? field.value : zeroAmount;
}

/**
 * The largest exchange rate a room may hold: one billion. The largest between current currencies is
 * in the millions, as 1 KWD in IRR. With amounts at most `MAX_MINOR` minor units, a converted total
 * stays finite at any rate under about 10^290, so the bound is for what a person can mean, not for
 * the math.
 */
export const MAX_RATE = 1_000_000_000;

/** Why a rate past `MAX_RATE` is refused, and what to do, after the field's name. */
export const RATE_PAST_LIMIT = `must be at most ${MAX_RATE}, the largest rate SplitSmart converts at; check the rate is 1 receipt-currency unit in the display currency`;

/**
 * An exchange rate: how much one unit of the receipt's currency is worth in the display currency.
 * A number above 0 and at most `MAX_RATE`, decoded from a number or from text, and encoded as a
 * number.
 */
export const rateSchema = z.codec(
  writtenNumber,
  z.number().positive().max(MAX_RATE, { error: RATE_PAST_LIMIT }).brand<'Rate'>(),
  { decode: toNumber, encode: (rate) => rate },
);

/** An exchange rate above 0 and at most `MAX_RATE` that has been checked. Only decoding produces one. */
export type Rate = z.infer<typeof rateSchema>;

/**
 * What a person typed into a field for an amount or a rate: as `ParsedField` reads it, or
 * `pastLimit` when it's a number past `limit`, the currency's `maxAmount` or `MAX_RATE`, so the
 * field can name the limit.
 */
export type TypedField<V> =
  | ParsedField<V>
  | { readonly kind: 'pastLimit'; readonly raw: string; readonly limit: number };

/** A number as a person types it: digits, with a point or a comma before any decimals. */
const TYPED_NUMBER = /^[+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)$/;

/**
 * What a person typed into a field for a number: `empty` when it's blank, the number it holds when
 * it's one, and `invalid` otherwise. A comma may stand for the decimal point, as in `12,50`, which
 * a stored value's codec doesn't read; thousands separators aren't read.
 */
function typedNumber(text: string): ParsedField<number> {
  const trimmed = text.trim();
  if (trimmed === '') return { kind: 'empty' };
  if (!TYPED_NUMBER.test(trimmed)) return { kind: 'invalid', raw: text };
  return { kind: 'valid', value: Number(trimmed.replace(',', '.')) };
}

/**
 * The amount a person typed into a field of a receipt in `code`: `empty` when it's blank, which a
 * field usually writes as 0, the amount when it's a number, `pastLimit` when it's a number past
 * `maxAmount(code)` either way, and `invalid` when it isn't a number. Neither of the last two writes
 * anything.
 */
export function amountFromField(text: string, code: CurrencyCode): TypedField<Amount> {
  const typed = typedNumber(text);
  if (typed.kind !== 'valid') return typed;
  const decoded = amountSchema(code).safeDecode(typed.value);
  // A number as a person types one decodes unless it's past the limit.
  return decoded.success
    ? { kind: 'valid', value: decoded.data }
    : { kind: 'pastLimit', raw: text, limit: maxAmount(code) };
}

/** What a person typed into a tip's field: as `TypedField` reads it, or `negative` below 0. */
export type TypedTip = TypedField<Amount> | { readonly kind: 'negative'; readonly raw: string };

/**
 * The tip a person typed into a field of a receipt in `code`, as `amountFromField` reads an amount,
 * or `negative` when it's a number `tipRefusal` finds negative. Neither `negative` nor `pastLimit`
 * writes anything.
 */
export function tipFromField(text: string, code: CurrencyCode): TypedTip {
  const typed = typedNumber(text);
  if (typed.kind !== 'valid') return typed;
  const refusal = tipRefusal(typed.value, code);
  switch (refusal) {
    case 'negative':
      return { kind: 'negative', raw: text };
    case 'pastLimit':
      return { kind: 'pastLimit', raw: text, limit: maxAmount(code) };
    case null:
      return { kind: 'valid', value: amountSchema(code).decode(typed.value) };
    default: {
      const unhandled: never = refusal;
      return unhandled;
    }
  }
}

/**
 * The rate a person typed into a field: `empty`, no rate, when it's blank or 0, the rate when it's
 * a number above 0, `pastLimit` when it's past `MAX_RATE`, and `invalid`, which writes nothing,
 * otherwise.
 */
export function rateFromField(text: string): TypedField<Rate> {
  const typed = typedNumber(text);
  if (typed.kind !== 'valid') return typed;
  if (typed.value === 0) return { kind: 'empty' };
  if (typed.value > MAX_RATE) return { kind: 'pastLimit', raw: text, limit: MAX_RATE };
  const decoded = rateSchema.safeDecode(typed.value);
  return decoded.success ? { kind: 'valid', value: decoded.data } : { kind: 'invalid', raw: text };
}

/**
 * A stored amount or rate as a field shows it: in full, with at least `minimumFractionDigits`
 * decimals, never rounded, and with no grouping. It uses the decimal separator of `locale`, the
 * viewer's, which the shell passes in. So `amountFromField` and `rateFromField` read it back as the
 * same number.
 */
export function fieldText(value: number, minimumFractionDigits: number, locale: Locale): string {
  const [whole = '', decimals = ''] = positionalText(Math.abs(value)).split('.');
  const shown = decimals.padEnd(minimumFractionDigits, '0');
  const sign = value < 0 ? '-' : '';
  return shown === '' ? `${sign}${whole}` : `${sign}${whole}${decimalSeparator(locale)}${shown}`;
}

/**
 * A number of at least 0 as `String` writes it: the shortest text that reads back as the same
 * number. Any exponent is written out, as `0.0000001` for `1e-7`.
 */
function positionalText(number: number): string {
  const [mantissa = '', exponent = '0'] = String(number).split('e');
  const [whole = '', decimals = ''] = mantissa.split('.');
  const digits = `${whole}${decimals}`;
  const point = whole.length + Number(exponent);
  if (point <= 0) return `0.${'0'.repeat(-point)}${digits}`;
  if (point >= digits.length) return digits.padEnd(point, '0');
  return `${digits.slice(0, point)}.${digits.slice(point)}`;
}

/**
 * The decimal separator a field shows in `locale`: a comma where the locale writes one, and
 * otherwise a point. A field reads only these two, so a locale with another, such as Arabic's `٫`,
 * gets a point.
 */
function decimalSeparator(locale: Locale): ',' | '.' {
  const parts = new Intl.NumberFormat(locale).formatToParts(1.5);
  return parts.find((part) => part.type === 'decimal')?.value === ',' ? ',' : '.';
}

/** An exchange rate as it's shown in `locale`, the viewer's, to 4 decimals. */
export function formatRate(rate: number, locale: Locale): string {
  return new Intl.NumberFormat(locale, {
    minimumFractionDigits: 4,
    maximumFractionDigits: 4,
  }).format(rate);
}
