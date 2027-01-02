// Which files import a file, from rev-dep, for the checks of who may import what. rev-dep resolves
// each import, through `@/` aliases and relative paths, type-only, re-exported and dynamic ones too.
// Node runs this as TypeScript by stripping the types, so use only syntax that erases.

import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const revDep = fileURLToPath(new URL('../node_modules/.bin/rev-dep', import.meta.url));

/** A file, and the files that import it, by path from the repository root. */
export type Use = { readonly file: string; readonly importers: readonly string[] };

/**
 * Each of `files` with the files that import it, asked from the repository root, or rev-dep's error
 * when it can't say.
 */
export function usesOf(
  files: readonly string[],
): { readonly uses: readonly Use[] } | { readonly error: string } {
  const uses: Use[] = [];
  for (const file of files) {
    const found = importersOf(file);
    if ('error' in found) {
      return { error: `rev-dep couldn't list the importers of ${file}:\n${found.error}` };
    }
    uses.push({ file, importers: found.importers });
  }
  return { uses };
}

/** The files that import `file`, from rev-dep, or its error when it can't say. */
function importersOf(
  file: string,
): { readonly importers: readonly string[] } | { readonly error: string } {
  const result = spawnSync(revDep, ['imported-by', '--file', file], {
    encoding: 'utf8',
    env: { ...process.env, NO_COLOR: '1' },
  });
  if (result.status !== 0) {
    const output = `${result.stdout}${result.stderr}`.trim();
    return {
      error: output !== '' ? output : `rev-dep exited with ${result.status ?? result.signal}.`,
    };
  }
  return {
    importers: result.stdout
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean),
  };
}
