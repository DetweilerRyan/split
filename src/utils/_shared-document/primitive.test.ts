import { assert, describe, expect, expectTypeOf, it } from 'vitest';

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
  versionOf,
} from '@/utils/sharedDocument';

import { record } from './copy';

// The parts that hold one value, each read here as a whole document: a part knows nothing of where
// it sits, so one at the top reads as one anywhere does.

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

/** `a` and `b` once each has heard the other. */
function synced(a: SharedCopy, b: SharedCopy): readonly [SharedCopy, SharedCopy] {
  return [receive(a, messageFor(b, versionOf(a))), receive(b, messageFor(a, versionOf(b)))];
}

/** Whether `part` lets a phone set `value`, and what it shows of one a hostile phone stored. */
function taking<T>(part: Primitive<T>, value: T) {
  return { set: part.on(emptyCopy(), 'a').set(value) !== null, shown: part.read(storing(value)) };
}

const TAKEN = { set: true };
const REFUSED = { set: false, shown: undefined };

const today = Temporal.PlainDate.from('2026-12-23');

describe('text', () => {
  const text = shared.string();

  it('shows the text a phone set, and nothing before any phone did', () => {
    const copy = made(text.on(emptyCopy(), 'a').set('Emma'));

    expectTypeOf(text.read(copy)).toEqualTypeOf<string | undefined>();
    expect(text.read(copy)).toBe('Emma');
    expect(text.read(emptyCopy())).toBeUndefined();
  });

  it('shows text with nothing in it, which is still text', () => {
    expect(taking(text, '')).toStrictEqual({ ...TAKEN, shown: '' });
  });

  it.each([
    ['a number', 7],
    ['true', true],
    ['null', null],
    ['an object', { text: 'Emma' }],
    ['a list', ['Emma']],
    ['a date', today],
  ])('shows nothing, or its fallback, for %s that a hostile phone stored', (_, value) => {
    const copy = storing(value);

    expect(text.read(copy)).toBeUndefined();
    expect(text.fallback('none').read(copy)).toBe('none');
  });

  it.each([
    ['a', REFUSED],
    ['ab', { ...TAKEN, shown: 'ab' }],
    ['abcd', { ...TAKEN, shown: 'abcd' }],
    ['abcde', REFUSED],
  ])('with two to four characters allowed, reads %j as it should', (value, expected) => {
    expect(taking(shared.string().min(2).max(4), value)).toStrictEqual(expected);
  });

  it('takes the least and the most alone, each leaving the other end open', () => {
    expect(taking(shared.string().min(2), 'abcdefgh')).toStrictEqual({
      ...TAKEN,
      shown: 'abcdefgh',
    });
    expect(taking(shared.string().min(2), 'a')).toStrictEqual(REFUSED);
    expect(taking(shared.string().max(2), '')).toStrictEqual({ ...TAKEN, shown: '' });
    expect(taking(shared.string().max(2), 'abc')).toStrictEqual(REFUSED);
  });

  it.each([
    ['emma', { ...TAKEN, shown: 'emma' }],
    ['Emma', REFUSED],
    ['emma ', REFUSED],
    ['', REFUSED],
  ])('with only small letters allowed, reads %j as it should', (value, expected) => {
    expect(taking(shared.string().regex(/^[a-z]+$/), value)).toStrictEqual(expected);
  });

  it.each([/^a+$/g, /^a+$/y])(
    'gives the same answer each time for the pattern %s, which remembers where it stopped',
    (pattern) => {
      const lettered = shared.string().regex(pattern);
      const copy = storing('aaa');

      expect([1, 2, 3].map(() => lettered.on(copy, 'a').set('aaa') !== null)).toStrictEqual([
        true,
        true,
        true,
      ]);
      expect([1, 2, 3].map(() => lettered.read(copy))).toStrictEqual(['aaa', 'aaa', 'aaa']);
      // The caller's own pattern is left where it was.
      expect(pattern.lastIndex).toBe(0);
    },
  );

  it('holds every check it was given, in whatever order they were said', () => {
    const one = shared
      .string()
      .min(2)
      .regex(/^[a-z]+$/)
      .max(3);
    const other = shared
      .string()
      .max(3)
      .regex(/^[a-z]+$/)
      .min(2);

    for (const part of [one, other]) {
      expect(taking(part, 'ab')).toStrictEqual({ ...TAKEN, shown: 'ab' });
      expect(taking(part, 'a')).toStrictEqual(REFUSED);
      expect(taking(part, 'AB')).toStrictEqual(REFUSED);
      expect(taking(part, 'abcd')).toStrictEqual(REFUSED);
    }
  });

  it('leaves the part it was narrowed from as it was', () => {
    const any = shared.string();
    any.min(2);

    expect(taking(any, 'a')).toStrictEqual({ ...TAKEN, shown: 'a' });
  });
});

