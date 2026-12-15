import { describe, expect, it } from 'vitest';

import { testLocale, testTimeZone } from '@/domain/locale/locale.testing';
import { parsedFieldGenericSchema } from '@/utils/schemas/parsedFieldGeneric';

import { formatPurchaseTime, purchaseDayText, purchaseTimeText } from './mealInfo';
import { purchasedAtSchema } from './purchasedAt';

describe('formatPurchaseTime', () => {
  it('gives the day and the time as the receipt shows them, when it shows a time', () => {
    // ICU writes the space before PM as a narrow no-break space in some versions.
    const { day, time } = formatPurchaseTime(
      purchasedAtSchema.decode('2026-11-24T19:45'),
      testLocale('en-US'),
    );
    expect(day).toBe('Tue, Nov 24, 2026');
    expect(time).toMatch(/^7:45\sPM$/);
  });

  it('gives a time just before midnight on the day the receipt shows', () => {
    // ICU writes the space before PM as a narrow no-break space in some versions.
    const { day, time } = formatPurchaseTime(
      purchasedAtSchema.decode('2026-11-24T23:59'),
      testLocale('en-US'),
    );
    expect(day).toBe('Tue, Nov 24, 2026');
    expect(time).toMatch(/^11:59\sPM$/);
  });

  it('gives no time when the receipt shows only a date', () => {
    expect(
      formatPurchaseTime(purchasedAtSchema.decode('2026-11-24'), testLocale('en-US')),
    ).toStrictEqual({
      day: 'Tue, Nov 24, 2026',
      time: '',
    });
  });

  it('writes the day and the time in the locale it is given', () => {
    expect(
      formatPurchaseTime(purchasedAtSchema.decode('2026-11-24T19:45'), testLocale('de-DE')),
    ).toStrictEqual({
      day: 'Di., 24. Nov. 2026',
      time: '19:45',
    });
  });
});

describe('purchaseTimeText', () => {
  /** The purchase time a room reads from `stored`, the text it stores. */
  function read(stored: unknown) {
    return parsedFieldGenericSchema(purchasedAtSchema).parse(stored);
  }

  it('gives the day and the time, with a dot between, when the receipt shows a time', () => {
    expect(purchaseTimeText(read('2026-11-24T19:45'), testLocale('en-US'))).toMatch(
      /^Tue, Nov 24, 2026 · 7:45\sPM$/,
    );
  });

  it('gives only the day when the receipt shows only a date', () => {
    expect(purchaseTimeText(read('2026-11-24'), testLocale('en-US'))).toBe('Tue, Nov 24, 2026');
  });

  it('writes the day and the time in the locale it is given', () => {
    expect(purchaseTimeText(read('2026-11-24T19:45'), testLocale('de-DE'))).toBe(
      'Di., 24. Nov. 2026 · 19:45',
    );
  });

  it('gives a purchase time that is not a date as written', () => {
    expect(purchaseTimeText(read('last Friday'), testLocale('en-US'))).toBe('last Friday');
    expect(purchaseTimeText(read('2026-13-45'), testLocale('en-US'))).toBe('2026-13-45');
  });

  it('gives nothing when there is no purchase time', () => {
    expect(purchaseTimeText(read(''), testLocale('en-US'))).toBeNull();
    expect(purchaseTimeText(read(undefined), testLocale('en-US'))).toBeNull();
  });
});

describe('purchaseDayText', () => {
  /** The purchase time a room reads from `stored`, the text it stores. */
  function read(stored: unknown) {
    return parsedFieldGenericSchema(purchasedAtSchema).parse(stored);
  }
  const utc = testTimeZone('UTC');

  it('spells out the weekday and month, with no year, then the time', () => {
    // ICU writes the space before PM as a narrow no-break space in some versions.
    expect(purchaseDayText(read('2026-03-06T21:45'), testLocale('en-US'), utc)).toMatch(
      /^Friday, March 6 · 9:45\sPM$/,
    );
  });

  it('gives only the day when the receipt shows only a date', () => {
    expect(purchaseDayText(read('2026-03-06'), testLocale('en-US'), utc)).toBe('Friday, March 6');
  });

  it('writes the day and time in the locale it is given', () => {
    expect(purchaseDayText(read('2026-03-06T21:45'), testLocale('de-DE'), utc)).toBe(
      'Freitag, 6. März · 21:45',
    );
  });

  it("gives the day the receipt shows in any of the viewer's time zones", () => {
    const zones = ['Pacific/Kiritimati', 'Pacific/Pago_Pago'].map(testTimeZone);
    for (const zone of zones) {
      expect(purchaseDayText(read('2026-03-06T23:59'), testLocale('en-US'), zone)).toMatch(
        /^Friday, March 6 · 11:59\sPM$/,
      );
    }
  });

  it('gives a purchase time that is not a date as written, and nothing when there is none', () => {
    expect(purchaseDayText(read('last Friday'), testLocale('en-US'), utc)).toBe('last Friday');
    expect(purchaseDayText(read(''), testLocale('en-US'), utc)).toBeNull();
  });
});
