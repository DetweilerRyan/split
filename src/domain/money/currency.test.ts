import { describe, expect, it } from 'vitest';
import {
  convertsTo,
  currencyCodeSchema,
  currencyExponent,
  formatMoney,
  fromMinor,
  isValidCurrency,
  listCurrencies,
  localeCurrency,
  toMinor,
} from './currency';
import iso4217 from './iso4217.json' with { type: 'json' };

describe('localeCurrency', () => {
  it('gives the currency of the region a language tag names', () => {
    expect(localeCurrency('en-GB')).toBe('GBP');
    expect(localeCurrency('de-AT')).toBe('EUR');
    expect(localeCurrency('es-MX')).toBe('MXN');
  });

  it('gives the currency of the region a language implies, when the tag names none', () => {
    expect(localeCurrency('fr')).toBe('EUR');
    expect(localeCurrency('ja')).toBe('JPY');
    expect(localeCurrency('en')).toBe('USD');
  });

  it('falls back to USD for a region it has no currency for', () => {
    expect(localeCurrency('en-AQ')).toBe('USD');
  });

  it('falls back to USD for a string that is not a language tag', () => {
    expect(localeCurrency('')).toBe('USD');
    expect(localeCurrency('not a tag')).toBe('USD');
  });
});

describe('isValidCurrency', () => {
  it.each([['EUR'], ['eur'], { code: 'EUR' }, 978, null, undefined])(
    'refuses %j, which is no string, without throwing',
    (value) => {
      expect(isValidCurrency(value)).toBe(false);
    },
  );
});

describe('currencyCodeSchema', () => {
  it.each([
    ['EUR', 'EUR'],
    ['eur', 'EUR'],
    ['Jpy', 'JPY'],
    ['dem', 'DEM'],
    ['BGN', 'BGN'],
    ['XAU', 'XAU'],
    ['CLF', 'CLF'],
  ])('decodes %j as the upper-case code %j', (written, code) => {
    expect(currencyCodeSchema.decode(written)).toBe(code);
  });

  // CNH, offshore yuan, is in ICU's list, which Safari and Firefox offer, but isn't ISO 4217.
  it.each([
    '',
    'EU',
    'EURO',
    ' EUR',
    'EUR ',
    'E1R',
    '€€€',
    'ÉUR',
    'XYZ',
    'abc',
    'ıLS',
    'ßP',
    'CNH',
  ])('refuses %j, which is not an ISO 4217 code', (written) => {
    expect(currencyCodeSchema.safeDecode(written).error?.issues[0]?.message).toBe(
      'must be an ISO 4217 currency code',
    );
  });

  it('encodes a code as its upper-case text', () => {
    expect(currencyCodeSchema.encode(currencyCodeSchema.decode('kwd'))).toBe('KWD');
  });

  it('refuses a bad stored code as a zod issue, so .catch on the codec can fall back', () => {
    const stored = currencyCodeSchema.catch(currencyCodeSchema.decode('USD'));
    expect(stored.parse('not a code')).toBe('USD');
    expect(stored.parse(42)).toBe('USD');
  });

  it('decodes every current and historic ISO 4217 code, upper-case or lower-case', () => {
    const refused = iso4217.known
      .flatMap((code) => [code, code.toLowerCase()])
      .filter((written) => !currencyCodeSchema.safeDecode(written).success);
    expect(refused).toStrictEqual([]);
  });

  it("decodes every code Node's Intl lists, so a Node upgrade flags a code SIX added", () => {
    const refused = Intl.supportedValuesOf('currency').filter(
      (code) => !currencyCodeSchema.safeDecode(code).success,
    );
    expect(refused).toStrictEqual([]);
  });
});

describe('convertsTo', () => {
  const eur = currencyCodeSchema.decode('EUR');
  const usd = currencyCodeSchema.decode('USD');

  it('converts to another currency', () => {
    expect(convertsTo(eur, usd)).toBe(true);
  });

  it('converts to no currency when there is none', () => {
    expect(convertsTo(eur, null)).toBe(false);
  });

  it('needs no conversion to the receipt currency itself', () => {
    expect(convertsTo(eur, eur)).toBe(false);
  });
});

describe('listCurrencies', () => {
  it('offers current currencies, but not withdrawn ones, funds, metals or the testing code', () => {
    const offered: readonly string[] = listCurrencies();
    expect(
      ['EUR', 'JPY', 'KWD', 'SLE', 'XCG', 'XOF'].filter((code) => !offered.includes(code)),
    ).toStrictEqual([]);
    expect(
      ['DEM', 'BGN', 'HRK', 'CLF', 'USN', 'XAU', 'XDR', 'XTS', 'XXX'].filter((code) =>
        offered.includes(code),
      ),
    ).toStrictEqual([]);
  });

  it('offers only codes that decode, in alphabetical order', () => {
    const offered: readonly string[] = listCurrencies();
    expect(offered.filter((code) => !currencyCodeSchema.safeDecode(code).success)).toStrictEqual(
      [],
    );
    expect(offered).toStrictEqual([...offered].sort());
  });

  it('offers every code the generated list offers, decoded', () => {
    expect(listCurrencies()).toStrictEqual(iso4217.offered);
  });
});

describe('minor units', () => {
  it.each([
    ['JPY', 0],
    ['USD', 2],
    ['KWD', 3],
    ['CLF', 4],
  ])('gives %s %i decimals', (code, decimals) => {
    expect(currencyExponent(currencyCodeSchema.decode(code))).toBe(decimals);
  });

  it("converts an amount to and from the currency's minor units", () => {
    const kwd = currencyCodeSchema.decode('KWD');
    expect(toMinor(12.345, kwd)).toBe(12_345);
    expect(fromMinor(12_345, kwd)).toBe(12.345);
  });
});

describe('formatMoney', () => {
  it('formats a code with no symbol as the code itself, with two decimals', () => {
    expect(formatMoney(1234.5, currencyCodeSchema.decode('DEM'), 'en')).toBe('DEM\u00a01,234.50');
  });
});