describe('a number', () => {
  const count = shared.number();

  it.each([0, 7, -1.5, 1e21, Number.MIN_VALUE, Number.MAX_SAFE_INTEGER])(
    'shows %d, which a phone set',
    (value) => {
      const copy = made(count.on(emptyCopy(), 'a').set(value));

      expectTypeOf(count.read(copy)).toEqualTypeOf<number | undefined>();
      expect(count.read(copy)).toBe(value);
    },
  );

  it('shows nothing before any phone wrote', () => {
    expect(count.read(emptyCopy())).toBeUndefined();
  });

  it.each([
    ['digits as text', '5'],
    ['null, which is what JSON makes of a number that isn’t one', null],
    ['true', true],
    ['an object', { count: 5 }],
    ['a list', [5]],
    ['a date', today],
  ])('shows nothing, or its fallback, for %s that a hostile phone stored', (_, value) => {
    const copy = storing(value);

    expect(count.read(copy)).toBeUndefined();
    expect(count.fallback(0).read(copy)).toBe(0);
  });

  it.each([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])(
    'refuses %d, which no document holds',
    (value) => {
      expect(count.on(emptyCopy(), 'a').set(value)).toBeNull();
    },
  );

  it.each([
    [2, { ...TAKEN, shown: 2 }],
    [-3, { ...TAKEN, shown: -3 }],
    [0, { ...TAKEN, shown: 0 }],
    [1.5, REFUSED],
    [2.000_001, REFUSED],
  ])('with only whole numbers allowed, reads %d as it should', (value, expected) => {
    expect(taking(shared.number().int(), value)).toStrictEqual(expected);
  });

  it.each([
    [-1, REFUSED],
    [-0.001, REFUSED],
    [0, { ...TAKEN, shown: 0 }],
    [1.5, { ...TAKEN, shown: 1.5 }],
    [3, { ...TAKEN, shown: 3 }],
    [3.001, REFUSED],
    [4, REFUSED],
  ])('with 0 to 3 allowed, reads %d as it should', (value, expected) => {
    expect(taking(shared.number().min(0).max(3), value)).toStrictEqual(expected);
  });

  it('takes the least and the most alone, each leaving the other end open', () => {
    expect(taking(shared.number().min(0), 1e9)).toStrictEqual({ ...TAKEN, shown: 1e9 });
    expect(taking(shared.number().min(0), -1)).toStrictEqual(REFUSED);
    expect(taking(shared.number().max(3), -1e9)).toStrictEqual({ ...TAKEN, shown: -1e9 });
    expect(taking(shared.number().max(3), 4)).toStrictEqual(REFUSED);
  });

  it('holds every check it was given, in whatever order they were said', () => {
    const one = shared.number().int().min(1).max(3);
    const other = shared.number().max(3).min(1).int();

    for (const part of [one, other]) {
      expect(taking(part, 1)).toStrictEqual({ ...TAKEN, shown: 1 });
      expect(taking(part, 3)).toStrictEqual({ ...TAKEN, shown: 3 });
      expect(taking(part, 2.5)).toStrictEqual(REFUSED);
      expect(taking(part, 0)).toStrictEqual(REFUSED);
      expect(taking(part, 4)).toStrictEqual(REFUSED);
    }
  });
});

