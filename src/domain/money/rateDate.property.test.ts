import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { rateDateSchema } from './rateDate';

const FIRST_DAY = Temporal.PlainDate.from('0001-01-01');
const DAYS_TO_LAST = FIRST_DAY.until(Temporal.PlainDate.from('9999-12-31')).days;

/** Any day from 0001-01-01 to 9999-12-31, the days `YYYY-MM-DD` can write. */
const day = fc.integer({ min: 0, max: DAYS_TO_LAST }).map((days) => FIRST_DAY.add({ days }));

function pad(value: number, width = 2) {
  return String(value).padStart(width, '0');
}

/** How many days a month has, worked out from the calendar rather than from Temporal. */
function daysIn(year: number, month: number) {
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  if (month === 2) return leap ? 29 : 28;
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

describe('rateDateSchema', () => {
  it('encodes any day as its year, month and day written YYYY-MM-DD', () => {
    fc.assert(
      fc.property(day, (date) => {
        expect(rateDateSchema.encode(date)).toBe(
          `${pad(date.year, 4)}-${pad(date.month)}-${pad(date.day)}`,
        );
      }),
    );
  });

  it('decodes what it encodes as the same day', () => {
    fc.assert(
      fc.property(day, (date) => {
        expect(rateDateSchema.decode(rateDateSchema.encode(date)).equals(date)).toBe(true);
      }),
    );
  });

  it('decodes a day written YYYY-MM-DD as that day, whatever white space is around it', () => {
    const space = fc.string({ unit: fc.constantFrom(' ', '\t', '\n', '\r', '\u00a0') });
    fc.assert(
      fc.property(day, space, space, (date, before, after) => {
        const written = `${before}${pad(date.year, 4)}-${pad(date.month)}-${pad(date.day)}${after}`;
        expect(rateDateSchema.decode(written).equals(date)).toBe(true);
      }),
    );
  });

  it('refuses a day the month does not have, and year 0', () => {
    const impossible = fc.oneof(
      fc
        .record({ year: fc.integer({ min: 1, max: 9999 }), month: fc.integer({ min: 1, max: 12 }) })
        .chain(({ year, month }) =>
          fc
            .integer({ min: daysIn(year, month) + 1, max: 99 })
            .map((d) => `${pad(year, 4)}-${pad(month)}-${pad(d)}`),
        ),
      day.map((date) => `0000-${pad(date.month)}-${pad(Math.min(date.day, 28))}`),
    );
    fc.assert(
      fc.property(impossible, (text) => {
        expect(rateDateSchema.safeDecode(text).success).toBe(false);
      }),
    );
  });
});
