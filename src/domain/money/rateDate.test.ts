import { describe, expect, it } from 'vitest';
import { parsedFieldSchema } from '@/utils/schemas/parsedField';
import { rateDateSchema } from './rateDate';

describe('rateDateSchema', () => {
  it('decodes YYYY-MM-DD as that day', () => {
    expect(rateDateSchema.decode('2026-11-30').equals(Temporal.PlainDate.from('2026-11-30'))).toBe(
      true,
    );
  });

  it('decodes a leap day in a leap year', () => {
    expect(rateDateSchema.decode('2028-02-29').toString()).toBe('2028-02-29');
  });

  it.each([
    ['a day the month does not have', '2026-02-30'],
    ['a month the year does not have', '2026-13-01'],
    ['a leap day in a common year', '2026-02-29'],
    ['year 0', '0000-01-01'],
    ['a year past 9999', '+010000-01-01'],
    ['another calendar', '2026-11-30[u-ca=hebrew]'],
    ['a date written day first', '30.11.2026'],
    ['no date', 'today'],
  ])('refuses %s', (_kind, written) => {
    expect(rateDateSchema.safeDecode(written).success).toBe(false);
  });

  it('encodes a day as YYYY-MM-DD', () => {
    expect(rateDateSchema.encode(Temporal.PlainDate.from({ year: 987, month: 6, day: 5 }))).toBe(
      '0987-06-05',
    );
  });

  it('refuses to encode a day it could not decode again', () => {
    expect(() => rateDateSchema.encode(Temporal.PlainDate.from('0000-01-01'))).toThrow(
      'must be an ISO date in a year from 0001 to 9999',
    );
  });

  it('keeps a rate date that does not decode as it was written', () => {
    expect(parsedFieldSchema(rateDateSchema).parse('2026-02-30')).toStrictEqual({
      kind: 'invalid',
      raw: '2026-02-30',
    });
  });
});
