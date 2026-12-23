import { assert, describe, expect, expectTypeOf, it } from 'vitest';

import { type SharedCopy, emptyCopy, shared } from './sharedDocument';

// Anything a document can hold, read here as a whole document. value.test.ts has what every value
// part does.

/** The copy an action made, which mustn't have refused. */
function made(copy: SharedCopy | null): SharedCopy {
  assert(copy !== null, 'The action refused.');
  return copy;
}

const today = Temporal.PlainDate.from('2026-12-23');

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