describe('true or false', () => {
  const flag = shared.boolean();

  it('shows each, and tells false from nothing written', () => {
    const on = made(flag.on(emptyCopy(), 'a').set(true));
    const off = made(flag.on(on, 'a').set(false));

    expectTypeOf(flag.read(on)).toEqualTypeOf<boolean | undefined>();
    expect(flag.read(on)).toBe(true);
    expect(flag.read(off)).toBe(false);
    expect(flag.fallback(true).read(off)).toBe(false);
    expect(flag.read(emptyCopy())).toBeUndefined();
  });

  it.each([
    ['0', 0],
    ['1', 1],
    ['the text true', 'true'],
    ['null', null],
    ['an object', {}],
    ['a list', [true]],
  ])('shows nothing, or its fallback, for %s that a hostile phone stored', (_, value) => {
    const copy = storing(value);

    expect(flag.read(copy)).toBeUndefined();
    expect(flag.fallback(true).read(copy)).toBe(true);
  });
});

describe('one of a few values', () => {
  const size = shared.literal('small', 2, null, false);

  it.each(['small', 2, null, false] as const)('shows %j, one of its values', (value) => {
    expect(taking(size, value)).toStrictEqual({ ...TAKEN, shown: value });
  });

  it('types what it shows as one of its values', () => {
    const lettered = shared.literal('a', 'b', null);

    expectTypeOf(size.read(emptyCopy())).toEqualTypeOf<'small' | 2 | null | false | undefined>();
    expectTypeOf(lettered.read(emptyCopy())).toEqualTypeOf<'a' | 'b' | null | undefined>();
    expectTypeOf(lettered.on(emptyCopy(), 'a').set).toEqualTypeOf<
      (value: 'a' | 'b' | null) => SharedCopy | null
    >();
    expectTypeOf(size.on(emptyCopy(), 'a').set).toEqualTypeOf<
      (value: 'small' | 2 | null | false) => SharedCopy | null
    >();
    expectTypeOf(shared.literal(1, '1', true).read(emptyCopy())).toEqualTypeOf<
      1 | '1' | true | undefined
    >();
    expect(size.read(emptyCopy())).toBeUndefined();
  });

  it('tells null or false written from nothing written', () => {
    const fallen = size.fallback('small');

    expect(fallen.read(emptyCopy())).toBe('small');
    expect(fallen.read(storing(null))).toBeNull();
    expect(fallen.read(storing(false))).toBe(false);
  });

  it.each([
    ['other text', 'Small'],
    ['the number as text', '2'],
    ['another number', 3],
    ['0, which isn’t false', 0],
    ['empty text, which isn’t false', ''],
    ['true', true],
    ['an object', {}],
    ['a list of one of them', ['small']],
  ])('shows nothing, or its fallback, for %s that a hostile phone stored', (_, value) => {
    const copy = storing(value);

    expect(size.read(copy)).toBeUndefined();
    expect(size.fallback(2).read(copy)).toBe(2);
  });

  it('refuses a value that isn’t one of them', () => {
    expect(size.on(emptyCopy(), 'a').set('large' as 'small')).toBeNull();
  });

  it('shows null for a literal of null alone, and nothing for anything else', () => {
    const none = shared.literal(null);

    expect(none.fallback(null).read(storing(null))).toBeNull();
    expect(none.read(storing(null))).toBeNull();
    expect(none.read(storing('null'))).toBeUndefined();
    expect(none.read(emptyCopy())).toBeUndefined();
  });
});

describe('anything a document can hold', () => {
  const any = shared.unknown();

  it.each([
    ['text', 'Emma'],
    ['a number', 7],
    ['false', false],
    ['null', null],
    ['a list', [1, [2, null]]],
    ['an object', { a: { b: [null, 'c'] } }],
  ])('shows %s as it’s stored', (_, value) => {
    const copy = made(any.on(emptyCopy(), 'a').set(value));

    expectTypeOf(any.read(copy)).toEqualTypeOf<unknown>();
    expect(any.read(copy)).toStrictEqual(value);
  });

  it('shows a date as the date it is, wherever in the value it is', () => {
    const copy = made(any.on(emptyCopy(), 'a').set({ on: today, days: [today] }));
    const shown = any.read(copy);

    assert(typeof shown === 'object' && shown !== null && 'on' in shown && 'days' in shown);
    expect(shown.on).toBeInstanceOf(Temporal.PlainDate);
    expect(String(shown.on)).toBe('2026-12-23');
    expect(String(shown.days)).toBe('2026-12-23');
  });

  it('shows nothing before any phone wrote, or its fallback when it has one', () => {
    expect(any.read(emptyCopy())).toBeUndefined();
    expect(any.fallback({ none: true }).read(emptyCopy())).toStrictEqual({ none: true });
  });

  it.each([
    ['undefined', undefined],
    ['a number that isn’t one', Number.NaN],
    ['an object that holds undefined', { a: undefined }],
    ['a URL', new URL('https://a.example/')],
    ['a map', new Map([['a', 1]])],
    ['a whole number too large for a number', BigInt(10)],
  ])('refuses %s, which no copy can hold', (_, value) => {
    expect(any.on(emptyCopy(), 'a').set(value)).toBeNull();
  });
});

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

