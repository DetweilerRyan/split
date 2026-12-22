import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { motionTestsFor } from './motion-tests.ts';
import { repository } from './stop-hook/select.testing.ts';

const FOLDERS = ['app/cafe', 'app/cafe/_menu', 'app/cafe/_menu/_row', 'src/ui'] as const;
const NAMES = ['Menu', 'Row'] as const;
const KINDS = [
  '.ts',
  '.testing.ts',
  '.motion.testing.ts',
  '.motion.browser.test.ts',
  '.browser.test.ts',
  '.stories.tsx',
] as const;

/** Every file a generated repository can hold: each kind of file of a module, in nearby folders. */
const FILES = FOLDERS.flatMap((folder) =>
  NAMES.flatMap((name) => KINDS.map((kind) => `${folder}/${name}${kind}`)),
);
const files = fc.subarray(FILES);

/** The tests chosen for `changed` in a repository holding `held`, with `imports` between them. */
function chosen(
  changed: readonly string[],
  held: readonly string[],
  imports: Readonly<Record<string, readonly string[]>>,
) {
  const choice = motionTestsFor(changed, repository(held, imports));
  return choice.kind === 'some' ? choice.tests : [];
}

describe('motionTestsFor', () => {
  // A changed file not held is a deleted one. Imports may loop, and cross folders and kinds.
  it('runs, for changes together, just what each runs alone', () => {
    fc.assert(
      fc.property(
        files,
        files,
        fc.dictionary(fc.constantFrom(...FILES), files),
        (changed, held, all) => {
          const imports = Object.fromEntries(
            Object.entries(all).filter(([importer]) => held.includes(importer)),
          );
          const alone = changed.flatMap((file) => chosen([file], held, imports));

          expect(chosen(changed, held, imports)).toStrictEqual([...new Set(alone)].toSorted());
        },
      ),
    );
  });
});
