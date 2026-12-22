#!/usr/bin/env node
// Runs Stryker's mutation testing on the scopes in SCOPES, as
// docs/engineering/testing/mutation-testing-practices.md says: a full run of one, or only the lines
// of every scope changed since the merge base with origin/main. It's expensive, and only ever run by
// hand, as testing-conventions.md there says. Each worktree keeps its own incremental results file
// for each scope in git's folder, seeded from a baseline every worktree shares. Why is in
// mutation-testing-practices.meta.md.
//
// Usage: npm run test:mutation, npm run test:mutation:stop-hook or npm run test:mutation:changed
// Node runs this as TypeScript by stripping the types, so use only syntax that erases.

import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, renameSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, matchesGlob, resolve } from 'node:path';

import oxcrapConfig from '../stryker.config.json' with { type: 'json' };
import { withoutRepository } from './repository-variables.ts';
import { requireStarted } from './spawned.ts';
import stopHookConfig from './stop-hook/stryker.config.ts';

/** Code mutation testing covers, with a Stryker config, a threshold and results of its own. */
export type Scope = {
  /** What the messages call it. */
  readonly name: string;
  readonly folder: string;
  /** Its Stryker config, from the root. */
  readonly config: string;
  /** Where in git's folder its results are kept. */
  readonly results: string;
  /** The globs that config mutates, with `!` before each it leaves out. */
  readonly mutate: readonly string[];
};

export const SCOPES = {
  oxcrap: {
    name: 'oxCrap',
    folder: 'scripts/oxcrap',
    config: 'stryker.config.json',
    results: 'stryker',
    mutate: oxcrapConfig.mutate,
  },
  stopHook: {
    name: 'the Stop hook',
    folder: 'scripts/stop-hook',
    config: 'scripts/stop-hook/stryker.config.ts',
    results: 'stryker/stop-hook',
    mutate: stopHookConfig.mutate,
  },
} as const satisfies Readonly<Record<string, Scope>>;

/**
 * Whether `scope`'s config mutates `file`. A changed-lines run has to ask, since Stryker's
 * `--mutate` replaces the config's list.
 */
export function mutated(scope: Scope, file: string): boolean {
  const left = scope.mutate.filter((glob) => glob.startsWith('!')).map((glob) => glob.slice(1));
  return (
    scope.mutate.some((glob) => matchesGlob(file, glob)) &&
    !left.some((glob) => matchesGlob(file, glob))
  );
}

/**
 * The line ranges of `scope`'s code `git diff --unified=0` reports as added or changed, by file, as Stryker's
 * `--mutate` takes them: `file:start-end`. Deleted lines leave nothing to mutate. It expects the
 * diff `diffArgs` asks for: `a/` and `b/` prefixes and unquoted paths.
 */
export function changedRanges(scope: Scope, diff: string): readonly string[] {
  const ranges: string[] = [];
  let file: string | undefined;
  for (const line of diff.split('\n')) {
    // Each file's section starts here, so no hunk is ever counted against the file before it.
    if (line.startsWith('diff --git ')) {
      file = undefined;
      continue;
    }
    if (line.startsWith('+++ ')) {
      // Git ends a path that holds a space with a tab.
      const path = line.slice(4).replace(/\t$/, '');
      file = path.startsWith('b/') ? path.slice(2) : undefined;
      continue;
    }
    const hunk = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/.exec(line);
    if (hunk !== null && file !== undefined && mutated(scope, file)) {
      const start = Number(hunk[1]);
      const count = hunk[2] === undefined ? 1 : Number(hunk[2]);
      if (count > 0) ranges.push(`${file}:${start}-${start + count - 1}`);
    }
  }
  return ranges;
}

/** `git diff` with the output `changedRanges` reads, whatever the user's git settings. */
export function diffArgs(scope: Scope, base: string) {
  return [
    '-c',
    'core.quotePath=false',
    'diff',
    '--unified=0',
    '--no-color',
    '--no-ext-diff',
    '--no-relative',
    '--src-prefix=a/',
    '--dst-prefix=b/',
    base,
    '--',
    scope.folder,
  ];
}

/** Runs git in the repository `cwd` is in, whatever repository inherited variables name. */
function runGit(args: readonly string[], cwd: string) {
  return spawnSync('git', args, { cwd, env: withoutRepository(process.env), encoding: 'utf8' });
}

function git(args: readonly string[], cwd: string) {
  const result = runGit(args, cwd);
  if (result.status !== 0) {
    throw new Error(`"git ${args.join(' ')}" failed: ${result.stderr.trim()}`);
  }
  return result.stdout.trim();
}