describe('setting a value', () => {
  it('gives the new copy, and leaves the one it was given as it was', () => {
    const text = shared.string();
    const before = made(text.on(emptyCopy(), 'a').set('Emma'));
    const after = made(text.on(before, 'a').set('Dune'));

    expect(text.read(after)).toBe('Dune');
    expect(text.read(before)).toBe('Emma');
    expect(versionOf(after)).toStrictEqual({ a: 2 });
  });

  it('records nothing for a value that fails the checks', () => {
    const named = shared.string().min(1).fallback('Untitled');
    const before = made(named.on(emptyCopy(), 'a').set('Emma'));

    expectTypeOf(named.on(before, 'a').set).toEqualTypeOf<(value: string) => SharedCopy | null>();
    expect(named.on(before, 'a').set('')).toBeNull();
    expect(named.read(before)).toBe('Emma');
    expect(versionOf(before)).toStrictEqual({ a: 1 });
  });

  it('refuses a value of the wrong type, whatever the type check was told', () => {
    expect(
      shared
        .string()
        .on(emptyCopy(), 'a')
        .set(7 as unknown as string),
    ).toBeNull();
    expect(
      shared
        .number()
        .on(emptyCopy(), 'a')
        .set('7' as unknown as number),
    ).toBeNull();
    expect(
      shared
        .boolean()
        .on(emptyCopy(), 'a')
        .set(1 as unknown as boolean),
    ).toBeNull();
    expect(
      shared
        .plainDate()
        .on(emptyCopy(), 'a')
        .set('2026-12-23' as unknown as Temporal.PlainDate),
    ).toBeNull();
  });
});

describe('a fallback', () => {
  const title = shared.string().min(1).fallback('Untitled');

  it('shows when no phone has written, typed as always there', () => {
    expectTypeOf(title.read(emptyCopy())).toEqualTypeOf<string>();
    expect(title.read(emptyCopy())).toBe('Untitled');
  });

  it('shows when the one write fails the checks', () => {
    expect(title.read(storing(''))).toBe('Untitled');
    expect(title.read(storing(7))).toBe('Untitled');
  });

  it('shows when every write made at once fails the checks, on both copies', () => {
    const [left, right] = synced(storing('', 'b'), storing(7, 'z'));

    expect([title.read(left), title.read(right)]).toStrictEqual(['Untitled', 'Untitled']);
  });

  it.each(['0', 'z'])(
    'doesn’t show beside a write that passes, when the failing phone %s sorts first or last',
    (hostile) => {
      const [left, right] = synced(
        storing(7, hostile),
        made(title.on(emptyCopy(), 'm').set('Emma')),
      );

      expect([title.read(left), title.read(right)]).toStrictEqual(['Emma', 'Emma']);
    },
  );

  it('gives way to a write that passes, and comes back when a failing one replaces that', () => {
    const passing = made(title.on(emptyCopy(), 'a').set('Emma'));

    expect(title.read(passing)).toBe('Emma');
    expect(title.read(storing('', 'hostile', passing))).toBe('Untitled');
  });

  it('shows one that’s empty, zero, false or null, and not nothing', () => {
    expect(shared.string().fallback('').read(emptyCopy())).toBe('');
    expect(shared.number().fallback(0).read(emptyCopy())).toBe(0);
    expect(shared.boolean().fallback(false).read(emptyCopy())).toBe(false);
    expect(shared.string().nullable().fallback(null).read(emptyCopy())).toBeNull();
  });

  it('replaces an earlier fallback, and leaves the part it was said of as it was', () => {
    const plain = shared.string();
    const first = plain.fallback('one');

    expect(first.fallback('two').read(emptyCopy())).toBe('two');
    expect(first.read(emptyCopy())).toBe('one');
    expect(plain.read(emptyCopy())).toBeUndefined();
  });
});

