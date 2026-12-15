import { createRequire } from 'node:module';
import { matchesGlob } from 'node:path';

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { literalGlob, unglobbable } from './property-only-mutants.ts';

// literalGlob's glob goes to two readers: Stryker's `mutate`, read by minimatch, which Node's
// `path.matchesGlob` vendors, and Vitest's `include`, read by picomatch. picomatch is loaded as
// Vitest itself resolves it, so the test checks the copy Vitest uses, with no dependency of its
// own (docs/engineering/dependencies.md).
const picomatch = createRequire(createRequire(import.meta.url).resolve('vitest/package.json'))(
  'picomatch',
) as { readonly isMatch: (path: string, glob: string) => boolean };

/** Every character a glob reader treats as special, and plain ones around them. */
const character = fc.constantFrom(...'ab.-_[](){}*?!+@,|$^ ');

/** A folder's name: any mix of those characters, but not `.` or `..`, which name no folder. */
const folder = fc
  .array(character, { minLength: 1, maxLength: 6 })
  .map((characters) => characters.join(''))
  .map((name) => (name === '.' || name === '..' ? `${name}a` : name));

/**
 * Folders shaped as the readers' special forms: Next's dynamic and group folders, extglobs, and
 * braces, in one folder or across two, around a comma, as `{a/b,c}` or `{a}b,c}`.
 */
const shaped = fc.constantFrom(
  '[room]',
  '[[...slug]]',
  '(group)',
  '@(x)',
  '!(z)',
  '+(y)',
  '*(w)',
  '?(v)',
  '(a|b)',
  '{a',
  'b,c}',
  '{}',
  ',',
  '}',
  '{',
  'a,b',
  '{1..3}',
  '{x}',
  '{a}b,c}',
);

/**
 * A module's path from the root, as the script is given it: under `app/`, `src/` or `scripts/`,
 * through folders whose names mix glob characters, and folders in the readers' special forms.
 */
const modulePath = fc
  .tuple(
    fc.constantFrom('app', 'src', 'scripts'),
    fc.array(fc.oneof(folder, shaped), { minLength: 1, maxLength: 4 }),
  )
  .map(([top, folders]) => [top, ...folders, 'm.ts'].join('/'));

describe('literalGlob', () => {
  it('gives a glob that minimatch and picomatch both match to the path, unless the path is refused', () => {
    fc.assert(
      fc.property(modulePath, (path) => {
        const glob = literalGlob(path);

        expect(
          unglobbable(path) || (matchesGlob(path, glob) && picomatch.isMatch(path, glob)),
        ).toBe(true);
      }),
    );
  });

  it('gives a glob that matches no path one character away, at any glob character', () => {
    fc.assert(
      fc.property(modulePath, fc.nat(), (path, at) => {
        const special = [...path.matchAll(/[[\]*?(){}|+]/g)].map((match) => match.index);
        const index = special.length === 0 ? path.length - 4 : (special[at % special.length] ?? 0);
        const other = `${path.slice(0, index)}x${path.slice(index + 1)}`;
        const glob = literalGlob(path);

        expect(
          unglobbable(path) || (!matchesGlob(other, glob) && !picomatch.isMatch(other, glob)),
        ).toBe(true);
      }),
    );
  });
});
