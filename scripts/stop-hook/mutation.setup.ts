// A Vitest setup file for running the Stop hook's tests on a mutant of it, Stryker's or one made by
// hand (vitest.mutation.config.ts). The hook deletes old folders from the system's temporary folder
// and runs git where it's told, so a mutant can delete anything there, or change the index of the
// repository the tests run in. This keeps both in a temporary folder of each test file's own.

import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { isMainThread } from 'node:worker_threads';

import { afterAll } from 'vitest';

const root = process.cwd();
// Named as the hook's own folders are, so a later hook deletes one a killed run left.
const folder = mkdtempSync(join(tmpdir(), 'splitsmart-stop-hook-mutation-'));
for (const name of ['TMPDIR', 'TMP', 'TEMP']) process.env[name] = folder;
// Git looks for no repository above either folder a mutant that drops `cwd` can run it in.
process.env.GIT_CEILING_DIRECTORIES = [root, folder].map((path) => dirname(path)).join(delimiter);

// A program a mutant starts with no `cwd` runs in this process's. `npm run test:examples` runs in
// the checkout, whose own `.git` no ceiling hides, so the tests move out of it. Stryker runs them in
// a worker thread, which can't move, but in a copy with no `.git`.
if (isMainThread) {
  process.chdir(folder);
} else if (existsSync(join(root, '.git'))) {
  throw new Error(`A mutant could change the git repository in ${root}: run this in a process.`);
}

afterAll(() => {
  if (isMainThread) process.chdir(root);
  rmSync(folder, { force: true, recursive: true });
});
