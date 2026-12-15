import { describe, expect, it } from 'vitest';

import { parsedFieldGenericSchema } from '@/utils/schemas/parsedFieldGeneric';

import { type PurchasedAt, purchasedAtSchema } from './purchasedAt';

/** Whether this `Temporal` has the calendar `id`. */
function knowsCalendar(id: string) {
  try {
    Temporal.PlainDate.from('2026-01-01').withCalendar(id);
    return true;
  } catch {
    return false;
  }
}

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
    ['a time with one digit of minutes', '2026-11-24T19:5', '2026-11-24'],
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
    ['a day with a digit after it', '2026-11-245'],
    ['a day run into its time', '2026-11-2419:45'],
    ['minutes with a digit after them', '2026-11-24T19:455'],
    ['minutes with a digit after them, after a space', '2026-11-24 19:450'],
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

  // Found by an independent review of #183's first pull request: these encoded with a calendar
  // annotation or a six-digit year, which decode refused or read as another day. The polyfill
  // iPhones load has only the ISO and Gregorian calendars, so it runs only the Gregorian row.
  it.each(
    [
      ['in the Gregorian calendar', '2026-11-24', 'gregory'],
      ['in the Hebrew calendar', '2026-11-24', 'hebrew'],
      ['in the ROC calendar', '2026-11-24', 'roc'],
      ['in the Buddhist calendar', '2026-11-24', 'buddhist'],
      ['in ISO year 0, in the Buddhist calendar', '0000-06-01', 'buddhist'],
      ['in ISO year 10500, in the ROC calendar', '+010500-06-01', 'roc'],
    ].filter(([, , calendar]) => knowsCalendar(calendar ?? '')),
  )('refuses to encode a date %s, which it could not decode again', (_kind, iso, calendar) => {
    const date = Temporal.PlainDate.from(iso).withCalendar(calendar);
    expect(purchasedAtSchema.safeEncode({ kind: 'date', date }).success).toBe(false);
    const dateTime = date.toPlainDateTime({ hour: 19, minute: 45 });
    expect(purchasedAtSchema.safeEncode({ kind: 'dateTime', dateTime }).success).toBe(false);
  });

  it('says which rule a value it refuses to encode breaks', () => {
    function messages(value: Parameters<typeof purchasedAtSchema.safeEncode>[0]) {
      return purchasedAtSchema.safeEncode(value).error?.issues.map(({ message }) => message);
    }
    const offTheMinute = Temporal.PlainDateTime.from('2026-11-24T19:45:30');
    expect(messages({ kind: 'dateTime', dateTime: offTheMinute })).toStrictEqual([
      'must be on a whole minute',
    ]);
    const pastYear9999 = Temporal.PlainDate.from('+010000-01-01');
    expect(messages({ kind: 'date', date: pastYear9999 })).toStrictEqual([
      'must be an ISO date in a year from 0001 to 9999',
    ]);
  });

  it('keeps a purchase time that does not decode as it was written', () => {
    expect(parsedFieldGenericSchema(purchasedAtSchema).parse('24/11/2026')).toStrictEqual({
      kind: 'invalid',
      raw: '24/11/2026',
    });
  });
});
