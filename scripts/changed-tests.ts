// Chooses and runs the tests of one kind that this branch's changes could affect: the changes since
// the merge base with origin/main, uncommitted ones included. Each kind that npm test leaves out is
// a `Suite`, in a script of its own: motion-tests.ts, story-tests.ts, service-tests.ts and
// tooling-tests.ts.
// Node runs this as TypeScript by stripping the types, so use only syntax that erases.

import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

import { z } from 'zod';

import { requireStarted } from './spawned.ts';
import { baseline, changedFiles, pathsIn, repositoryOf, workingTree } from './stop-hook/changes.ts';
import { command, spawned } from './stop-hook/command.ts';
import { isHelper, type Lookup, namedAlike, within } from './stop-hook/select.ts';

/** One kind of test, and what a change must touch to run it. Paths are from the root, with `/`. */
export type Suite = {
  /** What the messages call one of its tests, and several. */
  readonly called: { readonly one: string; readonly many: string };
  /** The npm script that runs every one, or only the files it's given. */
  readonly script: string;
  readonly isTest: (file: string) => boolean;
  /** The files that run every one when one, or a file it loads, changes. */
  readonly shared: readonly string[];
  /**
   * The files and folders where a change runs every one: to the file, or to any file in the folder,
   * a new or deleted one included. A change to a file that one of these loads doesn't count.
   */
  readonly sharedPaths: readonly string[];
  /** The folders whose code runs none, though tests load it, but for a test helper there. */
  readonly quietFolders: readonly string[];
  /** The packages that run every one when their installed version changes. */
  readonly packages: readonly string[];
};

const LOCKFILE = 'package-lock.json';

/** What choosing asks of the repository's files, each named from its root with `/` separators. */
export type Files = Pick<Lookup, 'exists' | 'filesIn'> & {
  /** Every file there is. */
  readonly listed: readonly string[];
  /** The files a file loads, directly or through others, itself included. */
  readonly loadedBy: (file: string) => readonly string[];
};

/** Every test of the suite, since `because` changed, or only those in `tests`. */
export type Choice =
  | { readonly kind: 'all'; readonly because: string }
  | { readonly kind: 'some'; readonly tests: readonly string[] };

/** Whether a file is a module or a test helper: not a test, a story or a document. */
function isModule(file: string) {
  return /\.tsx?$/.test(file) && !/\.(?:test|stories)\.tsx?$/.test(file);
}

/**
 * The tests of `suite` to run for the files in `changed`, deleted ones included: each that loads a
 * changed file, directly or through other files, whichever folders those are in. Two exceptions:
 *
 * - A change in one of the suite's `quietFolders` chooses none, unless it's to a test helper or to
 *   one of the suite's own tests.
 * - Nothing loads a deleted file, so one chooses the tests named for its module.
 *
 * A change to a file the suite shares, or to one it loads, runs every test.
 */
export function testsFor(suite: Suite, changed: readonly string[], files: Files): Choice {
  const shared = new Set(suite.shared.flatMap((file) => files.loadedBy(file)));
  const inShared = within(suite.sharedPaths);
  const because = changed.find((file) => shared.has(file) || inShared(file));
  if (because !== undefined) return { kind: 'all', because };
  const quiet = within(suite.quietFolders);
  const choosing = changed.filter((file) => !quiet(file) || isHelper(file) || suite.isTest(file));
  const named = choosing
    .filter((file) => !files.exists(file) && isModule(file))
    .flatMap((file) => namedAlike(file, files));
  const tests = files.listed.filter(suite.isTest).filter((test) => {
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

/** The first of `names` whose version differs between two package-lock.json texts, or none. */
export function changedPackage(
  names: readonly string[],
  before: string,
  after: string,
): string | undefined {
  const [was, is] = [versionsIn(before), versionsIn(after)];
  return names.find((name) => was(name) !== is(name));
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
    // git also lists a file deleted but not committed.
    listed: read('git', listed, root)
      .split('\0')
      .filter((file) => file !== '' && exists(file)),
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

/** The tests of `suite` that what changed in `root` since the tree `base` calls for. */
function choose(suite: Suite, root: string, base: string): Choice {
  const changed = changedFiles(root, base, workingTree(root));
  if (changed.includes(LOCKFILE) && existsSync(join(root, LOCKFILE))) {
    const before = command('git', ['show', `${base}:${LOCKFILE}`], root);
    const moved =
      before.status === 0
        ? changedPackage(suite.packages, before.stdout, readFileSync(join(root, LOCKFILE), 'utf8'))
        : LOCKFILE;
    if (moved !== undefined) return { kind: 'all', because: moved };
  }
  return testsFor(suite, changed, filesOf(root));
}

/** Runs the npm script `script` in `root` on `tests`, or on every test when there are none. */
function runTests(script: string, root: string, tests: readonly string[]) {
  const { file, args, shell } = spawned(
    'npm',
    ['run', script, '--silent', '--', ...tests],
    process.platform,
  );
  const result = spawnSync(file, args, { cwd: root, shell, stdio: 'inherit' });
  requireStarted('npm', result.error);
  return result.status ?? 1;
}

/**
 * Chooses the tests of `suite` for the branch the working folder is on, says which, runs them, and
 * gives the exit status. With none to run, it says so and gives 0.
 */
export function runChanged(suite: Suite): number {
  const root = repositoryOf(process.cwd());
  const base = root === undefined ? undefined : baseline(root, undefined);
  if (root === undefined || base === undefined) {
    throw new Error("Couldn't find origin/main or main to compare with.");
  }
  const { one, many } = suite.called;
  const choice = choose(suite, root, base.seen);
  if (choice.kind === 'all') {
    console.log(
      `Running every ${one}, since this branch changes "${choice.because}", which runs them all.`,
    );
    return runTests(suite.script, root, []);
  }
  if (choice.tests.length === 0) {
    console.log(`Nothing this branch changes calls for a ${one}.`);
    return 0;
  }
  console.log([`Running the ${many} this branch could affect:`, ...choice.tests].join('\n  '));
  return runTests(suite.script, root, choice.tests);
}
