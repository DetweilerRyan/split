import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { testLocale } from '@/domain/locale/locale.testing';

import {
  MAX_RATE,
  RATE_PAST_LIMIT,
  TIP_NEGATIVE,
  amountFromField,
  amountPastLimit,
  amountSchema,
  fieldText,
  maxAmount,
  rateFromField,
  rateSchema,
  tipFromField,
  tipPastLimit,
  tipSchema,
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
const locale = fc
  .constantFrom(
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
  )
  .map(testLocale);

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

/** Any tip in `code`, from 0 to its limit, and minus zero. */
function tipWithinLimit(code: CurrencyCode) {
  return fc.oneof(positive(code), zero);
}

/** Any currency, with any tip in it from 0 to its limit. */
const tipIn = currency.chain((code) => tipWithinLimit(code).map((number) => ({ code, number })));

/** Any currency, with any finite number below 0, past its limit often. */
const negativeIn = currency.chain((code) =>
  fc
    .oneof(
      belowZero,
      past(maxAmount(code)).map((amount) => -amount),
    )
    .map((number) => ({ code, number })),
);

/** Any currency, with any tip past its limit. */
const pastTipLimitIn = currency.chain((code) =>
  past(maxAmount(code)).map((number) => ({ code, number })),
);

/** Any currency, with any finite number: a tip, a negative one, one past the limit, or any. */
const anyTipIn = fc.oneof(
  tipIn,
  negativeIn,
  pastTipLimitIn,
  currency.chain((code) => finite.map((number) => ({ code, number }))),
);

describe('tipSchema', () => {
  it("decodes any tip from 0 to its currency's limit, stored or typed, as itself, and minus zero as 0", () => {
    fc.assert(
      fc.property(
        tipIn.chain(({ code, number }) => written(number).map((text) => ({ code, number, text }))),
        ({ code, number, text }) => {
          expect(Object.is(tipSchema(code).decode(text), number === 0 ? 0 : number)).toBe(true);
        },
      ),
    );
  });

  it('decodes only tips of 0 or more, never minus zero, from any number stored or typed', () => {
    fc.assert(
      fc.property(
        anyTipIn.chain(({ code, number }) => written(number).map((value) => ({ code, value }))),
        ({ code, value }) => {
          const decoded = tipSchema(code).safeDecode(value);
          if (decoded.success) {
            expect(decoded.data).toBeGreaterThanOrEqual(0);
            expect(Object.is(decoded.data, -0)).toBe(false);
          }
        },
      ),
    );
  });

  it('refuses any number below 0, stored or typed, past the limit too, saying a tip cannot be negative', () => {
    fc.assert(
      fc.property(
        negativeIn.chain(({ code, number }) => written(number).map((value) => ({ code, value }))),
        ({ code, value }) => {
          expect(
            tipSchema(code)
              .safeDecode(value)
              .error?.issues.map(({ message }) => message),
          ).toStrictEqual([TIP_NEGATIVE]);
        },
      ),
    );
  });

  it("refuses a tip past its currency's limit, stored or typed, naming the limit from 0", () => {
    fc.assert(
      fc.property(
        pastTipLimitIn.chain(({ code, number }) =>
          written(number).map((value) => ({ code, value })),
        ),
        ({ code, value }) => {
          expect(
            tipSchema(code)
              .safeDecode(value)
              .error?.issues.map(({ message }) => message),
          ).toStrictEqual([tipPastLimit(code)]);
        },
      ),
    );
  });
});

describe('tipFromField', () => {
  it('reads any tip from 0 to its limit, as a field writes it, as the same tip', () => {
    fc.assert(
      fc.property(
        tipIn,
        fc.integer({ min: 0, max: 4 }),
        locale,
        ({ code, number }, digits, inLocale) => {
          const typed = tipFromField(fieldText(number, digits, inLocale), code);
          expect(typed).toStrictEqual({ kind: 'valid', value: tipSchema(code).decode(number) });
        },
      ),
    );
  });

  it('reads any number below 0, as a field writes it, as negative, past the limit too', () => {
    fc.assert(
      fc.property(
        negativeIn,
        fc.integer({ min: 0, max: 4 }),
        locale,
        ({ code, number }, digits, inLocale) => {
          const text = fieldText(number, digits, inLocale);
          expect(tipFromField(text, code)).toStrictEqual({ kind: 'negative', raw: text });
        },
      ),
    );
  });

  it('reads any tip past the limit, as a field writes it, as past the limit', () => {
    fc.assert(
      fc.property(
        pastTipLimitIn,
        fc.integer({ min: 0, max: 4 }),
        locale,
        ({ code, number }, digits, inLocale) => {
          const text = fieldText(number, digits, inLocale);
          expect(tipFromField(text, code)).toStrictEqual({
            kind: 'pastLimit',
            raw: text,
            limit: maxAmount(code),
          });
        },
      ),
    );
  });

  it('reads only tips of 0 or more as tips, never minus zero, from any number a field writes', () => {
    fc.assert(
      fc.property(
        anyTipIn,
        fc.integer({ min: 0, max: 4 }),
        locale,
        ({ code, number }, digits, inLocale) => {
          const typed = tipFromField(fieldText(number, digits, inLocale), code);
          if (typed.kind === 'valid') {
            expect(typed.value).toBeGreaterThanOrEqual(0);
            expect(Object.is(typed.value, -0)).toBe(false);
          }
        },
      ),
    );
  });
});

describe("fieldText's decimal separator", () => {
  it("is the locale's, a comma or a point, wherever it writes decimals", () => {
    fc.assert(
      fc.property(
        finite,
        fc.integer({ min: 1, max: 4 }),
        localeSeparator,
        (value, digits, [inLocale, separator]) => {
          expect(
            fieldText(value, digits, testLocale(inLocale))
              .replace(/^-?\d+/, '')
              .at(0),
          ).toBe(separator);
        },
      ),
    );
  });
});
