import { describe, expect, it } from 'vitest';

import { writesAsIsoDate } from './isoDate';

describe('writesAsIsoDate', () => {
  it.each(['0001-01-01', '2026-11-30', '9999-12-31'])(
    'accepts %s, in the ISO calendar and a four-digit year',
    (iso) => {
      expect(writesAsIsoDate(Temporal.PlainDate.from(iso))).toBe(true);
      expect(writesAsIsoDate(Temporal.PlainDateTime.from(`${iso}T19:45`))).toBe(true);
    },
  );

  it.each(['0000-12-31', '+010000-01-01', '-000001-01-01'])(
    'refuses %s, outside the years YYYY holds',
    (iso) => {
      expect(writesAsIsoDate(Temporal.PlainDate.from(iso))).toBe(false);
    },
  );

  it('refuses a date in another calendar, even in a year from 1 to 9999', () => {
    expect(writesAsIsoDate(Temporal.PlainDate.from('2026-11-30').withCalendar('gregory'))).toBe(
      false,
    );
  });
});
