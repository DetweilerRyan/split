import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  currencyCodeSchema,
  isValidCurrency,
  localeCurrency,
  normalizeCurrency,
  toMinor,
  fromMinor,
} from './currency';

/** A string written in any mix of cases. */
function anyCase(text: string) {
  return fc
    .array(fc.boolean(), { minLength: text.length, maxLength: text.length })
    .map((upper) =>
      [...text].map((c, i) => (upper[i] === true ? c.toUpperCase() : c.toLowerCase())).join(''),
    );
}

/** Currencies with 0, 2 and 3 decimals, and the decimals each has. */
const knownCurrency = fc.constantFrom(
  { code: 'JPY', exponent: 0 },
  { code: 'KRW', exponent: 0 },
  { code: 'USD', exponent: 2 },
  { code: 'EUR', exponent: 2 },
  { code: 'GBP', exponent: 2 },
  { code: 'KWD', exponent: 3 },
  { code: 'BHD', exponent: 3 },
  { code: 'TND', exponent: 3 },
);

/** Any three ASCII letters, in any case: the shape of an ISO 4217 code, known or not. */
const threeLetters = fc.string({
  unit: fc.constantFrom(...'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'),
  minLength: 3,
  maxLength: 3,
});

/** Values that only look like a code, or aren't one at all. */
const notACode = fc.oneof(
  fc.constantFrom(undefined, null, '', 'US', 'USDT', ' EUR', 'EUR ', 'E-R', '€€€', 'ÉUR', '123'),
  fc.string({ maxLength: 2 }),
  fc.string({ minLength: 4 }),
  threeLetters.map((code) => ` ${code}`),
  fc.integer(),
  fc.boolean(),
  fc.constant({ code: 'EUR' }),
);

const anyCurrency = fc.oneof(
  knownCurrency.chain(({ code }) => anyCase(code)),
  threeLetters,
  notACode,
);

const minorAmount = fc.integer({ min: -1_000_000_000_000, max: 1_000_000_000_000 });

describe('normalizeCurrency', () => {
  it('reads a three-letter code in any case as its upper case', () => {
    fc.assert(
      fc.property(threeLetters, (code) => {
        expect(isValidCurrency(code)).toBe(true);
        expect(normalizeCurrency(code)).toBe(code.toUpperCase());
      }),
    );
  });

  it('falls back to USD for anything that is not three letters', () => {
    fc.assert(
      fc.property(notACode, (value) => {
        expect(isValidCurrency(value)).toBe(false);
        expect(normalizeCurrency(value)).toBe('USD');
      }),
    );
  });

  it('gives a code that normalizes to itself', () => {
    fc.assert(
      fc.property(anyCurrency, (value) => {
        const code = normalizeCurrency(value);
        expect(normalizeCurrency(code)).toBe(code);
      }),
    );
  });
});

describe('minor units', () => {
  it("counts an amount in the currency's own minor units", () => {
    fc.assert(
      fc.property(knownCurrency, minorAmount, ({ code, exponent }, minor) => {
        expect(toMinor(minor / 10 ** exponent, currencyCodeSchema.decode(code))).toBe(minor);
      }),
    );
  });

  it('gets back the minor amount it started from, whatever the currency', () => {
    fc.assert(
      fc.property(
        fc.oneof(
          threeLetters,
          knownCurrency.chain(({ code }) => anyCase(code)),
        ),
        minorAmount,
        (written, minor) => {
          const code = currencyCodeSchema.decode(written);
          expect(toMinor(fromMinor(minor, code), code)).toBe(minor);
        },
      ),
    );
  });
});

/** Region subtags, and the currency each one's receipts are in. AQ, Antarctica, has none. */
const region = fc.constantFrom(
  { code: 'US', currency: 'USD' },
  { code: 'GB', currency: 'GBP' },
  { code: 'JP', currency: 'JPY' },
  { code: 'DE', currency: 'EUR' },
  { code: 'IE', currency: 'EUR' },
  { code: 'BR', currency: 'BRL' },
  { code: 'KW', currency: 'KWD' },
  { code: 'AQ', currency: 'USD' },
);

/** Language subtags, which a tag with a region doesn't take its currency from. */
const language = fc.constantFrom('en', 'fr', 'de', 'ja', 'pt', 'ar', 'zh-Hant');

describe('localeCurrency', () => {
  it("takes the currency from a tag's region, whatever its language and case", () => {
    fc.assert(
      fc.property(language, region, fc.boolean(), (lang, { code, currency }, upper) => {
        const tag = `${lang}-${code}`;
        expect(localeCurrency(upper ? tag.toUpperCase() : tag.toLowerCase())).toBe(currency);
      }),
    );
  });

  it('gives a valid currency for any string, a tag or not', () => {
    fc.assert(
      fc.property(fc.string(), (text) => {
        expect(isValidCurrency(localeCurrency(text))).toBe(true);
      }),
    );
  });
});

describe('currencyCodeSchema', () => {
  it('decodes a three-letter code in any case as its upper case, and encodes that back', () => {
    fc.assert(
      fc.property(threeLetters, (written) => {
        const code = currencyCodeSchema.decode(written);
        expect(code).toBe(written.toUpperCase());
        expect(currencyCodeSchema.encode(code)).toBe(written.toUpperCase());
      }),
    );
  });

  it('decodes what it encodes as the same code', () => {
    fc.assert(
      fc.property(
        fc.oneof(
          threeLetters,
          knownCurrency.chain(({ code }) => anyCase(code)),
        ),
        (written) => {
          const code = currencyCodeSchema.decode(written);
          expect(currencyCodeSchema.decode(currencyCodeSchema.encode(code))).toBe(code);
        },
      ),
    );
  });

  it('refuses anything that is not three letters', () => {
    fc.assert(
      fc.property(notACode, (value) => {
        expect(currencyCodeSchema.safeParse(value).success).toBe(false);
      }),
    );
  });
});
