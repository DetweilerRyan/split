// A Vitest setup file for mutation testing of the Stop hook (vitest.mutation.config.ts). The hook
// deletes old folders from the system's temporary folder and runs git where it's told, so a mutant
// can delete anything there, or run git in the checkout Stryker's copy is inside. This keeps both
// in a temporary folder of each test file's own.

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { afterAll } from 'vitest';

// Named as the hook's own folders are, so a later hook deletes one a killed run left.
const folder = mkdtempSync(join(tmpdir(), 'splitsmart-stop-hook-mutation-'));
for (const name of ['TMPDIR', 'TMP', 'TEMP']) process.env[name] = folder;
// Git looks for no repository above Stryker's copy of this one.
process.env.GIT_CEILING_DIRECTORIES = dirname(process.cwd());

afterAll(() => rmSync(folder, { force: true, recursive: true }));
