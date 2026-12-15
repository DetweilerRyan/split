import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { afterAll, describe, expect, it } from 'vitest';

import { checkExamples } from './example-tests.ts';

const scratch = mkdtempSync(join(tmpdir(), 'example-tests-'));
afterAll(() => rmSync(scratch, { recursive: true, force: true }));

/** A throwaway repository root holding `files`, each empty. */
function project(files: readonly string[]) {
  const root = mkdtempSync(join(scratch, 'root-'));
  for (const file of files) {
    mkdirSync(join(root, dirname(file)), { recursive: true });
    writeFileSync(join(root, file), '');
  }
  return root;
}

/** Runs the check with a fake Vitest that gives `statuses` in turn, and records what happened. */
function check(args: readonly string[], root: string, statuses: readonly number[] = []) {
  const runs: (readonly string[])[] = [];
  const stdout: string[] = [];
  const stderr: string[] = [];
  const status = checkExamples(
    args,
    root,
    (vitestArgs) => {
      runs.push(vitestArgs);
      return statuses[runs.length - 1] ?? 0;
    },
    { log: (line) => stdout.push(line), error: (line) => stderr.push(line) },
  );
  return { status, runs, stdout, stderr };
}

describe('checkExamples', () => {
  it("runs a component's example and browser tests, with a topic of its own or not", () => {
    const root = project([
      'app/Dialog.tsx',
      'app/Dialog.test.tsx',
      'app/Dialog.browser.test.tsx',
      'app/Dialog.escape.browser.test.tsx',
    ]);
    expect(check(['app/Dialog.tsx'], root)).toEqual({
      status: 0,
      runs: [
        [
          'run',
          'app/Dialog.test.tsx',
          'app/Dialog.browser.test.tsx',
          'app/Dialog.escape.browser.test.tsx',
          '--coverage.enabled=false',
        ],
      ],
      stdout: ['Every example test of app/Dialog.tsx passed.'],
      stderr: [],
    });
  });

  it("runs an app module's example tests, and not its property tests, in one run", () => {
    const root = project([
      'src/grade.ts',
      'src/grade.test.ts',
      'src/grade.real.test.ts',
      'src/grade.property.test.ts',
    ]);
    expect(check(['src/grade.ts'], root)).toEqual({
      status: 0,
      runs: [['run', 'src/grade.test.ts', 'src/grade.real.test.ts', '--coverage.enabled=false']],
      stdout: ['Every example test of src/grade.ts passed.'],
      stderr: [],
    });
  });

  it("runs a tooling module's real tests under their own config, and fails when either run does", () => {
    const root = project([
      'scripts/grade.ts',
      'scripts/grade.test.ts',
      'scripts/grade.real.test.ts',
    ]);
    expect(check([join(root, 'scripts/grade.ts')], root, [0, 1])).toEqual({
      status: 1,
      runs: [
        [
          'run',
          'scripts/grade.test.ts',
          '--coverage.enabled=false',
          '-c',
          'vitest.tooling.config.ts',
        ],
        [
          'run',
          'scripts/grade.real.test.ts',
          '--coverage.enabled=false',
          '-c',
          'vitest.tooling-real.config.ts',
        ],
      ],
      stdout: [],
      stderr: ['An example test of scripts/grade.ts failed.'],
    });
  });

  it('passes, saying so, a module with no example tests', () => {
    const root = project(['src/grade.ts', 'src/grade.property.test.ts']);
    expect(check(['src/grade.ts'], root)).toEqual({
      status: 0,
      runs: [],
      stdout: ['src/grade.ts has no example tests, so none can fail.'],
      stderr: [],
    });
  });

  it.each([
    [[], 'Give one module path.'],
    [['src/grade.ts', 'src/other.ts'], 'Give one module path.'],
    [['../grade.ts'], '../grade.ts is outside the repository.'],
    [['e2e/grade.ts'], "e2e/grade.ts isn't in src/, app/ or scripts/, whose tests this can run."],
    [
      ['src/grade.test.ts'],
      "src/grade.test.ts isn't a module: give a .ts or .tsx file that isn't a test.",
    ],
    [['src/grade.md'], "src/grade.md isn't a module: give a .ts or .tsx file that isn't a test."],
    [['src/missing.ts'], "src/missing.ts doesn't exist."],
  ])('refuses %j with exit status 2: %s', (args, message) => {
    const root = project(['src/grade.ts', 'src/grade.test.ts']);
    expect(check(args, root)).toEqual({ status: 2, runs: [], stdout: [], stderr: [message] });
  });
});
