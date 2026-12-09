import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { type Amount, MAX_AMOUNT, amountSchema } from '../money/amount';
import { currencyCodeSchema } from '../money/currency';
import { totalMismatch } from './receiptTotal';

/** Currencies with 0, 2, 3 and 4 decimals, and the decimals ISO 4217 gives each. */
const currency = fc.constantFrom(
  { code: currencyCodeSchema.decode('JPY'), exponent: 0 },
  { code: currencyCodeSchema.decode('USD'), exponent: 2 },
  { code: currencyCodeSchema.decode('EUR'), exponent: 2 },
  { code: currencyCodeSchema.decode('KWD'), exponent: 3 },
  { code: currencyCodeSchema.decode('CLF'), exponent: 4 },
);

/** Less than half a minor unit, which an amount may be written with past its currency's decimals. */
const subMinor = fc.oneof(fc.constant(0), fc.double({ min: -0.4, max: 0.4, noNaN: true }));

/**
 * An amount that counts as `minor` minor units, written with a fraction of a minor unit or none,
 * such as 3.333 EUR for 333 cents.
 */
function written(minor: number, exponent: number): fc.Arbitrary<Amount> {
  return subMinor.map((fraction) => amountSchema.decode((minor + fraction) / 10 ** exponent));
}

/** The most minor units `exponent` decimals give an amount: `MAX_AMOUNT`'s. */
function limitMinor(exponent: number): number {
  return MAX_AMOUNT * 10 ** exponent;
}

/**
 * The most minor units a total misses its items by: up to 1e9, or half the limit, so a total stays
 * within it.
 */
function largestGap(exponent: number): number {
  return Math.min(1e9, Math.floor(limitMinor(exponent) / 2));
}

/**
 * A receipt in a currency: items of whole minor units, discounts below 0 included, each written
 * with or without a fraction of a minor unit, and their sum in minor units. Each item is at most
 * 1e9 minor units either way, or a 62nd of the limit, so 30 of them and a gap stay within it.
 */
const receipt = currency.chain(({ code, exponent }) => {
  const most = Math.min(1e9, Math.floor(limitMinor(exponent) / 62));
  return fc.array(fc.integer({ min: -most, max: most }), { maxLength: 30 }).chain((minors) =>
    fc.record({
      code: fc.constant(code),
      exponent: fc.constant(exponent),
      itemsMinor: fc.constant(minors.reduce((sum, minor) => sum + minor, 0)),
      items: fc.tuple(...minors.map((minor) => written(minor, exponent))),
    }),
  );
});

/** `number`, with minus zero as 0: a total of minus zero minor units is 0, so none shows as "-0.00". */
function withoutMinusZero(number: number): number {
  return number === 0 ? 0 : number;
}

describe('totalMismatch', () => {
  it('finds no mismatch for a total within one minor unit of the items, in any currency', () => {
    const matching = receipt.chain((r) =>
      fc
        .constantFrom(-1, 0, 1)
        .chain((off) => written(r.itemsMinor + off, r.exponent))
        .map((total) => ({ ...r, total })),
    );
    fc.assert(
      fc.property(matching, ({ items, total, code }) => {
        expect(totalMismatch(items, total, code)).toBeNull();
      }),
    );
  });

  it('gives the sum, the total and the difference for a total two or more minor units off', () => {
    const missing = receipt.chain((r) =>
      fc
        .tuple(fc.integer({ min: 2, max: largestGap(r.exponent) }), fc.boolean())
        .chain(([gap, over]) => {
          const off = over ? gap : -gap;
          return written(r.itemsMinor + off, r.exponent).map((total) => ({ ...r, off, total }));
        }),
    );
    fc.assert(
      fc.property(missing, ({ items, total, code, exponent, itemsMinor, off }) => {
        const unit = 10 ** exponent;
        expect(totalMismatch(items, total, code)).toStrictEqual({
          itemsSum: itemsMinor / unit,
          total: withoutMinusZero((itemsMinor + off) / unit),
          difference: off / unit,
          short: off > 0,
        });
      }),
      {
        examples: [
          // Found by a soak run on #279.
          [
            {
              code: currencyCodeSchema.decode('USD'),
              exponent: 2,
              itemsMinor: 18,
              items: [amountSchema.decode(0.18)],
              off: -18,
              total: amountSchema.decode(-5e-324),
            },
          ],
        ],
      },
    );
  });
});
