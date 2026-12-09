import { describe, expect, it } from 'vitest';
import { MAX_AMOUNT, amountSchema } from '../money/amount';
import { currencyCodeSchema } from '../money/currency';
import { totalMismatch } from './receiptTotal';

const EUR = currencyCodeSchema.decode('EUR');
const JPY = currencyCodeSchema.decode('JPY');
const KWD = currencyCodeSchema.decode('KWD');

/** `numbers` decoded as amounts. */
function amounts(...numbers: readonly number[]) {
  return numbers.map((number) => amountSchema.decode(number));
}

/** `number` decoded as an amount. */
function amount(number: number) {
  return amountSchema.decode(number);
}

describe('totalMismatch', () => {
  it('finds no mismatch when the items add up to the total exactly', () => {
    expect(totalMismatch(amounts(12, 4.5), amount(16.5), EUR)).toBeNull();
  });

  it.each([
    ['EUR', EUR, 10.01, 10],
    ['EUR', EUR, 9.99, 10],
    ['JPY', JPY, 1001, 1000],
    ['JPY', JPY, 999, 1000],
    ['KWD', KWD, 10.001, 10],
    ['KWD', KWD, 9.999, 10],
  ])('lets a %s total be one minor unit from the items', (_, currency, total, item) => {
    expect(totalMismatch(amounts(item), amount(total), currency)).toBeNull();
  });

  it.each([
    ['EUR', EUR, 10.02, 10, { itemsSum: 10, total: 10.02, difference: 0.02, short: true }],
    ['JPY', JPY, 998, 1000, { itemsSum: 1000, total: 998, difference: -2, short: false }],
    ['KWD', KWD, 10.002, 10, { itemsSum: 10, total: 10.002, difference: 0.002, short: true }],
  ])(
    'gives the sum, the total and the difference when a %s total is two minor units off',
    (_, currency, total, item, mismatch) => {
      expect(totalMismatch(amounts(item), amount(total), currency)).toStrictEqual(mismatch);
    },
  );

  it('counts a discount line against the other items', () => {
    expect(totalMismatch(amounts(20, -5), amount(15), EUR)).toBeNull();
    expect(totalMismatch(amounts(20, -5), amount(20), EUR)).toStrictEqual({
      itemsSum: 15,
      total: 20,
      difference: 5,
      short: true,
    });
  });

  it('rounds each item to a minor unit before adding them up', () => {
    // Three items of 0.004 EUR are 0.012 EUR as written, but each counts as 0.00 EUR.
    expect(totalMismatch(amounts(0.004, 0.004, 0.004), amount(0.01), EUR)).toBeNull();
    expect(totalMismatch(amounts(0.004, 0.004, 0.004), amount(0.02), EUR)).toStrictEqual({
      itemsSum: 0,
      total: 0.02,
      difference: 0.02,
      short: true,
    });
  });

  // Found by a soak run on #279.
  it('gives a tiny negative total that rounds to no minor units as 0, not minus zero', () => {
    expect(totalMismatch(amounts(0.18), amount(-5e-324), EUR)).toStrictEqual({
      itemsSum: 0.18,
      total: 0,
      difference: -0.18,
      short: false,
    });
  });

  it('rounds the total to a minor unit', () => {
    expect(totalMismatch(amounts(10), amount(10.014), EUR)).toBeNull();
    expect(totalMismatch(amounts(10), amount(10.016), EUR)).toStrictEqual({
      itemsSum: 10,
      total: 10.02,
      difference: 0.02,
      short: true,
    });
  });

  it('finds a mismatch when no items add up to a total above one minor unit', () => {
    expect(totalMismatch([], amount(0.01), EUR)).toBeNull();
    expect(totalMismatch([], amount(0.02), EUR)).toStrictEqual({
      itemsSum: 0,
      total: 0.02,
      difference: 0.02,
      short: true,
    });
  });

  it.each(['JPY', 'EUR', 'KWD', 'CLF'])(
    'counts items at the limit exactly in %s, whose minor units stay safe integers',
    (code) => {
      // Two items of 1,000,000,000 and one of −1,000,000,000 add up to the total, 1,000,000,000,
      // in whole minor units, up to 10^13 each in CLF's 4 decimals.
      const currency = currencyCodeSchema.decode(code);
      expect(
        totalMismatch(amounts(MAX_AMOUNT, MAX_AMOUNT, -MAX_AMOUNT), amount(MAX_AMOUNT), currency),
      ).toBeNull();
      expect(
        totalMismatch(amounts(MAX_AMOUNT, MAX_AMOUNT), amount(MAX_AMOUNT), currency),
      ).toStrictEqual({
        itemsSum: 2_000_000_000,
        total: 1_000_000_000,
        difference: -1_000_000_000,
        short: false,
      });
    },
  );
});
