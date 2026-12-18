// A repository in memory, as select.ts's `Lookup` reads one, for the tests of select.ts and run.ts.

import { posix } from 'node:path';

import type { Lookup } from './select.ts';

/**
 * A repository holding `files`, where each file in `imports` imports the files it lists. oxCrap's
 * app config scores the app's code but its tests, stories and helpers; its own config scores
 * scripts/oxcrap/ but its tests.
 */
export function repository(
  files: readonly string[],
  imports: Readonly<Record<string, readonly string[]>> = {},
): Lookup {
  return {
    exists: (file) => files.includes(file),
    filesIn: (folder) =>
      files.filter((file) => posix.dirname(file) === folder).map((file) => posix.basename(file)),
    importersOf: (file) =>
      Object.entries(imports)
        .filter(([, imported]) => imported.includes(file))
        .map(([importer]) => importer),
    scoredBy: (file) => {
      if (/\.(test|stories|testing)\./.test(file)) return undefined;
      if (/^(src|app)\/.*\.tsx?$/.test(file)) return 'app';
      return file.startsWith('scripts/oxcrap/') ? 'tooling' : undefined;
    },
  };
}
