import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  realpathSync,
  rmSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it, onTestFinished } from 'vitest';

import { command, OWN_FOLDER_MS, pruneOwnFolders } from './command.ts';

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

  it('keeps a folder exactly a day old, and skips one that’s gone when it looks, as another hook may have deleted it', () => {
    const temporary = mkdtempSync(join(tmpdir(), 'prune-test-'));
    onTestFinished(() => rmSync(temporary, { recursive: true }));
    const now = 1_000 * OWN_FOLDER_MS;
    mkdirSync(join(temporary, 'splitsmart-stop-hook-day'));
    utimesSync(
      join(temporary, 'splitsmart-stop-hook-day'),
      (now - OWN_FOLDER_MS) / 1000,
      (now - OWN_FOLDER_MS) / 1000,
    );
    // A link to nothing is listed, and then not there to read, as a folder deleted in between is.
    symlinkSync('nowhere', join(temporary, 'splitsmart-stop-hook-gone'));

    pruneOwnFolders(now, temporary);

    expect(readdirSync(temporary).toSorted()).toStrictEqual([
      'splitsmart-stop-hook-day',
      'splitsmart-stop-hook-gone',
    ]);
  });
});

describe('command', () => {
  it('runs a program in the folder it’s given, without colour, its environment over the hook’s own', () => {
    const cwd = realpathSync(tmpdir());
    const print =
      'const { FORCE_COLOR, NO_COLOR, EXTRA, PATH } = process.env; console.log(JSON.stringify([process.cwd(), process.argv.slice(1), FORCE_COLOR, NO_COLOR, EXTRA, PATH])); console.error("a warning"); process.exit(2);';

    const result = command(process.execPath, ['-e', print, '$HOME', 'a b'], cwd, { EXTRA: 'set' });

    const printed = JSON.stringify([cwd, ['$HOME', 'a b'], '0', '1', 'set', process.env.PATH]);
    expect(result).toStrictEqual({
      status: 2,
      stdout: `${printed}\n`,
      output: `${printed}\na warning`,
    });
  });

  it('says which program couldn’t start', () => {
    expect(() => command('no-such-program', [], tmpdir())).toThrow(/no-such-program/);
  });
});
