import { describe, expect, it } from 'vitest';

import { parsedFieldGenericSchema } from '@/utils/schemas/parsedFieldGeneric';

import { rateDateSchema, rateDateText } from './rateDate';

describe('rateDateSchema', () => {
  it('decodes YYYY-MM-DD as that day', () => {
    expect(rateDateSchema.decode('2026-11-30').equals(Temporal.PlainDate.from('2026-11-30'))).toBe(
      true,
    );
  });

  it.each([' 2026-11-30', '2026-11-30\n', '\t 2026-11-30  '])(
    'decodes %j, trimming the white space around it',
    (written) => {
      expect(rateDateSchema.decode(written).toString()).toBe('2026-11-30');
    },
  );

  it.each([
    ['without dashes', '20261130'],
    ['with a time', '2026-11-30T23:30'],
    ['with a time and an offset', '2026-11-30T23:30+05:00'],
  ])('decodes other ISO 8601 forms as their date: %s', (_kind, written) => {
    expect(rateDateSchema.decode(written).toString()).toBe('2026-11-30');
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
    ['a date and time in UTC, which names an instant', '2026-11-30T23:30Z'],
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
    expect(parsedFieldGenericSchema(rateDateSchema).parse('2026-02-30')).toStrictEqual({
      kind: 'invalid',
      raw: '2026-02-30',
    });
  });
});

describe('rateDateText', () => {
  /** The rate date a room reads from `stored`, the text it stores. */
  function read(stored: unknown) {
    return parsedFieldGenericSchema(rateDateSchema).parse(stored);
  }

  it('gives a rate date as YYYY-MM-DD', () => {
    expect(rateDateText(read('2026-11-30'))).toBe('2026-11-30');
    expect(rateDateText(read(' 20261130 '))).toBe('2026-11-30');
  });

  it('gives a rate date that is not a date as written', () => {
    expect(rateDateText(read('2026-02-30'))).toBe('2026-02-30');
    expect(rateDateText(read('30th of November'))).toBe('30th of November');
  });

  it('gives nothing when there is no rate date', () => {
    expect(rateDateText(read(''))).toBeNull();
    expect(rateDateText(read(undefined))).toBeNull();
  });
});
