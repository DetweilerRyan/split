import { describe, expect, it } from 'vitest';
import { parsedFieldSchema } from '@/utils/schemas/parsedField';
import { type PurchasedAt, purchasedAtSchema } from './purchasedAt';

/** The purchase time as the text it encodes to, so a test can compare it whole. */
function written(value: PurchasedAt) {
  return { kind: value.kind, text: purchasedAtSchema.encode(value) };
}

describe('purchasedAtSchema', () => {
  it('decodes a date with no time as a plain date', () => {
    const value = purchasedAtSchema.decode('2026-11-24');
    expect(value.kind).toBe('date');
    expect(value.kind === 'date' && value.date.equals(Temporal.PlainDate.from('2026-11-24'))).toBe(
      true,
    );
  });

  it('decodes a date and time as a plain date and time, to the minute', () => {
    const value = purchasedAtSchema.decode('2026-11-24T19:45');
    expect(value.kind).toBe('dateTime');
    expect(
      value.kind === 'dateTime' &&
        value.dateTime.equals(Temporal.PlainDateTime.from('2026-11-24T19:45')),
    ).toBe(true);
  });

  it.each([
    ['a space for the T', '2026-11-24 19:45', '2026-11-24T19:45'],
    ['white space around it', '  2026-11-24T19:45\n', '2026-11-24T19:45'],
    ['seconds', '2026-11-24T19:45:30', '2026-11-24T19:45'],
    ['an offset', '2026-11-24T19:45+01:00', '2026-11-24T19:45'],
    ['a time of day after the minutes', '2026-11-24 07:45 PM', '2026-11-24T07:45'],
    ['a time with no minutes', '2026-11-24T19', '2026-11-24'],
  ])('ignores %s', (_kind, text, canonical) => {
    expect(purchasedAtSchema.encode(purchasedAtSchema.decode(text))).toBe(canonical);
  });

  it.each([
    ['a month the year does not have', '2026-13-01'],
    ['a day the month does not have', '2026-11-31'],
    ['a leap day in a common year', '2026-02-29T12:00'],
    ['year 0', '0000-06-01'],
    ['an hour the day does not have', '2026-11-24T24:00'],
    ['a minute the hour does not have', '2026-11-24T19:60'],
    ['a date written day first', '24.11.2026'],
    ['a date with a two-digit year', '26-11-24'],
    ['text before the date', 'on 2026-11-24'],
    ['a time with no date', '19:45'],
  ])('refuses %s', (_kind, text) => {
    expect(purchasedAtSchema.safeDecode(text).error?.issues[0]?.message).toBe(
      'must be a date written YYYY-MM-DD, or a date and time written YYYY-MM-DDTHH:MM',
    );
  });

  it('encodes a date as YYYY-MM-DD, and a date and time as YYYY-MM-DDTHH:MM', () => {
    expect(written(purchasedAtSchema.decode('0099-01-02'))).toStrictEqual({
      kind: 'date',
      text: '0099-01-02',
    });
    expect(written(purchasedAtSchema.decode('2026-11-24T00:00'))).toStrictEqual({
      kind: 'dateTime',
      text: '2026-11-24T00:00',
    });
  });

  it('refuses to encode a time with seconds, which it could not decode again', () => {
    const dateTime = Temporal.PlainDateTime.from('2026-11-24T19:45:30');
    expect(() => purchasedAtSchema.encode({ kind: 'dateTime', dateTime })).toThrow();
  });

  it('keeps a purchase time that does not decode as it was written', () => {
    expect(parsedFieldSchema(purchasedAtSchema).parse('24/11/2026')).toStrictEqual({
      kind: 'invalid',
      raw: '24/11/2026',
    });
  });
});
