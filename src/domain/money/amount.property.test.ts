import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  MAX_RATE,
  RATE_PAST_LIMIT,
  amountFromField,
  amountPastLimit,
  amountSchema,
  fieldText,
  maxAmount,
  rateFromField,
  rateSchema,
} from './amount';
import { type CurrencyCode, currencyCodeSchema } from './currency';
import iso4217 from './iso4217.json' with { type: 'json' };

/** Any number above 0 up to `max`, from the smallest a double holds. */
function upTo(max: number) {
  return fc.double({ min: Number.MIN_VALUE, max, noNaN: true });
}

/** Any finite number past `max`, up to the largest a double holds. */
function past(max: number) {
  return fc.double({ min: max, minExcluded: true, noNaN: true, noDefaultInfinity: true });
}

/** Any currency a room may hold, each number of decimals among them. */
const currency = fc.constantFrom(...iso4217.known).map((code) => currencyCodeSchema.decode(code));

/** Any amount in `code` above 0, up to its limit. */
function positive(code: CurrencyCode) {
  return upTo(maxAmount(code));
}

/** Any amount in `code`, either way, up to its limit, and 0 and minus zero. */
function withinLimit(code: CurrencyCode) {
  return fc.oneof(
    positive(code),
    positive(code).map((amount) => -amount),
    zero,
  );
}

/** Any finite number past `code`'s limit, either way. */
function pastAmountLimit(code: CurrencyCode) {
  return fc.oneof(
    past(maxAmount(code)),
    past(maxAmount(code)).map((amount) => -amount),
  );
}

/** Any currency, with any amount in it up to its limit. */
const amountIn = currency.chain((code) => withinLimit(code).map((number) => ({ code, number })));

/** Any currency, with any number past its limit. */
const pastLimitIn = currency.chain((code) =>
  pastAmountLimit(code).map((number) => ({ code, number })),
);

/** Any finite number below 0. */
const belowZero = fc.double({ max: -Number.MIN_VALUE, noNaN: true, noDefaultInfinity: true });

/** Any rate above 0, up to the limit. */
const positiveRate = upTo(MAX_RATE);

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
  it("decodes any number up to its currency's limit either way, stored or typed, as itself, and minus zero as 0", () => {
    fc.assert(
      fc.property(
        amountIn.chain(({ code, number }) =>
          written(number).map((text) => ({ code, number, text })),
        ),
        ({ code, number, text }) => {
          expect(Object.is(amountSchema(code).decode(text), number === 0 ? 0 : number)).toBe(true);
        },
      ),
    );
  });

  it('decodes what it encodes as the same amount', () => {
    fc.assert(
      fc.property(amountIn, ({ code, number }) => {
        const schema = amountSchema(code);
        const amount = schema.decode(number);
        expect(Object.is(schema.decode(schema.encode(amount)), amount)).toBe(true);
      }),
    );
  });

  it('refuses text or a number that holds no finite number', () => {
    fc.assert(
      fc.property(currency, notANumber, (code, value) => {
        expect(amountSchema(code).safeDecode(value).success).toBe(false);
      }),
    );
  });

  it("refuses a number past its currency's limit either way, stored or typed, naming the limit", () => {
    fc.assert(
      fc.property(
        pastLimitIn.chain(({ code, number }) => written(number).map((value) => ({ code, value }))),
        ({ code, value }) => {
          expect(
            amountSchema(code)
              .safeDecode(value)
              .error?.issues.map(({ message }) => message),
          ).toStrictEqual([amountPastLimit(code)]);
        },
      ),
    );
  });
});

describe('rateSchema', () => {
  it('decodes any number above 0 up to the limit, stored or typed, as itself', () => {
    fc.assert(
      fc.property(
        positiveRate.chain((number) => written(number).map((text) => ({ number, text }))),
        ({ number, text }) => {
          expect(rateSchema.decode(text)).toBe(number);
        },
      ),
    );
  });

  it('decodes what it encodes as the same rate', () => {
    fc.assert(
      fc.property(positiveRate, (number) => {
        const rate = rateSchema.decode(number);
        expect(rateSchema.decode(rateSchema.encode(rate))).toBe(rate);
      }),
    );
  });

  it('refuses 0, a number below it, and text that holds no number', () => {
    fc.assert(
      fc.property(fc.oneof(zero, belowZero).chain(written), notANumber, (notPositive, noNumber) => {
        expect(rateSchema.safeDecode(notPositive).success).toBe(false);
        expect(rateSchema.safeDecode(noNumber).success).toBe(false);
      }),
    );
  });

  it('refuses a number past the limit, stored or typed, naming the limit', () => {
    fc.assert(
      fc.property(past(MAX_RATE).chain(written), (value) => {
        expect(
          rateSchema.safeDecode(value).error?.issues.map(({ message }) => message),
        ).toStrictEqual([RATE_PAST_LIMIT]);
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
      fc.property(
        amountIn,
        fc.integer({ min: 0, max: 4 }),
        locale,
        ({ code, number }, digits, inLocale) => {
          const typed = amountFromField(fieldText(number, digits, inLocale), code);
          expect(typed).toStrictEqual({ kind: 'valid', value: amountSchema(code).decode(number) });
        },
      ),
    );
  });

  it('writes any rate so that a field reads it back as the same rate', () => {
    fc.assert(
      fc.property(positiveRate, locale, (rate, inLocale) => {
        const typed = rateFromField(fieldText(rate, 0, inLocale));
        expect(typed).toStrictEqual({ kind: 'valid', value: rateSchema.decode(rate) });
      }),
    );
  });

  it('writes any amount past the limit so that a field reads it as past the limit', () => {
    fc.assert(
      fc.property(
        pastLimitIn,
        fc.integer({ min: 0, max: 4 }),
        locale,
        ({ code, number }, digits, inLocale) => {
          const text = fieldText(number, digits, inLocale);
          expect(amountFromField(text, code)).toStrictEqual({
            kind: 'pastLimit',
            raw: text,
            limit: maxAmount(code),
          });
        },
      ),
    );
  });

  it('writes any rate past the limit so that a field reads it as past the limit', () => {
    fc.assert(
      fc.property(past(MAX_RATE), locale, (rate, inLocale) => {
        const text = fieldText(rate, 0, inLocale);
        expect(rateFromField(text)).toStrictEqual({
          kind: 'pastLimit',
          raw: text,
          limit: MAX_RATE,
        });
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
