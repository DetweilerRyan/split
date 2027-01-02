import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { problems } from './check-internal-folders.ts';

/** A folder's name: names that start alike, and one that only looks like `internal`. */
const name = fc.constantFrom('deck', 'deck-strip', 'dec', 'internals', 'ui');

/** The folders below another, given as the path to put after it: none, or some of them. */
const below = fc.array(name, { maxLength: 2 }).map((names) => names.map((each) => `${each}/`));

/**
 * A folder that holds an `internal/` one, which may itself be in an outer `internal/` folder, and a
 * file somewhere in it.
 */
const held = fc
  .record({
    outer: fc.constantFrom('src/', 'src/components/', 'src/carousel/internal/'),
    holder: name,
    deeper: below,
  })
  .map(({ outer, holder, deeper }) => ({
    outer,
    holder,
    file: `${outer}${holder}/internal/${deeper.join('')}card.ts`,
  }));

describe('problems, whatever the folders are called', () => {
  it('fails exactly the importers outside the folder that holds the internal/ folder', () => {
    fc.assert(
      fc.property(
        held,
        fc.array(below, { maxLength: 3 }),
        fc.array(fc.record({ folder: name, deeper: below }), { maxLength: 3 }),
        ({ outer, holder, file }, within, others) => {
          const inside = within.map((deeper) => `${outer}${holder}/${deeper.join('')}a.ts`);
          // Each is beside the holder, in `app/` under the same name, or right above it.
          const outside = [
            `app/${holder}/a.ts`,
            `${outer}a.ts`,
            ...others
              .map(({ folder, deeper }) => ({
                folder: folder === holder ? `${folder}-too` : folder,
                deeper,
              }))
              .map(({ folder, deeper }) => `${outer}${folder}/${deeper.join('')}a.ts`),
          ];

          const found = problems([{ file, importers: [...inside, ...outside] }]);

          expect(found.map((problem) => problem.split(' imports ')[0])).toStrictEqual(outside);
        },
      ),
    );
  });
});
