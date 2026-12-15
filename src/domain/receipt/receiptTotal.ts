import { type Amount, amountOrZero } from '@/domain/money/amount';
import type { ParsedField } from '@/utils/schemas/parsedFieldGeneric';
import { type CurrencyCode, fromMinor, toMinor } from '@/domain/money/currency';

/**
 * How far a receipt's items are from its printed total, in major units of its currency, each
 * rounded to a minor unit.
 */
export type TotalMismatch = {
  /** The items added up. */
  readonly itemsSum: number;
  readonly total: number;
  /** The total less the items' sum: above 0 when the items add up to less. */
  readonly difference: number;
  /** Whether the items add up to less than the total, so a line is missing, not extra. */
  readonly short: boolean;
};

/**
 * How far `items` are from `total` in `currency`, or `null` when they're within one minor unit of
 * it, such as 0.01 EUR, 1 JPY or 0.001 KWD. Each amount is rounded to a minor unit before it's
 * added, as the split counts it.
 */
export function totalMismatch(
  items: readonly Amount[],
  total: Amount,
  currency: CurrencyCode,
): TotalMismatch | null {
  const itemsMinor = items.reduce((sum, amount) => sum + toMinor(amount, currency), 0);
  // Adding 0 makes minus zero, which a tiny negative total rounds to, 0, so none shows as "-0.00".
  const totalMinor = toMinor(total, currency) + 0;
  const differenceMinor = totalMinor - itemsMinor;
  const short = differenceMinor > 1;
  if (!short && differenceMinor >= -1) return null;
  return {
    itemsSum: fromMinor(itemsMinor, currency),
    total: fromMinor(totalMinor, currency),
    difference: fromMinor(differenceMinor, currency),
    short,
  };
}

/** A receipt's lines that add up to its printed total, each as an amount. */
export type PrintedLines = {
  readonly items: readonly Amount[];
  readonly tax: Amount;
  readonly serviceCharge: Amount;
};

/**
 * The amounts `totalMismatch` checks against a receipt's printed total: each item's, then the tax
 * and the service charge, which the receipt adds on top of its items. Tax already in the items'
 * prices isn't among them, since counting it would charge it twice.
 */
export function amountsAgainstTotal({
  items,
  tax,
  serviceCharge,
}: PrintedLines): readonly Amount[] {
  return [...items, tax, serviceCharge];
}

/**
 * Whether the room shows a receipt's tax or service charge, `charge`: when it didn't decode, so
 * the person can see and correct it, or when it's at least one minor unit of `currency`. One that
 * rounds to 0 adds nothing, so it's hidden.
 */
export function showsCharge(charge: ParsedField<Amount>, currency: CurrencyCode): boolean {
  return charge.kind === 'invalid' || toMinor(amountOrZero(charge), currency) !== 0;
}

/**
 * Whether a receipt adds tax or a service charge on top of its items, so a sum names them. One
 * that rounds to 0 minor units of `currency` adds nothing, as the sum counts it.
 */
export function addsTaxOrService(
  { tax, serviceCharge }: Omit<PrintedLines, 'items'>,
  currency: CurrencyCode,
): boolean {
  return toMinor(tax, currency) !== 0 || toMinor(serviceCharge, currency) !== 0;
}