describe('a part that takes null', () => {
  const site = shared.string().min(1).nullable();

  it('shows null a phone set, text a phone set, and nothing before either', () => {
    const none = made(site.on(emptyCopy(), 'a').set(null));
    const some = made(site.on(none, 'a').set('a.example'));

    expectTypeOf(site.read(none)).toEqualTypeOf<string | null | undefined>();
    expect(site.read(none)).toBeNull();
    expect(site.read(some)).toBe('a.example');
    expect(site.read(emptyCopy())).toBeUndefined();
  });

  it('shows null that a hostile phone stored', () => {
    expect(site.read(storing(null))).toBeNull();
  });

  it('still refuses what fails the checks it had', () => {
    expect(site.on(emptyCopy(), 'a').set('')).toBeNull();
    expect(site.read(storing(''))).toBeUndefined();
    expect(site.read(storing(7))).toBeUndefined();
  });

  it('takes a fallback said after it, and tells null from nothing written', () => {
    const fallen = shared.string().nullable().fallback('none');

    expectTypeOf(fallen.read(emptyCopy())).toEqualTypeOf<string | null>();
    expect(fallen.read(emptyCopy())).toBe('none');
    expect(fallen.read(storing(null))).toBeNull();
    expect(fallen.read(storing(7))).toBe('none');
  });

  it('takes null for a number, true or false, a literal and a date too', () => {
    expect(shared.number().int().nullable().read(storing(null))).toBeNull();
    expect(shared.boolean().nullable().read(storing(null))).toBeNull();
    expect(shared.literal('a').nullable().read(storing(null))).toBeNull();
    expect(shared.plainDate().nullable().read(storing(null))).toBeNull();
    expect(shared.number().int().nullable().read(storing(1.5))).toBeUndefined();
  });
});

describe('a brand', () => {
  type BookId = string & { readonly book: true };

  it('types what passes the checks so far as the brand, and checks nothing more', () => {
    const id = shared
      .string()
      .regex(/^[a-z]+$/)
      .brand<BookId>();
    const copy = made(id.on(emptyCopy(), 'a').set('emma' as BookId));

    expectTypeOf(id.read(copy)).toEqualTypeOf<BookId | undefined>();
    expectTypeOf(id.on(copy, 'a').set).toEqualTypeOf<(value: BookId) => SharedCopy | null>();
    expect(id.read(copy)).toBe('emma');
    expect(id.read(storing('emma'))).toBe('emma');
  });

  it('shows nothing for a value that fails the checks before it, and refuses to set one', () => {
    const id = shared
      .string()
      .regex(/^[a-z]+$/)
      .brand<BookId>();

    expect(id.read(storing('Emma'))).toBeUndefined();
    expect(id.read(storing(7))).toBeUndefined();
    expect(id.on(emptyCopy(), 'a').set('Emma' as BookId)).toBeNull();
  });

  /** A book's id from text: trimmed, or null when nothing is left. */
  function parseBookId(text: string): BookId | null {
    const trimmed = text.trim();
    return trimmed === '' ? null : (trimmed as BookId);
  }

  it('with a parse, shows what the parse makes of what’s stored', () => {
    const id = shared.string().brand(parseBookId);

    expectTypeOf(id.read(emptyCopy())).toEqualTypeOf<BookId | undefined>();
    expect(id.read(storing('  emma '))).toBe('emma');
    expect(id.read(storing('emma'))).toBe('emma');
  });

  it('with a parse, shows nothing for what the parse gives null for', () => {
    const id = shared.string().brand(parseBookId);

    expect(id.read(storing('   '))).toBeUndefined();
    expect(id.read(emptyCopy())).toBeUndefined();
  });

  it('with a parse, refuses to set what the parse refuses, and sets what it takes', () => {
    const id = shared.string().brand(parseBookId);
    const copy = made(id.on(emptyCopy(), 'a').set('emma' as BookId));

    expect(id.on(emptyCopy(), 'a').set('   ' as BookId)).toBeNull();
    expect(id.read(copy)).toBe('emma');
  });

  it('hands the parse only what passed the checks before it', () => {
    const parsed: string[] = [];
    const id = shared
      .string()
      .min(2)
      .brand((text) => {
        parsed.push(text);
        return text;
      });
    const copies = [storing(7), storing('a'), storing(null), storing('ab')];

    expect(copies.map((copy) => id.read(copy))).toStrictEqual([
      undefined,
      undefined,
      undefined,
      'ab',
    ]);
    expect(parsed).toStrictEqual(['ab']);
  });

  it('takes a fallback and null after the brand', () => {
    const id = shared.string().brand(parseBookId);
    const none = 'none' as BookId;

    expectTypeOf(id.fallback(none).read(emptyCopy())).toEqualTypeOf<BookId>();
    expect(id.fallback(none).read(storing('  '))).toBe('none');
    expect(id.nullable().read(storing(null))).toBeNull();
    expect(id.nullable().read(storing(' emma'))).toBe('emma');
  });

  it('refuses, at the type check, a parse that gives another type than the part holds', () => {
    // @ts-expect-error -- a brand narrows the type it's said of, and a number isn't text.
    const length = shared.string().brand((text) => text.length);

    expectTypeOf(length.read).toBeFunction();
    expect(typeof length.read).toBe('function');
  });

  it('brands a number, by its checks or by a parse', () => {
    type Floor = number & { readonly floor: true };
    const floor = shared.number().int().brand<Floor>();
    const even = shared.number().brand((count) => (count % 2 === 0 ? (count as Floor) : null));

    expect(floor.read(storing(2))).toBe(2);
    expect(floor.read(storing(2.5))).toBeUndefined();
    expect(even.read(storing(2))).toBe(2);
    expect(even.read(storing(3))).toBeUndefined();
  });
});

