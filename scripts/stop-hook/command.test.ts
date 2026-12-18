import { describe, expect, it } from 'vitest';

import { chunks } from './command.ts';

describe('chunks', () => {
  it('keeps paths in order, in batches whose paths and a space each fit the length', () => {
    expect(chunks(['aaa', 'bb', 'c', 'dddd'], 7)).toStrictEqual([
      ['aaa', 'bb'],
      ['c', 'dddd'],
    ]);
    expect(chunks(['aaa', 'bbb'], 8)).toStrictEqual([['aaa', 'bbb']]);
  });

  it('gives a path longer than the length a batch of its own, and none for no path', () => {
    expect(chunks(['a', 'longer', 'b'], 4)).toStrictEqual([['a'], ['longer'], ['b']]);
    expect(chunks([], 4)).toStrictEqual([]);
  });
});
