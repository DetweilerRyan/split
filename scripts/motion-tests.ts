#!/usr/bin/env node
// Runs the motion tests this branch's changes could affect, in both browsers: the changes since the
// merge base with origin/main, uncommitted ones included. With none to run, it says so and exits 0.
// docs/engineering/testing/motion-testing.md#running-them says when to run it; its sidecar says why
// it chooses as `motionTestsFor` does, and what that misses.
//
// Usage: npm run test:motion:changed
// Node runs this as TypeScript by stripping the types, so use only syntax that erases.

import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

import { z } from 'zod';

import { requireStarted } from './spawned.ts';
import { baseline, changedFiles, pathsIn, repositoryOf, workingTree } from './stop-hook/changes.ts';
import { command, spawned } from './stop-hook/command.ts';
import { isHelper, isMotionTest, type Lookup, namedAlike } from './stop-hook/select.ts';

/**
 * The files every motion test depends on. A change to one, or to a file it loads, runs them all.
 * tsconfig.json is one since rev-dep follows no `@/` import when it can't read it, and says nothing.
 * The scheduler is one since it times what motion tests check.
 */
export const SHARED = [
  'app/browser-tests.setup.ts',
  'app/index.css',
  'postcss.config.js',
  'src/utils/scheduler.ts',
  'tsconfig.json',
  'vitest.config.ts',
] as const;

const LOCKFILE = 'package-lock.json';

/**
 * The packages whose versions run every motion test: those that render the page and start its view
 * transitions, those that make its styles, and those that drive the browsers and set their versions.
 */
export const PACKAGES = [
  'babel-plugin-react-compiler',
  'react',
  'react-dom',
  '@tailwindcss/postcss',
  'tailwindcss',
  '@vitest/browser-playwright',
  'playwright',
  'vitest',
  'vitest-browser-react',
] as const;

/** What choosing asks of the repository's files, each named from its root with `/` separators. */
export type Files = Pick<Lookup, 'exists' | 'filesIn'> & {
  /** Every motion test there is. */
  readonly motionTests: readonly string[];
  /** The files a file loads, directly or through others, itself included. */
  readonly loadedBy: (file: string) => readonly string[];
};

/** Every motion test, since `because` changed, or only those in `tests`. */
export type Choice =
  | { readonly kind: 'all'; readonly because: string }
  | { readonly kind: 'some'; readonly tests: readonly string[] };

/** Whether a file is code from the folders whose changes choose no motion test. */
function choosesNone(file: string) {
  const inFolder = /^src\/(?:domain|services|sync|utils)\//.test(file);
  return inFolder && !isHelper(file) && !isMotionTest(file);
}

/** Whether a file is a module or a test helper: not a test, a story or a document. */
function isModule(file: string) {
  return /\.tsx?$/.test(file) && !/\.(?:test|stories)\.tsx?$/.test(file);
}

/**
 * The motion tests to run for the files in `changed`, deleted ones included: each that loads a
 * changed file, directly or through other files, whichever folders those are in. Two exceptions:
 *
 * - A change in `src/domain/`, `src/services/`, `src/sync/` or `src/utils/` chooses none, unless
 *   it's to a test helper: most motion tests load code from there, and it seldom moves anything.
 * - Nothing loads a deleted file, so one chooses the motion tests named for its module.
 *
 * A change to a file in `SHARED`, or to one it loads, runs every motion test.
 */
export function motionTestsFor(changed: readonly string[], files: Files): Choice {
  const shared = new Set(SHARED.flatMap((file) => files.loadedBy(file)));
  const because = changed.find((file) => shared.has(file));
  if (because !== undefined) return { kind: 'all', because };
  const choosing = changed.filter((file) => !choosesNone(file));
  const named = choosing
    .filter((file) => !files.exists(file) && isModule(file))
    .flatMap((file) => namedAlike(file, files));
  const tests = files.motionTests.filter((test) => {
    const loaded = new Set(files.loadedBy(test));
    return named.includes(test) || choosing.some((file) => loaded.has(file));
  });
  return { kind: 'some', tests: tests.toSorted() };
}

