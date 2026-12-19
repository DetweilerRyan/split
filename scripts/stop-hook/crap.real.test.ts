import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it, onTestFinished } from 'vitest';

import { oxcrap, scoredIn } from './crap.ts';

/** A new, empty folder, deleted after the test. */
function folder() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'splitsmart-stop-hook-test-')));
  onTestFinished(() => rmSync(root, { recursive: true }));
  return root;
}

describe('scoredIn', () => {
  it('reads both of oxCrap’s configs from the repository, and scores nothing for one that’s missing', () => {
    const root = folder();
    writeFileSync(join(root, '.oxcraprc.json'), '{ "files": ["lib/*.ts"] }');
    const files = ['lib/grade.ts', 'src/grade.ts', 'scripts/oxcrap/check.ts'];

    expect(files.map(scoredIn(root))).toStrictEqual(['app', undefined, undefined]);

    mkdirSync(join(root, 'scripts/oxcrap'), { recursive: true });
    writeFileSync(join(root, 'scripts/oxcrap/.oxcraprc.json'), '{ "files": ["*.ts"] }');
    expect(files.map(scoredIn(root))).toStrictEqual(['app', undefined, 'tooling']);
  });
});

describe('oxcrap', () => {
  it('runs the script its arguments name in the repository, on the Node running the hook', () => {
    const root = folder();
    writeFileSync(
      join(root, 'tool.cjs'),
      'console.log(JSON.stringify([process.execPath, process.cwd(), ...process.argv.slice(2)]));',
    );

    const result = oxcrap(root, ['tool.cjs', '--coverage', 'a b.json']);

    expect(result.status).toBe(0);
    expect(JSON.parse(result.stdout)).toStrictEqual([
      process.execPath,
      root,
      '--coverage',
      'a b.json',
    ]);
  });
});
