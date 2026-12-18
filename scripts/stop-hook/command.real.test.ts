import { mkdirSync, mkdtempSync, readdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it, onTestFinished } from 'vitest';

import { OWN_FOLDER_MS, pruneOwnFolders } from './command.ts';

describe('pruneOwnFolders', () => {
  it('deletes only the hook’s own folders older than a day, by their prefix', () => {
    // A folder standing in for the system's temporary folder.
    const temporary = mkdtempSync(join(tmpdir(), 'prune-test-'));
    onTestFinished(() => rmSync(temporary, { recursive: true }));
    for (const name of ['splitsmart-stop-hook-old', 'splitsmart-stop-hook-new', 'other-old']) {
      mkdirSync(join(temporary, name));
      writeFileSync(join(temporary, name, 'index'), '');
    }
    // A file, which the prefix matches too.
    writeFileSync(join(temporary, 'splitsmart-stop-hook-file'), '');
    // A fixed time, after which the folders are dated.
    const now = 1_000 * OWN_FOLDER_MS;
    const old = (now - OWN_FOLDER_MS - 60_000) / 1000;
    const recent = (now - OWN_FOLDER_MS + 60_000) / 1000;
    for (const name of ['splitsmart-stop-hook-old', 'other-old', 'splitsmart-stop-hook-file']) {
      utimesSync(join(temporary, name), old, old);
    }
    utimesSync(join(temporary, 'splitsmart-stop-hook-new'), recent, recent);

    pruneOwnFolders(now, temporary);

    expect(readdirSync(temporary).toSorted()).toStrictEqual([
      'other-old',
      'splitsmart-stop-hook-new',
    ]);
  });
});
