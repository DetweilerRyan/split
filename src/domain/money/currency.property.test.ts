import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  currencyCodeSchema,
  isValidCurrency,
  localeCurrency,
  toMinor,
  fromMinor,
  formatMoney,
} from './currency';
import iso4217 from './iso4217.json' with { type: 'json' };

/** A string written in any mix of cases. */
function anyCase(text: string) {
  return fc
    .array(fc.boolean(), { minLength: text.length, maxLength: text.length })
    .map((upper) =>
      [...text].map((c, i) => (upper[i] === true ? c.toUpperCase() : c.toLowerCase())).join(''),
    );
}

/**
 * Currencies with 0, 2, 3 and 4 decimals, and the decimals ISO 4217 gives each, including those
 * whose decimals Intl gives otherwise on some runtime, such as RSD, HUF and IQD (#258).
 */
const currencyWithExponent = fc.constantFrom(
  { code: 'JPY', exponent: 0 },
  { code: 'KRW', exponent: 0 },
  { code: 'USD', exponent: 2 },
  { code: 'EUR', exponent: 2 },
  { code: 'GBP', exponent: 2 },
  { code: 'RSD', exponent: 2 },
  { code: 'HUF', exponent: 2 },
  { code: 'IDR', exponent: 2 },
  { code: 'KWD', exponent: 3 },
  { code: 'BHD', exponent: 3 },
  { code: 'TND', exponent: 3 },
  { code: 'IQD', exponent: 3 },
  { code: 'CLF', exponent: 4 },
);

const LETTERS = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];

/** Every three upper-case ASCII letters that are no ISO 4217 code, current or historic, such as `XYZ`. */
const UNKNOWN = LETTERS.flatMap((a) =>
  LETTERS.flatMap((b) => LETTERS.map((c) => a + b + c)),
).filter((code) => !iso4217.known.includes(code));

/** A current or historic ISO 4217 code, such as `EUR` or `DEM`, in any case, such as `eUr`. */
const knownCode = fc.constantFrom(...iso4217.known).chain(anyCase);

/** Three ASCII letters that are no ISO 4217 code, in any case: well formed, but unknown. */
const unknownCode = fc.constantFrom(...UNKNOWN).chain(anyCase);

/**
 * Every character outside ASCII whose upper case is ASCII letters, such as `ß` (`SS`), `ı` (`I`)
 * and `ﬃ` (`FFI`), found by scanning all of Unicode, with the letters each upper-cases to.
 */
const UPPER_TO_ASCII = Array.from({ length: 0x110000 - 0x80 }, (_, i) => i + 0x80)
  .filter((point) => point < 0xd800 || point > 0xdfff)
  .map((point) => String.fromCodePoint(point))
  .map((char) => ({ char, upper: char.toUpperCase() }))
  .filter(({ upper }) => /^[A-Z]+$/.test(upper));

/**
 * A known code with some of its letters written as a character that upper-cases to them, such as
 * `ıLS` for ILS, `ßP` for SSP or `ﬆN` for STN: text a check made after upper-casing alone would
 * take for the code.
 */
const lookAlike = fc.constantFrom(
  ...iso4217.known.flatMap((code) =>
    UPPER_TO_ASCII.filter(({ upper }) => code.includes(upper)).map(({ char, upper }) =>
      code.replace(upper, char),
    ),
  ),
);

/** Any three ASCII letters, in any case: the shape of an ISO 4217 code, known or not. */
const threeLetters = fc.oneof(knownCode, unknownCode);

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
  it('accepts a current or historic ISO 4217 code, in any case', () => {
    fc.assert(
      fc.property(knownCode, (code) => {
        expect(isValidCurrency(code)).toBe(true);
      }),
    );
  });

  it('refuses three letters that are no ISO 4217 code, in any case', () => {
    fc.assert(
      fc.property(unknownCode, (code) => {
        expect(isValidCurrency(code)).toBe(false);
      }),
    );
  });

  it('refuses a known code written with a character that only upper-cases to its letters', () => {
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
      fc.property(currencyWithExponent, minorAmount, ({ code, exponent }, minor) => {
        expect(toMinor(minor / 10 ** exponent, currencyCodeSchema.decode(code))).toBe(minor);
      }),
    );
  });

  it('gets back the minor amount it started from, whatever the currency', () => {
    fc.assert(
      fc.property(
        fc.oneof(
          knownCode,
          currencyWithExponent.chain(({ code }) => anyCase(code)),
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

describe('formatMoney', () => {
  it('shows an amount of whole minor units as exactly those digits, in any currency', () => {
    fc.assert(
      fc.property(
        fc.oneof(
          currencyWithExponent,
          fc.constantFrom(...Object.entries(iso4217.minorUnits)).map(([code, exponent]) => ({
            code,
            exponent,
          })),
        ),
        fc.integer({ min: 0, max: 1_000_000_000_000 }),
        ({ code, exponent }, minor) => {
          const formatted = formatMoney(
            minor / 10 ** exponent,
            currencyCodeSchema.decode(code),
            'en',
          );
          const decimals = /\.(\d+)/.exec(formatted)?.[1] ?? '';
          expect([formatted.replaceAll(/\D/g, ''), decimals.length]).toStrictEqual([
            String(minor).padStart(exponent + 1, '0'),
            exponent,
          ]);
        },
      ),
    );
  });

  it("formats an amount in any known currency, the runtime's or not, with its digits", () => {
    fc.assert(
      fc.property(knownCode, fc.integer({ min: 0, max: 999_999 }), (written, whole) => {
        const formatted = formatMoney(whole, currencyCodeSchema.decode(written), 'en');
        expect(formatted.replaceAll(/\D/g, '').startsWith(String(whole))).toBe(true);
      }),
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
  it('decodes a known code in any case as its upper case, and encodes that back', () => {
    fc.assert(
      fc.property(knownCode, (written) => {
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
          knownCode,
          currencyWithExponent.chain(({ code }) => anyCase(code)),
        ),
        (written) => {
          const code = currencyCodeSchema.decode(written);
          expect(currencyCodeSchema.decode(currencyCodeSchema.encode(code))).toBe(code);
        },
      ),
    );
  });

  it('refuses a well-formed code that is no ISO 4217 code, or a look-alike of one', () => {
    fc.assert(
      fc.property(fc.oneof(unknownCode, lookAlike), (written) => {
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
