import { assert, describe, expect, expectTypeOf, it } from 'vitest';

import { record } from './copy';
import { type Primitive, type SharedCopy, emptyCopy, shared } from './sharedDocument';

// A number, read here as a whole document. value.test.ts has what every value part does.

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

/** Whether `part` lets a phone set `value`, and what it shows of one a hostile phone stored. */
function taking<T>(part: Primitive<T>, value: T) {
  return { set: part.on(emptyCopy(), 'a').set(value) !== null, shown: part.read(storing(value)) };
}

const TAKEN = { set: true };
const REFUSED = { set: false, shown: undefined };

const today = Temporal.PlainDate.from('2026-12-23');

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

  it('is refused as a member of a set when it isn’t a number, which the set alone would store', () => {
    const counts = shared.set(shared.number());
    const act = counts.on(emptyCopy(), 'a');

    expect([
      act.add(Number.NaN),
      act.add(Number.POSITIVE_INFINITY),
      act.remove(Number.NaN),
    ]).toStrictEqual([null, null, null]);
  });
});
