import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { namePattern } from './test-name.ts';

/** A title without the ` > ` between titles, which would make two of it. */
const title = fc.string({ minLength: 1 }).map((text) => text.replaceAll('>', '-'));
/** A test's full name as its titles, and how many of its last ones the name given has. */
const named = fc
  .array(title, { minLength: 1, maxLength: 4 })
  .chain((titles) =>
    fc.record({ titles: fc.constant(titles), given: fc.integer({ min: 1, max: titles.length }) }),
  );

function fits(name: string, titles: readonly string[]) {
  return new RegExp(namePattern(name)).test(titles.join(' > '));
}

describe('namePattern', () => {
  it('fits a test by its last titles, however many, and whatever characters they hold', () => {
    fc.assert(
      fc.property(named, ({ titles, given }) => {
        expect(fits(titles.slice(-given).join(' > '), titles)).toBe(true);
      }),
    );
  });

  it('fits no test whose titles only hold the name, with more before or after it', () => {
    fc.assert(
      fc.property(named, title, ({ titles, given }, more) => {
        const name = titles.slice(-given).join(' > ');
        const first = titles.length - given;
        const longerFirst = titles.map((text, index) => (index === first ? more + text : text));
        expect(fits(name, [...titles.slice(0, -1), `${titles.at(-1)}${more}`])).toBe(false);
        expect(fits(name, longerFirst)).toBe(false);
        expect(fits(name, [...titles, `${more}${titles.at(-1)}`])).toBe(false);
      }),
    );
  });
});
