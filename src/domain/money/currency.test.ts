import { describe, expect, it } from 'vitest';
import { currencyCodeSchema, localeCurrency } from './currency';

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

describe('currencyCodeSchema', () => {
  it.each([
    ['EUR', 'EUR'],
    ['eur', 'EUR'],
    ['Jpy', 'JPY'],
  ])('decodes %j as the upper-case code %j', (written, code) => {
    expect(currencyCodeSchema.decode(written)).toBe(code);
  });

  it.each(['', 'EU', 'EURO', ' EUR', 'EUR ', 'E1R', '€€€', 'ÉUR', 'XYZ', 'abc', 'ıLS'])(
    'refuses %j, which is not an ISO 4217 code the app lists',
    (written) => {
      expect(currencyCodeSchema.safeDecode(written).error?.issues[0]?.message).toBe(
        'must be an ISO 4217 currency code',
      );
    },
  );

  it('encodes a code as its upper-case text', () => {
    expect(currencyCodeSchema.encode(currencyCodeSchema.decode('kwd'))).toBe('KWD');
  });

  it('refuses a bad stored code as a zod issue, so .catch on the codec can fall back', () => {
    const stored = currencyCodeSchema.catch(currencyCodeSchema.decode('USD'));
    expect(stored.parse('not a code')).toBe('USD');
    expect(stored.parse(42)).toBe('USD');
  });
});
