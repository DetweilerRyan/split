import type { Amount } from '../money/amount';
import { type CurrencyCode, fromMinor, toMinor } from '../money/currency';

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
 * added, as the split counts it. An amount too large to count in minor units never adds up.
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
  // Written so a NaN difference, from two sums too large to be finite, is a mismatch.
  if (!short && differenceMinor >= -1) return null;
  return {
    itemsSum: fromMinor(itemsMinor, currency),
    total: fromMinor(totalMinor, currency),
    difference: fromMinor(differenceMinor, currency),
    short,
  };
}
