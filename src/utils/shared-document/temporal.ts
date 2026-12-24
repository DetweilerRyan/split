import { type Narrowable, NONE, narrowable } from './value';

// A date or a time, held as the `Temporal` object it is, in the ISO calendar. held.ts says how
// each is stored.

/** A part that holds one of a class's values, such as a `Temporal` date. */
function instanceOf<T>(isOne: (value: unknown) => value is T): Narrowable<T> {
  return narrowable((value) => (isOne(value) ? value : NONE));
}

export function plainDate(): Narrowable<Temporal.PlainDate> {
  return instanceOf((value) => value instanceof Temporal.PlainDate);
}

export function plainDateTime(): Narrowable<Temporal.PlainDateTime> {
  return instanceOf((value) => value instanceof Temporal.PlainDateTime);
}

export function plainTime(): Narrowable<Temporal.PlainTime> {
  return instanceOf((value) => value instanceof Temporal.PlainTime);
}

export function plainYearMonth(): Narrowable<Temporal.PlainYearMonth> {
  return instanceOf((value) => value instanceof Temporal.PlainYearMonth);
}

export function plainMonthDay(): Narrowable<Temporal.PlainMonthDay> {
  return instanceOf((value) => value instanceof Temporal.PlainMonthDay);
}

export function instant(): Narrowable<Temporal.Instant> {
  return instanceOf((value) => value instanceof Temporal.Instant);
}

export function zonedDateTime(): Narrowable<Temporal.ZonedDateTime> {
  return instanceOf((value) => value instanceof Temporal.ZonedDateTime);
}

export function duration(): Narrowable<Temporal.Duration> {
  return instanceOf((value) => value instanceof Temporal.Duration);
}
