import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import type { DeepReadonly } from '@/utils/types/deepReadonly';

import { type PurchasedAt, purchasedAtSchema } from './purchasedAt';

const FIRST_DAY = Temporal.PlainDate.from('0001-01-01');
const DAYS_TO_LAST = FIRST_DAY.until(Temporal.PlainDate.from('9999-12-31')).days;

/**
 * A moment on a receipt, as the date and time a person would read off it, from 0001-01-01 to
 * 9999-12-31. Years below 100 get their own share of runs, since a uniform day would rarely land
 * in them.
 */
const moment = fc
  .record({
    days: fc.oneof(
      fc.integer({ min: 0, max: DAYS_TO_LAST }),
      fc.integer({ min: 0, max: 365 * 99 }),
    ),
    hour: fc.integer({ min: 0, max: 23 }),
    minute: fc.integer({ min: 0, max: 59 }),
  })
  .map(({ days, hour, minute }) => {
    const { year, month, day } = FIRST_DAY.add({ days });
    return { year, month, day, hour, minute };
  });

function pad(value: number, width = 2) {
  return String(value).padStart(width, '0');
}

/** Everything a receipt or an assistant might write after the minutes, which is ignored. */
const afterTheMinutes = fc.constantFrom(
  '',
  ':00',
  ':59',
  ':07.123',
  'Z',
  ':30Z',
  '+02:00',
  '-05:30',
  ' PM',
);

/** The ways a purchase time is written: date only or with a time, with either separator. */
const writing = fc.record({
  moment,
  time: fc.oneof(
    fc.constant(null),
    fc.record({ separator: fc.constantFrom('T', ' '), after: afterTheMinutes }),
  ),
  before: fc.constantFrom('', ' ', '\t', '\n  '),
  after: fc.constantFrom('', ' ', '\n'),
});

type Writing = DeepReadonly<typeof writing extends fc.Arbitrary<infer W> ? W : never>;

function write({ moment: m, time, before, after }: Writing) {
  const date = `${pad(m.year, 4)}-${pad(m.month)}-${pad(m.day)}`;
  const clock =
    time !== null ? `${time.separator}${pad(m.hour)}:${pad(m.minute)}${time.after}` : '';
  return `${before}${date}${clock}${after}`;
}

/** Whether this `Temporal` has the calendar `id`. */
function knowsCalendar(id: string) {
  try {
    Temporal.PlainDate.from('2026-01-01').withCalendar(id);
    return true;
  } catch {
    return false;
  }
}

/**
 * The ISO calendar and others, each with its own years, that this `Temporal` has. The polyfill
 * iPhones load has only the ISO and Gregorian calendars.
 */
const calendar = fc.constantFrom(
  ...[
    'iso8601',
    'gregory',
    'hebrew',
    'roc',
    'buddhist',
    'japanese',
    'islamic-civil',
    'persian',
    'chinese',
  ].filter(knowsCalendar),
);

/**
 * A purchase time as code might hold one, in any calendar and in any year `Temporal` holds, with
 * years 0001 to 9999 and the years just outside them given their own share of runs.
 */
const anyPurchaseTime = fc
  .record({
    isoYear: fc.oneof(
      fc.integer({ min: 1, max: 9999 }),
      fc.integer({ min: -5, max: 5 }),
      fc.integer({ min: 9995, max: 10_600 }),
      fc.integer({ min: -271_820, max: 275_759 }),
    ),
    month: fc.integer({ min: 1, max: 12 }),
    day: fc.integer({ min: 1, max: 28 }),
    hour: fc.integer({ min: 0, max: 23 }),
    minute: fc.integer({ min: 0, max: 59 }),
    second: fc.oneof(fc.constant(0), fc.integer({ min: 0, max: 59 })),
    calendar,
    hasTime: fc.boolean(),
  })
  .map(({ isoYear, month, day, hour, minute, second, calendar: id, hasTime }): PurchasedAt => {
    const dateTime = Temporal.PlainDateTime.from({
      year: isoYear,
      month,
      day,
      hour,
      minute,
      second,
    }).withCalendar(id);
    return hasTime
      ? { kind: 'dateTime', dateTime }
      : { kind: 'date', date: dateTime.toPlainDate() };
  });

/** A purchase time as text that names its calendar, so two can be compared whole. */
function named(value: PurchasedAt) {
  const temporal = value.kind === 'date' ? value.date : value.dateTime;
  return `${value.kind} ${temporal.toString({ calendarName: 'always' })}`;
}

