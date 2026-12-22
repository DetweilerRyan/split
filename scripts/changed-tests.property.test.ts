import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { holding } from './changed-tests.testing.ts';
import { type Files, type Suite, testsFor } from './changed-tests.ts';
import { MOTION } from './motion-tests.ts';
import { STORIES } from './story-tests.ts';

const FOLDERS = ['app/cafe', 'src/components/ui', 'src/utils'] as const;
const NAMES = ['Menu', 'Row'] as const;
const KINDS = [
  '.ts',
  '.testing.ts',
  '.motion.browser.test.ts',
  '.slow.motion.browser.test.ts',
  '.stories.tsx',
] as const;

/** Every file a generated repository can hold, none of them a shared one. */
const FILES = FOLDERS.flatMap((folder) =>
  NAMES.flatMap((name) => KINDS.map((kind) => `${folder}/${name}${kind}`)),
);

/** A repository holding some of `FILES`, which import each other at random, in loops too. */
const repositories = fc
  .subarray(FILES)
  .chain((held) =>
    fc.tuple(
      ...held.map((file) =>
        fc.tuple(fc.constant(file), fc.subarray(held, { maxLength: Math.min(2, held.length) })),
      ),
    ),
  )
  .map((imports) => holding(Object.fromEntries(imports)));

/** The tests `testsFor` chooses of `suite` for `changed`, which holds no shared file. */
function chosen(suite: Suite, changed: readonly string[], files: Files) {
  const choice = testsFor(suite, changed, files);
  return choice.kind === 'some' ? choice.tests : ['every one'];
}

describe.each([
  ['motion tests', MOTION],
  ['stories', STORIES],
])('testsFor, of the %s', (_, suite) => {
  // A changed file the repository doesn't hold is a deleted one.
  it('chooses, for files edited and deleted together, what each chooses alone', () => {
    fc.assert(
      fc.property(repositories, fc.subarray(FILES), (files, changed) => {
        const alone = changed.flatMap((file) => chosen(suite, [file], files));

        expect(chosen(suite, changed, files)).toStrictEqual([...new Set(alone)].toSorted());
      }),
    );
  });
});
