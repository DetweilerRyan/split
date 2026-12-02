import { z } from 'zod';
import type { ParsedField } from '@/utils/schemas/parsedFieldGeneric';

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
 * An amount of money in a receipt's currency, such as an item's price, a tip or a bank charge: any
 * finite number, decoded from a number or from text, and encoded as a number. It may be negative,
 * as the receipt seed's amounts may, and it's never minus zero, so none shows as "-0.00".
 */
export const amountSchema = z.codec(
  writtenNumber,
  z
    .number()
    .refine((amount) => !Object.is(amount, -0))
    .brand<'Amount'>(),
  { decode: toNumber, encode: (amount) => amount },
);

/** A finite amount of money that has been checked. Only decoding produces one. */
export type Amount = z.infer<typeof amountSchema>;

/** No money. */
export const zeroAmount: Amount = amountSchema.decode(0);

/**
 * What totals count a stored amount as: its value when it decoded, and 0 when there's none or it
 * didn't, as the owner chose on #183. The amount itself still shows its text, marked.
 */
export function amountOrZero(field: ParsedField<Amount>): Amount {
  return field.kind === 'valid' ? field.value : zeroAmount;
}

/**
 * An exchange rate: how much one unit of the receipt's currency is worth in the display currency.
 * Any finite number above 0, decoded from a number or from text, and encoded as a number.
 */
export const rateSchema = z.codec(writtenNumber, z.number().positive().brand<'Rate'>(), {
  decode: toNumber,
  encode: (rate) => rate,
});

/** An exchange rate above 0 that has been checked. Only decoding produces one. */
export type Rate = z.infer<typeof rateSchema>;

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
 * The amount a person typed into a field: `empty` when it's blank, which a field usually writes as 0, the
 * amount when it's a number, and `invalid`, which writes nothing, when it isn't.
 */
export function amountFromField(text: string): ParsedField<Amount> {
  const typed = typedNumber(text);
  if (typed.kind !== 'valid') return typed;
  const decoded = amountSchema.safeDecode(typed.value);
  return decoded.success ? { kind: 'valid', value: decoded.data } : { kind: 'invalid', raw: text };
}

/**
 * The rate a person typed into a field: `empty`, no rate, when it's blank or 0, the rate when it's
 * a number above 0, and `invalid`, which writes nothing, otherwise.
 */
export function rateFromField(text: string): ParsedField<Rate> {
  const typed = typedNumber(text);
  if (typed.kind !== 'valid') return typed;
  if (typed.value === 0) return { kind: 'empty' };
  const decoded = rateSchema.safeDecode(typed.value);
  return decoded.success ? { kind: 'valid', value: decoded.data } : { kind: 'invalid', raw: text };
}

/**
 * A stored amount or rate as a field shows it: in full, with at least `minimumFractionDigits`
 * decimals, never rounded, and with no grouping. It uses the decimal separator of the viewer's
 * locale, unless `locale` names another. So `amountFromField` and `rateFromField` read it back as the
 * same number.
 */
export function fieldText(value: number, minimumFractionDigits: number, locale?: string): string {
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
function decimalSeparator(locale?: string): ',' | '.' {
  const parts = new Intl.NumberFormat(locale).formatToParts(1.5);
  return parts.find((part) => part.type === 'decimal')?.value === ',' ? ',' : '.';
}

/** An exchange rate as it's shown, in the viewer's locale unless `locale` names another, to 4 decimals. */
export function formatRate(rate: number, locale?: string): string {
  return new Intl.NumberFormat(locale, {
    minimumFractionDigits: 4,
    maximumFractionDigits: 4,
  }).format(rate);
}
