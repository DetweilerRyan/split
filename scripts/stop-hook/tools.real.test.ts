import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';

import { describe, expect, it, onTestFinished } from 'vitest';

import * as changes from './changes.ts';
import { tools } from './tools.ts';

/** A folder holding `files`, deleted after the test. */
function folder(files: Readonly<Record<string, string>> = {}) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'splitsmart-stop-hook-test-')));
  onTestFinished(() => rmSync(root, { force: true, recursive: true }));
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  }
  return root;
}

// The modules' own tests cover each tool; these check that a stop is given the real ones.
describe('tools', { timeout: 60_000 }, () => {
  it('looks up the repository’s files, their importers and which oxCrap config scores them', () => {
    const root = folder({
      '.oxcraprc.json': '{ "files": ["src/*.ts"] }',
      'src/list.testing.ts': 'export const listed = 1;\n',
      'src/Table.test.ts': "import { listed } from './list.testing.ts';\n",
    });
    const lookup = tools.lookup(root);

    expect(lookup.exists('src/Table.test.ts')).toBe(true);
    expect(lookup.exists('src/gone.ts')).toBe(false);
    expect(lookup.filesIn('src').toSorted()).toStrictEqual(['Table.test.ts', 'list.testing.ts']);
    expect(lookup.filesIn('gone')).toStrictEqual([]);
    expect(lookup.importersOf('src/list.testing.ts')).toStrictEqual(['src/Table.test.ts']);
    expect(lookup.scoredBy('src/grade.ts')).toBe('app');
  });

  it('runs an npm script quietly in the repository', () => {
    const root = folder();
    const bin = folder({
      npm: '#!/usr/bin/env node\nconsole.log(JSON.stringify([process.cwd(), ...process.argv.slice(2)]));\n',
    });
    chmodSync(join(bin, 'npm'), 0o755);
    const before = process.env.PATH ?? '';
    process.env.PATH = `${bin}${delimiter}${before}`;
    try {
      expect(JSON.parse(tools.npm(root, 'lint').stdout)).toStrictEqual([
        root,
        'run',
        'lint',
        '--silent',
      ]);
    } finally {
      process.env.PATH = before;
    }
  });

  it('reads the JSON in a file, or nothing without one', () => {
    const root = folder({ 'report.json': '{ "ran": "été" }' });

    expect(tools.readJson(join(root, 'report.json'))).toStrictEqual({ ran: 'été' });
    expect(tools.readJson(join(root, 'gone.json'))).toBeUndefined();
  });

  it('deletes a folder with what’s in it, and gives a file’s real path', () => {
    const root = folder({ 'work/unit/report.json': '{}', 'src/grade.ts': '' });
    symlinkSync('src', join(root, 'link'));

    tools.remove(join(root, 'work'));
    tools.remove(join(root, 'work'));

    expect(existsSync(join(root, 'work'))).toBe(false);
    expect(tools.realpath(join(root, 'link/grade.ts'))).toBe(join(root, 'src/grade.ts'));
  });

  it('records with changes.ts’s own functions', () => {
    const { atStop, formatted, passed, gated, finished, wasGated } = changes;

    expect(tools.changes).toStrictEqual({ atStop, formatted, passed, gated, finished, wasGated });
  });
});
