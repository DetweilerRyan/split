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
import { join, posix } from 'node:path';

import { z } from 'zod';

import { requireStarted } from './spawned.ts';
import {
  baseline,
  changedFiles,
  importersOf,
  repositoryOf,
  workingTree,
} from './stop-hook/changes.ts';
import { command, spawned } from './stop-hook/command.ts';
import { isHelper, isMotionTest, type Lookup, namedAlike } from './stop-hook/select.ts';

/** The files every motion test runs under, so a change to one runs them all. */
export const SHARED = [
  'app/browser-tests.setup.ts',
  'app/index.css',
  'postcss.config.js',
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
export type Files = Pick<Lookup, 'exists' | 'filesIn' | 'importersOf'>;

/** Every motion test, with what they all depend on that changed, or only those in `tests`. */
export type Choice =
  | { readonly kind: 'all'; readonly because: string }
  | { readonly kind: 'some'; readonly tests: readonly string[] };

/** Whether a file is the app's code: not a test, a story or a test helper. */
function isCode(file: string) {
  return /^(?:app|src)\/.*\.tsx?$/.test(file) && !/\.(?:test|stories|testing)\.tsx?$/.test(file);
}

/** Whether one of two files is in the other's folder, or in a folder inside it. */
function near(one: string, other: string) {
  return one.startsWith(`${posix.dirname(other)}/`) || other.startsWith(`${posix.dirname(one)}/`);
}

/** Whether a change to `file` reaches `importer`, which imports it. */
function passesOn(file: string, importer: string) {
  if (isMotionTest(importer)) return true;
  return isHelper(file) ? isHelper(importer) : isCode(importer) && near(file, importer);
}

/** The files a change to `file` reaches in one step, as `motionTestsFor` says. */
function reachedFrom(file: string, files: Files): readonly string[] {
  if (!isCode(file) && !isHelper(file)) return [];
  return [
    ...namedAlike(file, files).filter((name) => isMotionTest(name) || isHelper(name)),
    // What imported a deleted file had to change too, so it's among the changed files itself.
    ...(files.exists(file)
      ? files.importersOf(file).filter((importer) => passesOn(file, importer))
      : []),
  ];
}

/**
 * The motion tests that cover the files in `changed`, deleted ones included. A changed motion test
 * is one. A changed module or test helper reaches:
 *
 * - the motion tests that import it, and those beside it, named for the same module;
 * - the motion tests that import one of that module's test helpers, directly or through another;
 * - what the modules that import it reach, when they're in its folder, or in one above or below it.
 *
 * So a component's parts run its motion tests, and code used from across the app runs few or none.
 * When a change reaches a file in `SHARED`, every motion test runs.
 */
export function motionTestsFor(changed: readonly string[], files: Files): Choice {
  const reached = new Set(changed);
  // A set's loop also visits what's added to it on the way.
  for (const file of reached) {
    for (const next of reachedFrom(file, files)) reached.add(next);
  }
  const shared = SHARED.find((file) => reached.has(file));
  if (shared !== undefined) return { kind: 'all', because: shared };
  const tests = [...reached].filter((file) => isMotionTest(file) && files.exists(file));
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
  return motionTestsFor(changed, {
    exists: (file) => existsSync(join(root, file)),
    filesIn: (folder) => (existsSync(join(root, folder)) ? readdirSync(join(root, folder)) : []),
    importersOf: (file) => importersOf(root, file),
  });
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
      `Running every motion test: this branch could affect "${choice.because}", which they all use.`,
    );
    return runMotionTests(root, []);
  }
  if (choice.tests.length === 0) {
    console.log('No motion test covers what this branch changes.');
    return 0;
  }
  console.log(['Running the motion tests this branch could affect:', ...choice.tests].join('\n  '));
  return runMotionTests(root, choice.tests);
}

// Run when called as a program; a test only imports what it checks.
if (import.meta.main) process.exitCode = run();
