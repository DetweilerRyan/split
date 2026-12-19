import { describe, expect, it } from 'vitest';

import { createShortId, shortIdPattern } from './shortId';

describe('createShortId', () => {
  it('reads each two random bytes as a letter or digit', () => {
    expect(createShortId((count) => new Uint8Array(count))).toBe('AAAAAAAAAAAA');
    // 0 and 1, 2 and 3, and so on: 1, 515, 1,029 and more, divided by 62, leave 1, 19, 37 and so on.
    expect(createShortId((count) => Uint8Array.from({ length: count }, (_, n) => n))).toBe(
      'BTl3LdvDVn5N',
    );
  });

  it('refuses fewer random bytes than it needs, which would make a weak id', () => {
    expect(() => createShortId(() => new Uint8Array(23))).toThrow(
      'A short id needs 24 random bytes, not 23.',
    );
  });

  it('makes ids that differ, and use every letter and digit', () => {
    const ids = Array.from({ length: 2_000 }, () =>
      createShortId((count) => crypto.getRandomValues(new Uint8Array(count))),
    );

    expect(ids.every((id) => shortIdPattern.test(id))).toBe(true);
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(ids.join('')).size).toBe(62);
  });
});
