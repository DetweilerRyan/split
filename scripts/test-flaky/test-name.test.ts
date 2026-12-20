import { describe, expect, it } from 'vitest';

import { namePattern } from './test-name.ts';

describe('namePattern', () => {
  it.each([
    ['opens', 'opens', true],
    ['opens', 'Card > opens', true],
    ['Card > opens', 'Page > Card > opens', true],
    ['opens', 'Card > opens twice', false],
    ['opens', 'Card > reopens', false],
    ['opens', 'Card > opens > twice', false],
    ['Card > opens', 'Discard > Card > opens it', false],
    ['Card > opens', 'GiftCard > opens', false],
    ['costs $1.50 (a|b)', 'Card > costs $1.50 (a|b)', true],
    ['costs 1.50', 'Card > costs 1x50', false],
  ])('for "%s", fits "%s": %s', (name, fullName, fits) => {
    expect(new RegExp(namePattern(name)).test(fullName)).toBe(fits);
  });
});
