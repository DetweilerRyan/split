import { assert, describe, expect, it } from 'vitest';

import { record } from './copy';
import {
  type Primitive,
  type SharedCopy,
  compact,
  emptyCopy,
  loadCopy,
  messageFor,
  receive,
  shared,
  storable,
} from './sharedDocument';

// The eight kinds of date and time, each read here as a whole document. value.test.ts has what
// every value part does.

/** The copy an action made, which mustn't have refused. */
function made(copy: SharedCopy | null): SharedCopy {
  assert(copy !== null, 'The action refused.');
  return copy;
}

/**
 * `copy` once `phone` has stored `value` as the document with no description to check it, as a
 * broken or hostile phone does.
 */
function storing(value: unknown, phone = 'hostile', copy = emptyCopy()): SharedCopy {
  return made(record(copy, phone, [{ kind: 'set', path: [], value }]));
}

const today = Temporal.PlainDate.from('2026-12-23');

describe('a date or a time', () => {
  type Held =
    | Temporal.PlainDate
    | Temporal.PlainDateTime
    | Temporal.PlainTime
    | Temporal.PlainYearMonth
    | Temporal.PlainMonthDay
    | Temporal.Instant
    | Temporal.ZonedDateTime
    | Temporal.Duration;

  /** One kind of date or time: its part, a value of it, and how to tell one. */
  function kind<T extends Held>(
    name: string,
    part: Primitive<T>,
    value: T,
    isOne: (shown: unknown) => boolean,
  ) {
    return {
      name,
      value,
      text: String(value),
      isOne,
      set: (copy: SharedCopy, phone: string) => part.on(copy, phone).set(value),
      read: (copy: SharedCopy): unknown => part.read(copy),
      fallen: (copy: SharedCopy): unknown => part.fallback(value).read(copy),
    };
  }

  const kinds = [
    kind(
      'a date',
      shared.plainDate(),
      Temporal.PlainDate.from('2026-12-23'),
      (shown) => shown instanceof Temporal.PlainDate,
    ),
    kind(
      'a date with a time',
      shared.plainDateTime(),
      Temporal.PlainDateTime.from('2026-12-23T18:30:15.5'),
      (shown) => shown instanceof Temporal.PlainDateTime,
    ),
    kind(
      'a time of day',
      shared.plainTime(),
      Temporal.PlainTime.from('18:30:15'),
      (shown) => shown instanceof Temporal.PlainTime,
    ),
    kind(
      'a month of a year',
      shared.plainYearMonth(),
      Temporal.PlainYearMonth.from('2026-12'),
      (shown) => shown instanceof Temporal.PlainYearMonth,
    ),
    kind(
      'a day of a month',
      shared.plainMonthDay(),
      Temporal.PlainMonthDay.from('12-23'),
      (shown) => shown instanceof Temporal.PlainMonthDay,
    ),
    kind(
      'an instant',
      shared.instant(),
      Temporal.Instant.from('2026-12-23T17:30:15Z'),
      (shown) => shown instanceof Temporal.Instant,
    ),
    kind(
      'a time in a place',
      shared.zonedDateTime(),
      Temporal.ZonedDateTime.from('2026-12-23T18:30:15+01:00[Europe/Berlin]'),
      (shown) => shown instanceof Temporal.ZonedDateTime,
    ),
    kind(
      'a length of time',
      shared.duration(),
      Temporal.Duration.from('P1DT2H30M'),
      (shown) => shown instanceof Temporal.Duration,
    ),
  ];

  /** What `shown` is: whether it's one of the kind `isOne` tells, and its text. */
  function seen(isOne: (shown: unknown) => boolean, shown: unknown) {
    return { isOne: isOne(shown), text: String(shown) };
  }

  it.each(kinds)('shows $name a phone set, as the object it is', (one) => {
    const copy = made(one.set(emptyCopy(), 'a'));

    expect(seen(one.isOne, one.read(copy))).toStrictEqual({ isOne: true, text: one.text });
    expect(one.read(emptyCopy())).toBeUndefined();
  });

  it.each(kinds)('shows nothing, or its fallback, for $name written as its text', (one) => {
    const copy = storing(one.text);

    expect(one.read(copy)).toBeUndefined();
    expect(seen(one.isOne, one.fallen(copy))).toStrictEqual({ isOne: true, text: one.text });
  });

  it.each(kinds)('shows nothing where $name is expected and another kind is stored', (one) => {
    const others = kinds.filter((other) => other !== one);

    expect(others.map((other) => one.read(storing(other.value)))).toStrictEqual(
      others.map(() => undefined),
    );
    expect(one.read(storing(7))).toBeUndefined();
    expect(one.read(storing({ year: 2026 }))).toBeUndefined();
  });

  it.each(kinds)('reads $name back from storage, which holds it as JSON', (one) => {
    const copy = made(one.set(emptyCopy(), 'a'));
    const json = JSON.stringify(storable(copy));
    const loaded = loadCopy(JSON.parse(json));

    assert(loaded !== null);
    expect(json).toContain(JSON.stringify(one.text));
    expect(seen(one.isOne, one.read(loaded))).toStrictEqual({ isOne: true, text: one.text });
  });

  it.each(kinds)('sends $name to another copy, change by change and as a whole state', (one) => {
    const copy = made(one.set(emptyCopy(), 'a'));
    const changes: unknown = JSON.parse(JSON.stringify(messageFor(copy, {})));
    const whole: unknown = JSON.parse(JSON.stringify(messageFor(compact(copy), {})));

    expect(changes).toMatchObject({ kind: 'changes' });
    expect(whole).toMatchObject({ kind: 'whole' });
    for (const message of [changes, whole]) {
      const heard = receive(emptyCopy(), message);

      expect(seen(one.isOne, one.read(heard))).toStrictEqual({ isOne: true, text: one.text });
    }
  });

  it('shows nothing for a date’s tag around text that isn’t a date', () => {
    const copy = storing({ $type: 'Temporal.PlainDate', $value: 'tomorrow' });

    expect(shared.plainDate().read(copy)).toBeUndefined();
    expect(shared.unknown().read(copy)).toStrictEqual({
      $type: 'Temporal.PlainDate',
      $value: 'tomorrow',
    });
  });

  it('refuses a date in a calendar other than the ISO one, which not every phone reads', () => {
    const zoned = Temporal.ZonedDateTime.from('2026-12-23T18:30:15+01:00[Europe/Berlin]');

    expect(
      shared.zonedDateTime().on(emptyCopy(), 'a').set(zoned.withCalendar('gregory')),
    ).toBeNull();
    expect(shared.plainDate().on(emptyCopy(), 'a').set(today.withCalendar('gregory'))).toBeNull();
  });
});
