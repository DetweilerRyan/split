import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatPurchaseTime, purchaseTimeText } from './mealInfo';
import { purchasedAtSchema } from './purchasedAt';
import { parsedFieldGenericSchema } from '@/utils/schemas/parsedFieldGeneric';

describe('formatPurchaseTime', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  const purchase = purchasedAtSchema.decode('2026-11-24T19:45');

  it.each([
    ['a zone Temporal does not recognise', 'EST5'],
    ['no zone', ''],
    ['a path to the zone file', ':/etc/localtime'],
    ['a zone fourteen hours ahead of UTC', 'Pacific/Kiritimati'],
  ])('formats the time as written when the default time zone is %s', (_zone, zone) => {
    vi.stubEnv('TZ', 'UTC');
    const inUtc = formatPurchaseTime(purchase);
    vi.stubEnv('TZ', zone);
    expect(formatPurchaseTime(purchase)).toStrictEqual(inUtc);
  });
});

describe('formatPurchaseTime, by what the receipt shows', () => {
  it('gives the day and the time when the receipt shows a time', () => {
    const { day, time } = formatPurchaseTime(purchasedAtSchema.decode('2026-11-24T19:45'));

    expect(day).toBe(
      Temporal.PlainDate.from('2026-11-24').toLocaleString(undefined, {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        timeZone: 'UTC',
      }),
    );
    expect(time).not.toBe('');
  });

  it('gives no time when the receipt shows only a date', () => {
    expect(formatPurchaseTime(purchasedAtSchema.decode('2026-11-24')).time).toBe('');
  });
});

describe('purchaseTimeText', () => {
  /** The purchase time a room reads from `stored`, the text it stores. */
  function read(stored: unknown) {
    return parsedFieldGenericSchema(purchasedAtSchema).parse(stored);
  }

  it('gives the day and the time, with a dot between, when the receipt shows a time', () => {
    const { day, time } = formatPurchaseTime(purchasedAtSchema.decode('2026-11-24T19:45'));
    expect(purchaseTimeText(read('2026-11-24T19:45'))).toBe(`${day} · ${time}`);
  });

  it('gives only the day when the receipt shows only a date', () => {
    const { day } = formatPurchaseTime(purchasedAtSchema.decode('2026-11-24'));
    expect(purchaseTimeText(read('2026-11-24'))).toBe(day);
  });

  it('gives a purchase time that is not a date as written', () => {
    expect(purchaseTimeText(read('last Friday'))).toBe('last Friday');
    expect(purchaseTimeText(read('2026-13-45'))).toBe('2026-13-45');
  });

  it('gives nothing when there is no purchase time', () => {
    expect(purchaseTimeText(read(''))).toBeNull();
    expect(purchaseTimeText(read(undefined))).toBeNull();
  });
});
