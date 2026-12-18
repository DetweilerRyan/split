// Which files changed since a session's last stop: the git tree of the working copy, built in a
// temporary index, compared with the trees recorded for the session at its last stop or its start,
// or without them with the merge base with main. The record also takes in the hook's own
// formatting, keeps what changed until lint, the type check and the tests pass, and says when a
// stop ended at the gate. Also which files import a
// given one, through rev-dep. Its tests run git and rev-dep on throwaway repositories.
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

import { chunks, command, ownFolder, pruneOwnFolders } from './command.ts';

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

/** The file holding the session's record in the repository at `root`, or none without a session. */
function recordIn(root: string, session: string | undefined) {
  return recordOf(recordsFolder(root), session);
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

/**
 * What a session's record holds: `seen`, the tree of the working copy at its last stop, with the
 * hook's own formatting, or at its start; `checked`, the tree at its last stop at which lint, the
 * type check and every test passed, or at its start. The two differ while one of those fails.
 * `main` says `checked` is the merge base with main, from a first stop with no record. `gated` says
 * the last stop ended at the lint and type check gate, so a follow-up stop runs once more.
 * `started` says the last stop began its checks and hasn't finished them: if the next stop still
 * finds it, that stop was killed, as at the hook's time limit.
 */
type Recorded = {
  readonly seen: string;
  readonly checked: string;
  readonly main: boolean;
  readonly gated: boolean;
  readonly started: boolean;
};

/** The flags a record can hold, each a line of its own. */
const FLAGS = ['main', 'gated', 'started'] as const;

const TREE = /^[0-9a-f]+$/;

/** Whether git has `tree`, a tree id. */
function known(root: string, tree: string) {
  return TREE.test(tree) && command('git', ['cat-file', '-e', `${tree}^{tree}`], root).status === 0;
}

/**
 * What `record` holds, when git still has its trees: `seen`, then `checked` unless it's the same,
 * then a line for each flag. A session's start and an older hook write one tree alone.
 */
function recordedTrees(root: string, record: string | undefined): Recorded | undefined {
  const lines = linesOf(record);
  const [seen = '', checked = seen] = lines.filter((line) => TREE.test(line));
  if (![seen, checked].every((tree) => known(root, tree))) return undefined;
  const flags = new Set(lines);
  return {
    seen,
    checked,
    main: flags.has('main'),
    gated: flags.has('gated'),
    started: flags.has('started'),
  };
}

/** The lines `record` holds, or none when there's no record. */
function linesOf(record: string | undefined): readonly string[] {
  if (record === undefined || !existsSync(record)) return [];
  return readFileSync(record, 'utf8').trim().split('\n');
}

/** The flags of `trees`, each a line of the record. */
function flagsOf(trees: Recorded) {
  return FLAGS.filter((flag) => trees[flag]);
}

/** Writes `trees` to `record`, or nothing without one. */
function writeRecord(record: string | undefined, trees: Recorded) {
  if (record === undefined) return;
  const flags = flagsOf(trees);
  const both = trees.seen !== trees.checked || flags.length > 0;
  writeFileSync(record, [trees.seen, ...(both ? [trees.checked] : []), ...flags].join('\n'));
}

/** A record of `tree` alone, as a passing stop leaves it. */
function only(tree: string): Recorded {
  return { seen: tree, checked: tree, main: false, gated: false, started: false };
}

/**
 * What a stop compares the working copy with, how the advice names it, and whether it's the
 * session's record, not the merge base a stop without one falls back to.
 */
export type Baseline = Recorded & { readonly since: string; readonly recorded: boolean };

/** How the advice names what `recorded` compares with. */
function sinceOf(recorded: Recorded) {
  if (recorded.main) return 'the branch left main';
  return recorded.seen === recorded.checked
    ? "this session's last stop, or its start"
    : "this session's last stop at which lint, the type check and the tests passed, or its start";
}

/**
 * The session's recorded trees, or without them the merge base with `origin/main`, or `main`, as
 * both. A record git no longer has, such as one an older hook wrote, counts as none.
 */
export function baseline(root: string, record: string | undefined): Baseline | undefined {
  const recorded = recordedTrees(root, record);
  if (recorded !== undefined) return { ...recorded, since: sinceOf(recorded), recorded: true };
  const main = ['origin/main', 'main'].find(
    (ref) =>
      command('git', ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`], root).status === 0,
  );
  if (main === undefined) return undefined;
  const base = command('git', ['merge-base', main, 'HEAD'], root).stdout.trim();
  const tree = command('git', ['rev-parse', `${base}^{tree}`], root).stdout.trim();
  return { ...only(tree), main: true, since: 'the branch left main', recorded: false };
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
  const record = recordIn(root, session);
  if (record !== undefined && !existsSync(record)) writeFileSync(record, workingTree(root));
}

/**
 * What changed at a stop: the repository; `files`, changed since `since`, which the checks check;
 * and `recent`, changed since the session's last stop, which the hook formats. Or no baseline.
 */
export type Stop =
  | {
      readonly root: string;
      readonly since: string;
      readonly files: readonly string[];
      readonly recent: readonly string[];
      readonly interrupted: boolean;
    }
  | { readonly root: string; readonly since: undefined };

/**
 * The files changed since the session's last stop at which lint, the type check and the tests
 * passed, and those changed since its last stop, or nothing outside a repository. When nothing
 * changed since its last stop, there are none, so a stop after a failing one stays quiet until
 * something changes. Without a record, nothing is recent, so a first stop formats nothing. It
 * records the working copy as `seen` before returning, so whatever the checks report is reported
 * once, not on every stop after, and clears `gated`. It's written at every stop, so a session
 * still stopping keeps its record. When there's something to check, it marks the record `started`
 * until `finished`. A mark the last stop left means it was killed: like a crash, it moves `checked`
 * to what that stop saw, so a stop too slow to finish can't repeat at every stop after.
 */
export function atStop(cwd: string, session: string | undefined): Stop | undefined {
  const root = repositoryOf(cwd);
  if (root === undefined) return undefined;
  const record = recordIn(root, session);
  const recorded = baseline(root, record);
  const tree = workingTree(root);
  if (recorded === undefined) {
    writeRecord(record, only(tree));
    return { root, since: undefined };
  }
  const before = recorded.started ? afterKill(recorded) : recorded;
  const found = changedSince(root, before, tree);
  writeRecord(record, { ...before, seen: tree, gated: false, started: found.files.length > 0 });
  return { root, since: before.since, ...found, interrupted: recorded.started };
}

/** `recorded` with `checked` moved to what its killed stop saw, as after a crash. */
function afterKill(recorded: Baseline): Baseline {
  const moved = { ...only(recorded.seen), started: true };
  return { ...moved, since: sinceOf(moved), recorded: recorded.recorded };
}

/**
 * The files changed in `tree` since `before.checked`, none when nothing changed since
 * `before.seen`, and those changed since `before.seen` when the record holds it.
 */
function changedSince(root: string, before: Baseline, tree: string) {
  const sinceSeen = changedFiles(root, before.seen, tree);
  const recent = before.recorded ? sinceSeen : [];
  if (sinceSeen.length === 0 || before.checked === before.seen) return { files: sinceSeen, recent };
  return { files: changedFiles(root, before.checked, tree), recent };
}

/** Runs `change` on the session's record in the repository at `root`, when it has one. */
function update(
  root: string,
  session: string | undefined,
  change: (recorded: Recorded) => Recorded,
): void {
  const record = recordIn(root, session);
  const recorded = recordedTrees(root, record);
  if (recorded !== undefined) writeRecord(record, change(recorded));
}

/**
 * Adds the hook's own formatting of `files`, from `root`, to the tree the session's record has
 * seen, so its next stop doesn't count it as a change. Only those files: an edit made to another
 * file while the hook ran still counts. One made to such a file while the hook formatted it is
 * taken in with the formatting.
 */
export function formatted(
  root: string,
  session: string | undefined,
  files: readonly string[],
): void {
  if (files.length === 0) return;
  update(root, session, (recorded) => ({
    ...recorded,
    seen: treeWith(root, recorded.seen, files),
  }));
}

/** The tree `base` with `files` added from the working copy in `root`, `git add` in batches. */
function treeWith(root: string, base: string, files: readonly string[]) {
  const folder = ownFolder();
  const env = { GIT_INDEX_FILE: join(folder, 'index') };
  try {
    command('git', ['read-tree', base], root, env);
    // A path is a path, not a pathspec: one starting `:` would otherwise be magic.
    const literal = { ...env, GIT_LITERAL_PATHSPECS: '1' };
    for (const batch of chunks(files)) {
      const added = command('git', ['add', '--all', '--', ...batch], root, literal);
      if (added.status !== 0) throw new Error(`git add failed: ${added.output}`);
    }
    const tree = command('git', ['write-tree'], root, env);
    if (tree.status !== 0) throw new Error(`git write-tree failed: ${tree.output}`);
    return tree.stdout.trim();
  } finally {
    rmSync(folder, { force: true, recursive: true });
  }
}

/**
 * Records that lint, the type check and every test passed on the tree the session's record has
 * seen, so its next stop checks only what changes after it. The hook also records it when it
 * crashes, so a crash on what changed can't repeat at every stop.
 */
export function passed(root: string, session: string | undefined): void {
  update(root, session, (recorded) => only(recorded.seen));
}

/** Records that the session's stop finished its checks, however they ended. */
export function finished(root: string, session: string | undefined): void {
  update(root, session, (recorded) => ({ ...recorded, started: false }));
}

/** Records that the stop ended at the lint and type check gate, for one follow-up stop. */
export function gated(root: string, session: string | undefined): void {
  update(root, session, (recorded) => ({ ...recorded, gated: true }));
}

/** Whether the session's last stop, in the repository `cwd` is in, ended at the gate. */
export function wasGated(cwd: string, session: string | undefined): boolean {
  const root = repositoryOf(cwd);
  if (root === undefined) return false;
  return recordedTrees(root, recordIn(root, session))?.gated === true;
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
