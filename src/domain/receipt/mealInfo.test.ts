import { describe, expect, it } from 'vitest';
import { formatPurchaseTime, purchaseTimeText } from './mealInfo';
import { purchasedAtSchema } from './purchasedAt';
import { parsedFieldGenericSchema } from '@/utils/schemas/parsedFieldGeneric';

describe('formatPurchaseTime', () => {
  it('gives the day and the time as the receipt shows them, when it shows a time', () => {
    // ICU writes the space before PM as a narrow no-break space in some versions.
    const { day, time } = formatPurchaseTime(purchasedAtSchema.decode('2026-11-24T19:45'), 'en-US');
    expect(day).toBe('Tue, Nov 24, 2026');
    expect(time).toMatch(/^7:45\sPM$/);
  });

  it('gives a time just before midnight on the day the receipt shows', () => {
    // ICU writes the space before PM as a narrow no-break space in some versions.
    const { day, time } = formatPurchaseTime(purchasedAtSchema.decode('2026-11-24T23:59'), 'en-US');
    expect(day).toBe('Tue, Nov 24, 2026');
    expect(time).toMatch(/^11:59\sPM$/);
  });

  it('gives no time when the receipt shows only a date', () => {
    expect(formatPurchaseTime(purchasedAtSchema.decode('2026-11-24'), 'en-US')).toStrictEqual({
      day: 'Tue, Nov 24, 2026',
      time: '',
    });
  });

  it('writes the day and the time in the locale it is given', () => {
    expect(formatPurchaseTime(purchasedAtSchema.decode('2026-11-24T19:45'), 'de-DE')).toStrictEqual(
      {
        day: 'Di., 24. Nov. 2026',
        time: '19:45',
      },
    );
  });
});

describe('purchaseTimeText', () => {
  /** The purchase time a room reads from `stored`, the text it stores. */
  function read(stored: unknown) {
    return parsedFieldGenericSchema(purchasedAtSchema).parse(stored);
  }

  it('gives the day and the time, with a dot between, when the receipt shows a time', () => {
    expect(purchaseTimeText(read('2026-11-24T19:45'), 'en-US')).toMatch(
      /^Tue, Nov 24, 2026 · 7:45\sPM$/,
    );
  });

  it('gives only the day when the receipt shows only a date', () => {
    expect(purchaseTimeText(read('2026-11-24'), 'en-US')).toBe('Tue, Nov 24, 2026');
  });

  it('writes the day and the time in the locale it is given', () => {
    expect(purchaseTimeText(read('2026-11-24T19:45'), 'de-DE')).toBe('Di., 24. Nov. 2026 · 19:45');
  });

  it('gives a purchase time that is not a date as written', () => {
    expect(purchaseTimeText(read('last Friday'), 'en-US')).toBe('last Friday');
    expect(purchaseTimeText(read('2026-13-45'), 'en-US')).toBe('2026-13-45');
  });

  it('gives nothing when there is no purchase time', () => {
    expect(purchaseTimeText(read(''), 'en-US')).toBeNull();
    expect(purchaseTimeText(read(undefined), 'en-US')).toBeNull();
  });
});