/** The mutate arguments for `scope`'s lines changed since the merge base, new files whole. */
function changedMutate(root: string, scope: Scope) {
  const base = ['origin/main', 'main'].find(
    (ref) => runGit(['rev-parse', '--verify', '--quiet', `${ref}^{commit}`], root).status === 0,
  );
  if (base === undefined) throw new Error("Couldn't find origin/main or main to compare with.");
  const mergeBase = git(['merge-base', base, 'HEAD'], root);
  const ranges = changedRanges(scope, git(diffArgs(scope, mergeBase), root));
  const untracked = git(['ls-files', '--others', '--exclude-standard', '--', scope.folder], root)
    .split('\n')
    .filter((file) => mutated(scope, file));
  return [...ranges, ...untracked];
}

/** Copies `from` to `to` through a temporary file, so a reader never sees half of it. */
function copyAtomically(from: string, to: string) {
  mkdirSync(dirname(to), { recursive: true });
  const partial = `${to}.${process.pid}.partial`;
  copyFileSync(from, partial);
  renameSync(partial, to);
}

function stryker(root: string, args: readonly string[]) {
  const result = spawnSync(resolve(root, 'node_modules/.bin/stryker'), args, {
    cwd: root,
    stdio: 'inherit',
  });
  requireStarted('Stryker', result.error);
  return result.status ?? 1;
}

/** The worktree's own results file for `scope`, and the baseline all worktrees share. */
function resultsOf(root: string, scope: Scope) {
  const own = git(['rev-parse', '--git-path', `${scope.results}/incremental.json`], root);
  const common = git(['rev-parse', '--git-common-dir'], root);
  return {
    own: resolve(root, own),
    baseline: resolve(root, common, `${scope.results}/baseline.json`),
  };
}

/** Mutates only the lines of `scope` the branch changed, and gives Stryker's exit status. */
function runChanged(root: string, scope: Scope) {
  const mutate = changedMutate(root, scope);
  if (mutate.length === 0) {
    console.log(`No changed code in ${scope.folder}/ to mutation-test.`);
    return 0;
  }
  const { own, baseline } = resultsOf(root, scope);
  // A new worktree starts from the shared results, so it re-tests only what differs.
  if (!existsSync(own) && existsSync(baseline)) copyAtomically(baseline, own);
  // Stryker writes back only the mutants a run tests, so a changed-lines run works on a scratch
  // copy and leaves this worktree's full results in place for the next run.
  const scratch = mkdtempSync(join(tmpdir(), 'stryker-changed-'));
  const file = join(scratch, 'incremental.json');
  if (existsSync(own)) copyFileSync(own, file);
  try {
    return stryker(root, [
      'run',
      scope.config,
      '--incremental',
      '--incrementalFile',
      file,
      '--mutate',
      mutate.join(','),
    ]);
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

/**
 * Mutates all of `scope` again, so it also catches what incremental mode can't see: a change to a
 * dependency or a shared helper. Gives Stryker's exit status.
 */
function runAll(root: string, scope: Scope) {
  const { own, baseline } = resultsOf(root, scope);
  // It starts from no results, since it reuses none, and Stryker keeps reporting a file from old
  // results after it leaves `mutate`.
  rmSync(own, { force: true });
  const status = stryker(root, [
    'run',
    scope.config,
    '--incremental',
    '--force',
    '--incrementalFile',
    own,
  ]);
  if (status !== 0) return status;
  // Its results describe main's code when this worktree hasn't changed the scope, so they become
  // the baseline every new worktree starts from.
  if (changedMutate(root, scope).length === 0) {
    copyAtomically(own, baseline);
    console.log(`Saved this run as the baseline other worktrees start from: ${baseline}`);
  }
  return 0;
}

/** Runs what the command line asks for: every scope's changed lines, or all of one scope. */
function run() {
  const root = git(['rev-parse', '--show-toplevel'], process.cwd());
  const args = process.argv.slice(2);
  if (!args.includes('--changed')) {
    return runAll(root, args.includes('--stop-hook') ? SCOPES.stopHook : SCOPES.oxcrap);
  }
  // Every scope runs, so one scoring below its threshold doesn't hide another's survivors.
  const statuses = Object.values(SCOPES).map((scope) => {
    console.log(`Mutation-testing the changed lines of ${scope.name}.`);
    return runChanged(root, scope);
  });
  return statuses.find((status) => status !== 0) ?? 0;
}

// Run when called as a program; a test only imports what it checks.
if (import.meta.main) process.exitCode = run();