/** How many days a month has, worked out from the calendar rather than from Temporal. */
function daysIn(year: number, month: number) {
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  if (month === 2) return leap ? 29 : 28;
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

describe('purchasedAtSchema', () => {
  it('decodes the date, and the time to the minute when one is written', () => {
    fc.assert(
      fc.property(writing, (w) => {
        const value = purchasedAtSchema.decode(write(w));
        const { year, month, day, hour, minute } = w.moment;
        expect(
          value.kind === 'date'
            ? {
                kind: value.kind,
                year: value.date.year,
                month: value.date.month,
                day: value.date.day,
              }
            : {
                kind: value.kind,
                year: value.dateTime.year,
                month: value.dateTime.month,
                day: value.dateTime.day,
                hour: value.dateTime.hour,
                minute: value.dateTime.minute,
                second: value.dateTime.second,
              },
        ).toStrictEqual(
          w.time === null
            ? { kind: 'date', year, month, day }
            : { kind: 'dateTime', year, month, day, hour, minute, second: 0 },
        );
      }),
    );
  });

  it('decodes what it encodes as the same purchase time', () => {
    fc.assert(
      fc.property(writing, (w) => {
        const value = purchasedAtSchema.decode(write(w));
        const again = purchasedAtSchema.decode(purchasedAtSchema.encode(value));
        expect(again.kind).toBe(value.kind);
        expect(
          again.kind === 'date' && value.kind === 'date'
            ? again.date.equals(value.date)
            : again.kind === 'dateTime' &&
                value.kind === 'dateTime' &&
                again.dateTime.equals(value.dateTime),
        ).toBe(true);
      }),
    );
  });

  it('decodes what it encodes as the same value, or refuses to encode it, in any calendar', () => {
    fc.assert(
      fc.property(anyPurchaseTime, (value) => {
        const encoded = purchasedAtSchema.safeEncode(value);
        if (encoded.success) {
          expect(named(purchasedAtSchema.decode(encoded.data))).toBe(named(value));
        }
      }),
    );
  });

  it('refuses a date or time the calendar does not have', () => {
    const month = fc.integer({ min: 1, max: 12 });
    const day = fc.integer({ min: 1, max: 28 });
    const impossibleDate = fc.oneof(
      // Year 0: the calendar goes from 1 BC to AD 1.
      fc.record({ year: fc.constant(0), month, day }),
      fc.record({
        year: fc.integer({ min: 1, max: 9999 }),
        month: fc.oneof(fc.constant(0), fc.integer({ min: 13, max: 99 })),
        day,
      }),
      moment.chain((m) =>
        fc
          .oneof(fc.constant(0), fc.integer({ min: daysIn(m.year, m.month) + 1, max: 99 }))
          .map((d) => ({ year: m.year, month: m.month, day: d })),
      ),
    );
    const possibleClock = fc.constantFrom('', 'T12:00', ' 08:30', 'T23:59:00Z');
    const onImpossibleDate = fc
      .tuple(impossibleDate, possibleClock)
      .map(([d, clock]) => `${pad(d.year, 4)}-${pad(d.month)}-${pad(d.day)}${clock}`);

    const impossibleClock = fc.oneof(
      fc.record({
        hour: fc.integer({ min: 24, max: 99 }),
        minute: fc.integer({ min: 0, max: 99 }),
      }),
      fc.record({
        hour: fc.integer({ min: 0, max: 99 }),
        minute: fc.integer({ min: 60, max: 99 }),
      }),
    );
    const atImpossibleTime = fc
      .tuple(moment, fc.constantFrom('T', ' '), impossibleClock, afterTheMinutes)
      .map(
        ([m, separator, clock, after]) =>
          `${pad(m.year, 4)}-${pad(m.month)}-${pad(m.day)}${separator}${pad(clock.hour)}:${pad(clock.minute)}${after}`,
      );

    fc.assert(
      fc.property(fc.oneof(onImpossibleDate, atImpossibleTime), (text) => {
        expect(purchasedAtSchema.safeDecode(text).success).toBe(false);
      }),
    );
  });

  it('refuses text that does not start with a full year, month and day', () => {
    const lookAlike = moment.chain((m) =>
      fc.constantFrom(
        `${pad(m.day)}.${pad(m.month)}.${pad(m.year, 4)}`,
        `${pad(m.year, 4)}/${pad(m.month)}/${pad(m.day)}`,
        `${pad(m.year, 4)}-${pad(m.month)}-${m.day % 10}`,
        `${pad(m.year % 100)}-${pad(m.month)}-${pad(m.day)}`,
        `on ${pad(m.year, 4)}-${pad(m.month)}-${pad(m.day)}`,
        `${pad(m.hour)}:${pad(m.minute)}`,
        '',
      ),
    );
    fc.assert(
      fc.property(lookAlike, (text) => {
        expect(purchasedAtSchema.safeDecode(text).success).toBe(false);
      }),
    );
  });
});
