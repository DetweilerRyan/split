import { assert, describe, expect, expectTypeOf, it } from 'vitest';

import { record } from './copy';
import { type SharedCopy, emptyCopy, shared } from './sharedDocument';

// True or false, read here as a whole document. value.test.ts has what every value part does.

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
