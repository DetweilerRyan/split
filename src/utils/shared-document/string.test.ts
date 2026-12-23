import { assert, describe, expect, expectTypeOf, it } from 'vitest';

import { record } from './copy';
import { type Primitive, type SharedCopy, emptyCopy, shared } from './sharedDocument';

// Text, read here as a whole document: a part knows nothing of where it sits, so one at the top
// reads as one anywhere does. value.test.ts has what every value part does.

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