describe('the order a value’s options are said in', () => {
  type Tag = string & { readonly tag: true };
  const none = 'none' as Tag;
  /** A tag, if any phone wrote one: null only when every phone wrote null. */
  function tagFirst(all: readonly (Tag | null)[]): Tag | null {
    return all.find((each) => each !== null) ?? null;
  }
  const narrowed = shared.string().min(1).brand<Tag>().nullable();

  it.each([
    ['its fallback before its resolver', narrowed.fallback(none).resolve(tagFirst)],
    ['its resolver before its fallback', narrowed.resolve(tagFirst).fallback(none)],
  ])('keeps a brand, null, a fallback and a resolver, with %s', (_, tag) => {
    const [left, right] = synced(
      made(tag.on(emptyCopy(), 'z').set(null)),
      made(tag.on(emptyCopy(), 'b').set('fiction' as Tag)),
    );

    // The brand, and null beside it.
    expectTypeOf(tag.read(emptyCopy())).toEqualTypeOf<Tag | null>();
    expectTypeOf(tag.on(emptyCopy(), 'a').set).toEqualTypeOf<
      (value: Tag | null) => SharedCopy | null
    >();
    expect(tag.read(storing(null))).toBeNull();
    // The fallback, for nothing written and for what fails the checks.
    expect([tag.read(emptyCopy()), tag.read(storing('')), tag.read(storing(7))]).toStrictEqual([
      'none',
      'none',
      'none',
    ]);
    // The resolver: `either` would show phone z's null.
    expect([tag.read(left), tag.read(right)]).toStrictEqual(['fiction', 'fiction']);
  });

  it('refuses, at the type check, null or a brand once a fallback is said', () => {
    const fallen = shared.string().fallback('none');

    // @ts-expect-error -- a fallback of text isn't one of text or null: `.nullable()` goes first.
    void fallen.nullable;
    // @ts-expect-error -- a fallback of text isn't one of a brand: `.brand()` goes first.
    void fallen.brand;
    expect(['nullable' in fallen, 'brand' in fallen]).toStrictEqual([false, false]);
  });

  it('refuses, at the type check, null or a brand once a resolver is said', () => {
    const resolved = shared.string().resolve(shared.either);

    // @ts-expect-error -- a resolver of text can't pick among text and null: `.nullable()` goes first.
    void resolved.nullable;
    // @ts-expect-error -- a resolver of text can't pick among a brand's: `.brand()` goes first.
    void resolved.brand;
    expect(['nullable' in resolved, 'brand' in resolved]).toStrictEqual([false, false]);
  });

  it('refuses, at the type check, a check of length or size once anything else is said', () => {
    const [branded, nullable] = [shared.string().brand(), shared.string().nullable()];
    const [fallen, resolved] = [
      shared.number().fallback(0),
      shared.number().resolve(shared.either),
    ];

    // @ts-expect-error -- `.min()` narrows text, and goes before a brand.
    void branded.min;
    // @ts-expect-error -- `.regex()` narrows text, and goes before `.nullable()`.
    void nullable.regex;
    // @ts-expect-error -- `.int()` narrows a number, and goes before a fallback.
    void fallen.int;
    // @ts-expect-error -- `.max()` narrows a number, and goes before a resolver.
    void resolved.max;
    expect([
      'min' in branded,
      'regex' in nullable,
      'int' in fallen,
      'max' in resolved,
    ]).toStrictEqual([false, false, false, false]);
  });
});

