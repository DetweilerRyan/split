// What the tests of changed-tests.ts and its suites share: a repository in memory, as its `Files`
// reads one, and throwaway repositories on disk to run a suite's program in.

import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';

import { expect, onTestFinished } from 'vitest';

import type { Files } from './changed-tests.ts';
import { repository } from './stop-hook/select.testing.ts';

/** A repository where each file in `imports` imports the files it lists, loops included. */
export function holding(imports: Readonly<Record<string, readonly string[]>>): Files {
  const files = Object.keys(imports);
  return {
    ...repository(files),
    listed: files,
    loadedBy: (file) => {
      const loaded = new Set([file]);
      // A set's loop also visits what's added to it on the way.
      for (const each of loaded) for (const next of imports[each] ?? []) loaded.add(next);
      return [...loaded];
    },
  };
}

/** `files` once `deleted` is gone, which nothing loads any more. */
export function afterDeleting(deleted: string, { loadedBy, ...files }: Files): Files {
  return { ...files, loadedBy: (file) => loadedBy(file).filter((each) => each !== deleted) };
}

// Who git commits as, since a CI runner has nobody.
const AS_TEST = ['-c', 'user.name=Test', '-c', 'user.email=test@example.com'];

// GitHub makes some programs colour what they print, which would split the text the tests read.
const UNCOLOURED = { ...process.env, FORCE_COLOR: '0', NO_COLOR: '1' };

/** Runs git in `cwd`, and throws when it fails. */
export function git(cwd: string, ...args: readonly string[]): void {
  const result = spawnSync('git', [...AS_TEST, ...args], { cwd, encoding: 'utf8' });
  if (result.status !== 0) throw new Error(result.stderr);
}

/** Writes each file in `files`, by its path from `cwd`. */
export function write(cwd: string, files: Readonly<Record<string, string>>): void {
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(dirname(join(cwd, file)), { recursive: true });
    writeFileSync(join(cwd, file), text);
  }
}

export function commit(cwd: string, message: string): void {
  git(cwd, 'add', '--all');
  git(cwd, 'commit', '--quiet', '--allow-empty', '-m', message);
}

/** A package-lock.json's text, with each package in `versions` installed. */
export function lockfile(versions: Readonly<Record<string, string>>): string {
  const packages: Record<string, { readonly version: string }> = {};
  for (const [name, version] of Object.entries(versions)) {
    packages[`node_modules/${name}`] = { version };
  }
  return JSON.stringify({ packages });
}

/**
 * A repository holding `files`, on a branch that has changed nothing since `main`. Its npm script
 * `script` prints its name and the arguments it's given, and fails when there's a file named
 * `tests-fail`.
 */
export function branched(script: string, files: Readonly<Record<string, string>>): string {
  const cwd = mkdtempSync(join(tmpdir(), 'splitsmart-changed-tests-test-'));
  onTestFinished(() => rmSync(cwd, { recursive: true }));
  git(cwd, 'init', '--quiet', '--initial-branch=main');
  write(cwd, {
    'package.json': JSON.stringify({ scripts: { [script]: `node record.cjs ${script}` } }),
    'record.cjs': `const [script, ...args] = process.argv.slice(2);
console.log(script, JSON.stringify(args));
process.exitCode = require('node:fs').existsSync('tests-fail') ? 3 : 0;`,
    ...files,
  });
  commit(cwd, 'base');
  git(cwd, 'checkout', '--quiet', '-b', 'branch');
  return cwd;
}

/**
 * Runs `program` in `cwd`, and gives its exit status and what it and its npm script printed. The
 * programs in the folder `fakes`, if any, stand in for the machine's of the same names.
 */
export function runIn(cwd: string, program: string, fakes?: string) {
  const { status, stdout, stderr } = spawnSync(process.execPath, [program], {
    cwd,
    encoding: 'utf8',
    env: {
      ...UNCOLOURED,
      PATH: [...(fakes === undefined ? [] : [fakes]), process.env.PATH].join(delimiter),
    },
  });
  return { status, stdout, stderr };
}

/**
 * The test files this repository's npm script `script` would run, by project. It lists them, and
 * runs none.
 */
export function filesRunBy(script: string): ReadonlyMap<string, readonly string[]> {
  const listed = spawnSync(
    'sh',
    ['-c', script.replaceAll('vitest run', 'vitest list --filesOnly')],
    {
      encoding: 'utf8',
      env: {
        ...UNCOLOURED,
        PATH: [resolve('node_modules/.bin'), process.env.PATH].join(delimiter),
      },
    },
  );
  expect(listed.status, listed.stdout + listed.stderr).toBe(0);
  const files = new Map<string, readonly string[]>();
  for (const [, project = '', file = ''] of listed.stdout.matchAll(/^\[(.+?)\] (.+)$/gm)) {
    files.set(project, [...(files.get(project) ?? []), file]);
  }
  return files;
}
