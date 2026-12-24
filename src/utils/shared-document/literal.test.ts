import { assert, describe, expect, expectTypeOf, it } from 'vitest';

import { record } from './copy';
import { type Primitive, type SharedCopy, emptyCopy, shared } from './sharedDocument';

// One of a few values, read here as a whole document. value.test.ts has what every value part
// does.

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