describe('writes made at once', () => {
  /** Two copies that have heard each other, after `z` and `b` each wrote without hearing the other. */
  function raced<T>(part: Primitive<T, unknown>, fromZ: T, fromB: T, base = emptyCopy()) {
    return synced(made(part.on(base, 'z').set(fromZ)), made(part.on(base, 'b').set(fromB)));
  }

  it('shows the write from the phone whose id sorts last, on both copies, by default', () => {
    const name = shared.string();
    const base = made(name.on(emptyCopy(), 'm').set('Hall'));
    const [left, right] = raced(name, 'Zed', 'Bee', base);

    expect([name.read(left), name.read(right)]).toStrictEqual(['Zed', 'Zed']);
  });

  it('shows that phone’s write whichever of the two values it is', () => {
    const count = shared.number();
    const [left, right] = raced(count, 1, 9);
    const [other] = raced(count, 9, 1);

    expect([count.read(left), count.read(right), count.read(other)]).toStrictEqual([1, 1, 9]);
  });

  it('gives the last of the writes `either` is handed', () => {
    expect(shared.either(['a'])).toBe('a');
    expect(shared.either(['a', 'b'])).toBe('b');
    expect(shared.either(['c', 'b', 'a'])).toBe('a');
    expect(shared.either([false])).toBe(false);
    expect(shared.either([true, false])).toBe(false);
    expect(shared.either([1, 0])).toBe(0);
    expect(shared.either(['a', ''])).toBe('');
    expect(shared.either([null, 'a'])).toBe('a');
  });

  it('gives a write of null when it’s the last `either` is handed', () => {
    expect(shared.either(['a', null])).toBeNull();
  });

  it('shows null when the phone whose id sorts last wrote it', () => {
    const site = shared.string().nullable();
    const [left, right] = raced(site, null, 'b.example');

    expect([site.read(left), site.read(right)]).toStrictEqual([null, null]);
  });

  it('hands a resolver the writes in the same order on every copy, and shows its answer', () => {
    const seen: (readonly number[])[] = [];
    const floors = shared.number().resolve((all) => {
      seen.push(all);
      return Math.max(...all);
    });
    const [left, right] = raced(floors, 4, 9);

    expect([floors.read(left), floors.read(right)]).toStrictEqual([9, 9]);
    // Phone b's, then phone z's: by phone, which says nothing of which was written first.
    expect(seen).toStrictEqual([
      [9, 4],
      [9, 4],
    ]);
  });

  it('shows what a resolver picks, though the phone that wrote it sorts first', () => {
    const longest = shared
      .string()
      .resolve((all) => all.reduce((a, b) => (b.length > a.length ? b : a)));
    const [left, right] = raced(longest, 'Emma', 'Emma, a novel');

    expect([longest.read(left), longest.read(right)]).toStrictEqual([
      'Emma, a novel',
      'Emma, a novel',
    ]);
  });

  it('hands a resolver only the writes that pass the checks', () => {
    const seen: (readonly string[])[] = [];
    const title = shared
      .string()
      .min(1)
      .resolve((all) => {
        seen.push(all);
        return all.reduce((a, b) => (b.length > a.length ? b : a));
      });
    // Longer, but not text: it would win if it were counted.
    const [left] = synced(
      storing({ text: 'Emma, a very long title' }, 'z'),
      made(title.on(emptyCopy(), 'b').set('Emma!')),
    );

    expect(title.read(left)).toBe('Emma!');
    expect(seen).toStrictEqual([['Emma!']]);
  });

  it('hands a resolver a single write too, and shows what it makes of it', () => {
    const seen: (readonly number[])[] = [];
    const doubled = shared.number().resolve((all) => {
      seen.push(all);
      return all[0] * 2;
    });

    expect(doubled.read(made(doubled.on(emptyCopy(), 'a').set(4)))).toBe(8);
    expect(seen).toStrictEqual([[4]]);
  });

  it('leaves a resolver out when no write passes the checks, and shows the fallback', () => {
    let calls = 0;
    const floors = shared
      .number()
      .min(1)
      .resolve((all) => {
        calls += 1;
        return all[0];
      })
      .fallback(1);
    const [left] = synced(storing(0, 'b'), storing('many', 'z'));

    expect([floors.read(emptyCopy()), floors.read(left)]).toStrictEqual([1, 1]);
    expect(calls).toBe(0);
  });

  it('keeps the fallback said before the resolver', () => {
    const floors = shared
      .number()
      .fallback(1)
      .resolve((all) => Math.max(...all));
    const [left] = raced(floors, 4, 9);

    expectTypeOf(floors.read(left)).toEqualTypeOf<number>();
    expect([floors.read(emptyCopy()), floors.read(left)]).toStrictEqual([1, 9]);
  });

  it('hands a resolver one write once a phone that heard both has written', () => {
    const seen: (readonly number[])[] = [];
    const floors = shared.number().resolve((all) => {
      seen.push(all);
      return Math.max(...all);
    });
    const [left] = raced(floors, 4, 9);
    const settled = made(floors.on(left, 'a').set(2));

    expect(floors.read(settled)).toBe(2);
    expect(seen).toStrictEqual([[2]]);
  });

  it('checks and resolves a stored value once for a reader, however often the copy changes around it', () => {
    const counts = { checks: 0, resolves: 0 };
    const name = shared
      .string()
      .brand((text) => {
        counts.checks += 1;
        return text;
      })
      .resolve((all) => {
        counts.resolves += 1;
        return shared.either(all);
      });
    const place = shared.record({ name, floors: shared.number() });
    const first = made(place.on(emptyCopy(), 'a').name.set('Hall'));
    const second = made(place.on(first, 'a').floors.set(2));
    const third = made(place.on(second, 'b').floors.set(3));
    // Setting the name checked it once: only reads are counted from here.
    counts.checks = 0;
    const see = place.reader();

    expect(
      [see(first), see(second), see(third), see(first)].map((shown) => shown.name),
    ).toStrictEqual(['Hall', 'Hall', 'Hall', 'Hall']);
    expect(counts).toStrictEqual({ checks: 1, resolves: 1 });

    // Another reader shares what was checked, and so does a read of the part on its own.
    place.reader()(third);
    place.read(second);

    expect(counts).toStrictEqual({ checks: 1, resolves: 1 });
  });

  it.each([
    [[true], true],
    [[false], false],
    [[true, true], true],
    [[true, false], true],
    [[false, true], true],
    [[false, false], false],
    [[false, false, true], true],
  ] as const)('`addWins` of %j is %j', (written, expected) => {
    expect(shared.addWins(written)).toBe(expected);
  });

  it.each([
    [[true], true],
    [[false], false],
    [[true, true], true],
    [[true, false], false],
    [[false, true], false],
    [[false, false], false],
    [[true, true, false], false],
  ] as const)('`removeWins` of %j is %j', (written, expected) => {
    expect(shared.removeWins(written)).toBe(expected);
  });

  it('resolves true and false written at once as `addWins` and `removeWins` say', () => {
    const adding = shared.boolean().resolve(shared.addWins);
    const removing = shared.boolean().resolve(shared.removeWins);
    const [yesLast] = raced(shared.boolean(), true, false);
    const [noLast] = raced(shared.boolean(), false, true);

    expect([adding.read(yesLast), adding.read(noLast)]).toStrictEqual([true, true]);
    expect([removing.read(yesLast), removing.read(noLast)]).toStrictEqual([false, false]);
  });
});
