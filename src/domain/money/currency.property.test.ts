import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  currencyCodeSchema,
  isValidCurrency,
  localeCurrency,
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

/** The codes this runtime lists, read from `Intl` itself rather than through the module. */
const LISTED = new Set(Intl.supportedValuesOf('currency'));

const LETTERS = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];

/** Every three upper-case ASCII letters this runtime doesn't list, such as `XYZ`. */
const UNLISTED = LETTERS.flatMap((a) =>
  LETTERS.flatMap((b) => LETTERS.map((c) => a + b + c)),
).filter((code) => !LISTED.has(code));

/** A code this runtime lists, in any case, such as `eUr`. */
const listedCode = fc.constantFrom(...LISTED).chain(anyCase);

/** Three ASCII letters this runtime doesn't list, in any case: well formed, but unknown. */
const unlistedCode = fc.constantFrom(...UNLISTED).chain(anyCase);

/** Characters outside ASCII that upper-case to ASCII letters: dotless i, long s and ligatures. */
const UPPER_TO_ASCII = [
  ['I', 'ı'],
  ['S', 'ſ'],
  ['FF', 'ﬀ'],
  ['FI', 'ﬁ'],
  ['FL', 'ﬂ'],
  ['ST', 'ﬆ'],
] as const;

/**
 * A listed code with letters written as a character that upper-cases to them, such as `ıLS` for
 * ILS or `ﬆN` for STN: text a check made after upper-casing alone would take for the code.
 */
const lookAlike = fc.constantFrom(
  ...[...LISTED].flatMap((code) =>
    UPPER_TO_ASCII.filter(([ascii]) => code.includes(ascii)).map(([ascii, other]) =>
      code.replace(ascii, other),
    ),
  ),
);

/** Any three ASCII letters, in any case: the shape of an ISO 4217 code, listed or not. */
const threeLetters = fc.oneof(listedCode, unlistedCode);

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

const minorAmount = fc.integer({ min: -1_000_000_000_000, max: 1_000_000_000_000 });

describe('isValidCurrency', () => {
  it('accepts a code the runtime lists, in any case', () => {
    fc.assert(
      fc.property(listedCode, (code) => {
        expect(isValidCurrency(code)).toBe(true);
      }),
    );
  });

  it('refuses three letters the runtime does not list, in any case', () => {
    fc.assert(
      fc.property(unlistedCode, (code) => {
        expect(isValidCurrency(code)).toBe(false);
      }),
    );
  });

  it('refuses a listed code written with a character that only upper-cases to its letters', () => {
    fc.assert(
      fc.property(lookAlike, (code) => {
        expect(isValidCurrency(code)).toBe(false);
      }),
    );
  });

  it('refuses anything that is not three letters', () => {
    fc.assert(
      fc.property(notACode, (value) => {
        expect(isValidCurrency(value)).toBe(false);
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
          listedCode,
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
  it('decodes a listed code in any case as its upper case, and encodes that back', () => {
    fc.assert(
      fc.property(listedCode, (written) => {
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
          listedCode,
          knownCurrency.chain(({ code }) => anyCase(code)),
        ),
        (written) => {
          const code = currencyCodeSchema.decode(written);
          expect(currencyCodeSchema.decode(currencyCodeSchema.encode(code))).toBe(code);
        },
      ),
    );
  });

  it('refuses a well-formed code the runtime does not list, or a look-alike of one it does', () => {
    fc.assert(
      fc.property(fc.oneof(unlistedCode, lookAlike), (written) => {
        expect(currencyCodeSchema.safeDecode(written).error?.issues[0]?.message).toBe(
          'must be an ISO 4217 currency code',
        );
      }),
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