const lockfileSchema = z.object({
  packages: z.record(z.string(), z.object({ version: z.string().optional() })),
});

/** The version of each installed package `lockfile`, a package-lock.json's text, names. */
function versionsIn(lockfile: string) {
  const { packages } = lockfileSchema.parse(JSON.parse(lockfile));
  return (name: string) => packages[`node_modules/${name}`]?.version;
}

/** The first of `PACKAGES` whose version differs between two package-lock.json texts, or none. */
export function changedPackage(before: string, after: string): string | undefined {
  const [was, is] = [versionsIn(before), versionsIn(after)];
  return PACKAGES.find((name) => was(name) !== is(name));
}

/** The files of the repository at `root`, as rev-dep and git read them. */
function filesOf(root: string): Files {
  function exists(file: string) {
    return existsSync(join(root, file));
  }
  const revDep = createRequire(import.meta.url).resolve('rev-dep/bin.js');
  const listed = ['ls-files', '-z', '--cached', '--others', '--exclude-standard'];
  return {
    exists,
    filesIn: (folder) => (exists(folder) ? readdirSync(join(root, folder)) : []),
    motionTests: read('git', listed, root)
      .split('\0')
      // git also lists a file deleted but not committed.
      .filter((file) => isMotionTest(file) && exists(file)),
    loadedBy: (file) =>
      // rev-dep fails on a missing file.
      exists(file)
        ? pathsIn(read(process.execPath, [revDep, 'files', '--entry-point', file], root))
        : [file],
  };
}

/** What a program prints when run in `root`. It throws when the program fails. */
function read(program: string, args: readonly string[], root: string) {
  const { status, stdout, output } = command(program, args, root);
  if (status !== 0) throw new Error(`${program} ${args.join(' ')} failed: ${output}`);
  return stdout;
}

/** The motion tests that what changed in `root` since the tree `base` calls for. */
function choose(root: string, base: string): Choice {
  const changed = changedFiles(root, base, workingTree(root));
  if (changed.includes(LOCKFILE) && existsSync(join(root, LOCKFILE))) {
    const before = command('git', ['show', `${base}:${LOCKFILE}`], root);
    const moved =
      before.status === 0
        ? changedPackage(before.stdout, readFileSync(join(root, LOCKFILE), 'utf8'))
        : LOCKFILE;
    if (moved !== undefined) return { kind: 'all', because: moved };
  }
  return motionTestsFor(changed, filesOf(root));
}

/** Runs `npm run test:motion` in `root` on `tests`, or on every motion test when there are none. */
function runMotionTests(root: string, tests: readonly string[]) {
  const { file, args, shell } = spawned(
    'npm',
    ['run', 'test:motion', '--silent', '--', ...tests],
    process.platform,
  );
  const result = spawnSync(file, args, { cwd: root, shell, stdio: 'inherit' });
  requireStarted('npm', result.error);
  return result.status ?? 1;
}

/** Chooses the motion tests and runs them, and gives the exit status. */
function run() {
  const root = repositoryOf(process.cwd());
  const base = root === undefined ? undefined : baseline(root, undefined);
  if (root === undefined || base === undefined) {
    throw new Error("Couldn't find origin/main or main to compare with.");
  }
  const choice = choose(root, base.seen);
  if (choice.kind === 'all') {
    console.log(
      `Running every motion test, since this branch changes "${choice.because}", which they all use.`,
    );
    return runMotionTests(root, []);
  }
  if (choice.tests.length === 0) {
    console.log('Nothing this branch changes calls for a motion test.');
    return 0;
  }
  console.log(['Running the motion tests this branch could affect:', ...choice.tests].join('\n  '));
  return runMotionTests(root, choice.tests);
}

// Run when called as a program; a test only imports what it checks.
if (import.meta.main) process.exitCode = run();
