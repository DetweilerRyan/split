// Which files changed since a session's last stop: the git tree of the working copy, built in a
// temporary index, compared with the tree recorded for the session at its last stop or its start,
// or without one with the merge base with main. Also which files import a given one, through
// rev-dep. Its tests run git and rev-dep on throwaway repositories.
// Node runs this as TypeScript by stripping the types, so use only syntax that erases: no enums,
// namespaces or parameter properties.

import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';

import { command, ownFolder, pruneOwnFolders } from './command.ts';

/** How long a session's record is kept after its last stop. */
export const KEEP_MS = 7 * 24 * 60 * 60 * 1000;

/** The repository `cwd` is in, or nothing outside one. */
export function repositoryOf(cwd: string): string | undefined {
  const top = command('git', ['rev-parse', '--show-toplevel'], cwd);
  return top.status === 0 ? top.output : undefined;
}

/**
 * The folder holding each session's record, inside the repository's git folder (a worktree's own),
 * so it's never committed and each worktree keeps its own. Records older than `KEEP_MS` are pruned,
 * and so are the hook's own temporary folders that a killed hook left.
 */
export function recordsFolder(root: string): string {
  const folder = resolve(
    root,
    command('git', ['rev-parse', '--git-path', 'claude-stop-hook'], root).output,
  );
  mkdirSync(folder, { recursive: true });
  // The time now, in milliseconds since 1970 as `mtimeMs` is. Not `Temporal.Now`: the hook runs on
  // whatever `node` the host has, which may be older than the Node 26 that has `Temporal`.
  const now = performance.timeOrigin + performance.now();
  // Only records, which `recordOf` names with no dot. Another hook running at once may delete one
  // between the listing and its `stat`, so a missing one is skipped.
  for (const name of readdirSync(folder).filter((entry) => /^[\w-]+$/.test(entry))) {
    const path = join(folder, name);
    const modified = statSync(path, { throwIfNoEntry: false })?.mtimeMs;
    if (modified !== undefined && now - modified > KEEP_MS) rmSync(path, { force: true });
  }
  pruneOwnFolders(now);
  return folder;
}

/**
 * The file in `folder` holding the tree of a session's working copy at its last stop, or at its
 * start. An empty session id names no session, so it keeps no record.
 */
export function recordOf(folder: string, session: string | undefined): string | undefined {
  if (session === undefined || session === '') return undefined;
  return join(folder, session.replace(/[^\w-]/g, '_'));
}

/**
 * The id of a git tree of the working copy as it is now: every file git doesn't ignore, staged or
 * not, new files included. Two trees differ by exactly the files that changed between them, however
 * each was changed: an Edit, a Bash command, a commit or a checkout. It's built in an index of its
 * own, so the repository's index and stash are never touched.
 */
export function workingTree(root: string): string {
  const folder = ownFolder();
  const env = { GIT_INDEX_FILE: join(folder, 'index') };
  try {
    // Starts from the commit, so a tracked file that .gitignore names stays in the tree. In a
    // repository with no commit yet this fails, and the tree is then built from nothing.
    command('git', ['read-tree', 'HEAD'], root, env);
    const added = command('git', ['add', '--all'], root, env);
    if (added.status !== 0) throw new Error(`git add failed: ${added.output}`);
    const tree = command('git', ['write-tree'], root, env);
    if (tree.status !== 0) throw new Error(`git write-tree failed: ${tree.output}`);
    return tree.stdout.trim();
  } finally {
    rmSync(folder, { force: true, recursive: true });
  }
}

/** What a stop compares the working copy with, and how the advice names it. */
export type Baseline = { readonly tree: string; readonly since: string };

/** The tree `record` holds, when git still has it. */
function recordedTree(root: string, record: string | undefined) {
  if (record === undefined || !existsSync(record)) return undefined;
  const recorded = readFileSync(record, 'utf8').trim();
  const known =
    /^[0-9a-f]+$/.test(recorded) &&
    command('git', ['cat-file', '-e', `${recorded}^{tree}`], root).status === 0;
  return known ? recorded : undefined;
}

/**
 * The session's recorded tree, or without one the merge base with `origin/main`, or `main`. A
 * record git no longer has, such as one an older hook wrote, counts as none.
 */
export function baseline(root: string, record: string | undefined): Baseline | undefined {
  const recorded = recordedTree(root, record);
  if (recorded !== undefined) {
    return { tree: recorded, since: "this session's last stop, or its start" };
  }
  const main = ['origin/main', 'main'].find(
    (ref) =>
      command('git', ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`], root).status === 0,
  );
  if (main === undefined) return undefined;
  return {
    tree: command('git', ['merge-base', main, 'HEAD'], root).stdout.trim(),
    since: 'the branch left main',
  };
}

/** The files that differ between two trees, from the root, deleted ones included. */
export function changedFiles(root: string, from: string, to: string): readonly string[] {
  const diff = command('git', ['diff', '--name-only', '--no-renames', '-z', from, to], root);
  if (diff.status !== 0) throw new Error(`git diff failed: ${diff.output}`);
  return diff.stdout.split('\0').filter((file) => file !== '');
}

/**
 * Records the working copy as a session starts, for its first stop to compare with. Claude Code
 * also starts a session on a resume, a compaction and a `/clear`, so a session that has a record
 * keeps it: what it changed before then is still to check.
 */
export function recordStart(cwd: string, session: string | undefined): void {
  const root = repositoryOf(cwd);
  if (root === undefined) return;
  const record = recordOf(recordsFolder(root), session);
  if (record !== undefined && !existsSync(record)) writeFileSync(record, workingTree(root));
}

/** What changed at a stop: the repository, and the files changed since `since`, or no baseline. */
export type Stop =
  | { readonly root: string; readonly since: string; readonly files: readonly string[] }
  | { readonly root: string; readonly since: undefined };

/**
 * The files changed since the session's last stop, or nothing outside a repository. It records the
 * working copy before returning, so whatever the checks report is reported once, not on every stop
 * after. It's written at every stop, so a session still stopping keeps its record.
 */
export function atStop(cwd: string, session: string | undefined): Stop | undefined {
  const root = repositoryOf(cwd);
  if (root === undefined) return undefined;
  const record = recordOf(recordsFolder(root), session);
  const before = baseline(root, record);
  const tree = workingTree(root);
  if (record !== undefined) writeFileSync(record, tree);
  if (before === undefined) return { root, since: undefined };
  return { root, since: before.since, files: changedFiles(root, before.tree, tree) };
}

/**
 * The files in `root` that import `file` directly, as rev-dep finds them, through `tsconfig.json`'s
 * `paths` too. It reads new files as well as committed ones, and leaves out what `.gitignore`
 * lists.
 */
export function importersOf(root: string, file: string): readonly string[] {
  // Found when it's run, not when this module loads, so a session's start, which needs only git,
  // records the working copy even before `npm ci`.
  const revDep = createRequire(import.meta.url).resolve('rev-dep/bin.js');
  const found = command(process.execPath, [revDep, 'imported-by', '--file', file], root);
  if (found.status !== 0) throw new Error(`rev-dep imported-by failed: ${found.output}`);
  return found.stdout
    .split('\n')
    .map((line) => line.trim().replaceAll('\\', '/'))
    .filter((line) => line !== '');
}
