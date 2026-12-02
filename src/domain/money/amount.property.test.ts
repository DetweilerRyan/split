import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { amountFromField, amountSchema, fieldText, rateFromField, rateSchema } from './amount';

/** Any finite number above 0, from the smallest to the largest a double holds. */
const positive = fc.double({ min: Number.MIN_VALUE, noNaN: true, noDefaultInfinity: true });

/** Any finite number below 0. */
const negative = fc.double({ max: -Number.MIN_VALUE, noNaN: true, noDefaultInfinity: true });

/** Zero, and minus zero, which reads as 0. */
const zero = fc.constantFrom(0, -0);

/** White space a field might hold around the number typed into it. */
const space = fc.constantFrom('', ' ', '\t', '\n  ');

/** A number as it's stored, or as the text a field gives, with white space around it. */
function written(number: number) {
  return fc.oneof(
    fc.constant(number),
    fc.tuple(space, space).map(([before, after]) => `${before}${String(number)}${after}`),
  );
}

/** Text that holds no number: blank, or with letters, a comma or a currency in it. */
const notANumber = fc.oneof(
  space,
  fc.constantFrom('abc', '1,5', '12 EUR', '€12', 'Infinity', '-Infinity', 'NaN', '1..2'),
  fc.constantFrom(Number.NaN, Infinity, -Infinity),
);

describe('amountSchema', () => {
  it('decodes any finite number, stored or typed, as itself, and minus zero as 0', () => {
    const amount = fc.oneof(positive, negative, zero);
    fc.assert(
      fc.property(
        amount.chain((number) => written(number).map((text) => ({ number, text }))),
        ({ number, text }) => {
          expect(Object.is(amountSchema.decode(text), number === 0 ? 0 : number)).toBe(true);
        },
      ),
    );
  });

  it('decodes what it encodes as the same amount', () => {
    fc.assert(
      fc.property(fc.oneof(positive, negative, zero), (number) => {
        const amount = amountSchema.decode(number);
        expect(Object.is(amountSchema.decode(amountSchema.encode(amount)), amount)).toBe(true);
      }),
    );
  });

  it('refuses text or a number that holds no finite number', () => {
    fc.assert(
      fc.property(notANumber, (value) => {
        expect(amountSchema.safeDecode(value).success).toBe(false);
      }),
    );
  });
});

describe('rateSchema', () => {
  it('decodes any number above 0, stored or typed, as itself', () => {
    fc.assert(
      fc.property(
        positive.chain((number) => written(number).map((text) => ({ number, text }))),
        ({ number, text }) => {
          expect(rateSchema.decode(text)).toBe(number);
        },
      ),
    );
  });

  it('decodes what it encodes as the same rate', () => {
    fc.assert(
      fc.property(positive, (number) => {
        const rate = rateSchema.decode(number);
        expect(rateSchema.decode(rateSchema.encode(rate))).toBe(rate);
      }),
    );
  });

  it('refuses 0, a number below it, and text that holds no number', () => {
    fc.assert(
      fc.property(fc.oneof(zero, negative).chain(written), notANumber, (notPositive, noNumber) => {
        expect(rateSchema.safeDecode(notPositive).success).toBe(false);
        expect(rateSchema.safeDecode(noNumber).success).toBe(false);
      }),
    );
  });
});

/**
 * Locales whose numbers are written differently: a decimal point or comma, a minus sign of their
 * own, a mark that sets the text's direction, or digits other than 0 to 9.
 */
const locale = fc.constantFrom(
  'en-US',
  'de-DE',
  'de-CH',
  'fr-FR',
  'sv-SE',
  'fi-FI',
  'nb-NO',
  'he-IL',
  'fa-IR',
  'ar-EG',
  'hi-IN',
  'bn-BD',
  'ps-AF',
  'ja-JP',
);

/** Any finite number. */
const finite = fc.double({ noNaN: true, noDefaultInfinity: true });

describe('fieldText', () => {
  it('writes any amount so that a field reads it back as the same amount', () => {
    fc.assert(
      fc.property(finite, fc.integer({ min: 0, max: 4 }), locale, (value, digits, inLocale) => {
        const typed = amountFromField(fieldText(value, digits, inLocale));
        expect(typed).toStrictEqual({ kind: 'valid', value: amountSchema.decode(value) });
      }),
    );
  });

  it('writes any rate so that a field reads it back as the same rate', () => {
    fc.assert(
      fc.property(positive, locale, (rate, inLocale) => {
        const typed = rateFromField(fieldText(rate, 0, inLocale));
        expect(typed).toStrictEqual({ kind: 'valid', value: rateSchema.decode(rate) });
      }),
    );
  });

  it('writes digits alone, with a hyphen for minus, and at least the decimals asked for', () => {
    fc.assert(
      fc.property(finite, fc.integer({ min: 0, max: 4 }), locale, (value, digits, inLocale) => {
        const text = fieldText(value, digits, inLocale);
        expect(text).toMatch(/^-?\d+(?:[.,]\d+)?$/);
        const decimals = /[.,](\d+)$/.exec(text)?.[1] ?? '';
        expect(decimals.length).toBeGreaterThanOrEqual(digits);
      }),
    );
  });
});

/** Locales, each with the decimal separator a field shows in it. */
const localeSeparator = fc.constantFrom(
  ['en-US', '.'],
  ['de-DE', ','],
  ['de-CH', '.'],
  ['fr-FR', ','],
  ['sv-SE', ','],
  ['nb-NO', ','],
  ['ja-JP', '.'],
  ['hi-IN', '.'],
  // Its own separator, `٫`, isn't one a field reads.
  ['ar-EG', '.'],
  ['fa-IR', '.'],
);

describe("fieldText's decimal separator", () => {
  it("is the locale's, a comma or a point, wherever it writes decimals", () => {
    fc.assert(
      fc.property(
        finite,
        fc.integer({ min: 1, max: 4 }),
        localeSeparator,
        (value, digits, [inLocale, separator]) => {
          expect(
            fieldText(value, digits, inLocale)
              .replace(/^-?\d+/, '')
              .at(0),
          ).toBe(separator);
        },
      ),
    );
  });
});
