import { describe, expect, it } from 'vitest';

import { testLocale } from '@/domain/locale/locale.testing';

import { currencyCodeSchema, currencyExponent, formatMoney, fromMinor, toMinor } from './currency';

// Chromium's Intl gives RSD 0 decimals where Node's gives 2 (#258), so these run in Chromium too,
// beside the unit tests in Node: every device must count a currency's decimals alike.
describe('minor units in Chromium', () => {
  const rsd = currencyCodeSchema.decode('RSD');

  it('gives RSD 2 decimals, as ISO 4217 does', () => {
    expect(currencyExponent(rsd)).toBe(2);
  });

  it('counts RSD in paras', () => {
    expect(toMinor(1234.5, rsd)).toBe(123_450);
    expect(fromMinor(123_450, rsd)).toBe(1234.5);
  });

  it.each([
    ['RSD', 'RSD 1,234.50'],
    ['HUF', 'HUF 1,234.50'],
    ['JPY', '¥1,235'],
    ['KWD', 'KWD 1,234.500'],
  ])("formats 1234.5 %s with exactly ISO 4217's decimals, as %j", (code, text) => {
    expect(formatMoney(1234.5, currencyCodeSchema.decode(code), testLocale('en'))).toBe(text);
  });
});
