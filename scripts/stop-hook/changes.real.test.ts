import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';

import {
  atStop,
  changedFiles,
  finished,
  formatted,
  gated,
  importersOf,
  KEEP_MS,
  passed,
  recordStart,
  recordsFolder,
  repositoryOf,
  wasGated,
} from './changes.ts';

// The hook shouldn't print warnings, so no test may make Node warn, such as by giving `existsSync`
// no path at a stop without a session. Node warns of each deprecation only
// once in a process, so this watches every test, whichever comes first.
const emitWarning = vi.spyOn(process, 'emitWarning');
afterEach(() => {
  const warnings = emitWarning.mock.calls;
  emitWarning.mockClear();
  expect(warnings).toStrictEqual([]);
});

function write(cwd: string, files: Readonly<Record<string, string>>) {
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(cwd, path)), { recursive: true });
    writeFileSync(join(cwd, path), content);
  }
}

// Who git commits as: a commit, a merge and a rebase each need someone, and a CI runner has nobody.
const AS_TEST = ['-c', 'user.name=Test', '-c', 'user.email=test@example.com'];

function git(cwd: string, ...args: readonly string[]) {
  const result = spawnSync('git', [...AS_TEST, ...args], { cwd, encoding: 'utf8' });
  if (result.status !== 0) throw new Error(result.stderr);
  return result.stdout;
}

function commit(cwd: string, message: string) {
  git(cwd, 'add', '.');
  git(cwd, 'commit', '-qm', message);
}

/** A new, empty folder, deleted after the test. */
function folder() {
  const cwd = realpathSync(mkdtempSync(join(tmpdir(), 'splitsmart-stop-hook-test-')));
  onTestFinished(() => rmSync(cwd, { recursive: true }));
  return cwd;
}

/** A git repository with one commit on `main`, checked out on a branch `work`. */
function repository() {
  const cwd = folder();
  write(cwd, { 'src/keep.ts': 'export const keep = 1;\n' });
  git(cwd, 'init', '--quiet', '--initial-branch=main');
  commit(cwd, 'base');
  git(cwd, 'checkout', '--quiet', '-b', 'work');
  return cwd;
}

const SINCE_LAST_STOP = "this session's last stop, or its start";
const SINCE_PASSED =
  "this session's last stop at which lint, the type check and the tests passed, or its start";
const SINCE_MAIN = 'the branch left main';

/** What changed at a stop, leaving out the files changed since the last stop, which it formats. */
function stopAt(cwd: string, session: string | undefined) {
  const stop = finishedStop(cwd, session);
  if (stop?.since === undefined) return stop;
  const { recent: _recent, pulled: _pulled, interrupted, ...rest } = stop;
  expect(interrupted).toBe(false);
  return rest;
}

/** A stop that finished its checks, however they ended: what changed at it. */
function finishedStop(cwd: string, session: string | undefined) {
  const stop = atStop(cwd, session);
  if (stop !== undefined) finished(stop.root, session);
  return stop;
}

/** A stop at which lint, the type check and the tests passed: what changed at it. */
function passingStop(cwd: string, session: string | undefined) {
  const stop = stopAt(cwd, session);
  passed(cwd, session);
  return stop;
}

// Each test runs git several times: under load, a test of the hook took 6.6 s.
describe('changes', { timeout: 60_000 }, () => {
  it('compares a session’s first stop with the merge base, and each later one with the stop before', () => {
    const cwd = repository();
    write(cwd, { 'src/grade.ts': 'export const grade = 1;\n' });
    commit(cwd, 'earlier work on the branch');
    write(cwd, { 'src/rate.ts': 'export const rate = 1;\n' });

    expect(passingStop(cwd, 'session-1')).toStrictEqual({
      root: cwd,
      since: SINCE_MAIN,
      files: ['src/grade.ts', 'src/rate.ts'],
    });
    expect(passingStop(cwd, 'session-1')).toStrictEqual({
      root: cwd,
      since: SINCE_LAST_STOP,
      files: [],
    });

    write(cwd, { 'src/rate.ts': 'export const rate = 2;\n' });
    expect(passingStop(cwd, 'session-1')).toStrictEqual({
      root: cwd,
      since: SINCE_LAST_STOP,
      files: ['src/rate.ts'],
    });
  });

  it('compares a session’s first stop with the working copy its start recorded, and keeps that record on a resume', () => {
    const cwd = repository();
    write(cwd, { 'src/draft.ts': 'export const draft = 1;\n' });
    recordStart(cwd, 'session-1');
    write(cwd, { 'src/rate.ts': 'export const rate = 1;\n' });

    recordStart(cwd, 'session-1');

    expect(stopAt(cwd, 'session-1')).toStrictEqual({
      root: cwd,
      since: SINCE_LAST_STOP,
      files: ['src/rate.ts'],
    });
  });

  it('notices a new file’s contents changing, a commit that changes files, and a deleted file, but not a commit of what it saw', () => {
    const cwd = repository();
    write(cwd, { 'src/new.ts': 'export const a = 1;\n' });
    passingStop(cwd, 'session-1');

    write(cwd, { 'src/new.ts': 'export const a = 2;\n' });
    expect(passingStop(cwd, 'session-1')).toMatchObject({ files: ['src/new.ts'] });

    commit(cwd, 'add');
    expect(passingStop(cwd, 'session-1')).toMatchObject({ files: [] });

    git(cwd, 'rm', '--quiet', 'src/keep.ts');
    write(cwd, { 'src/rate.ts': 'export const rate = 1;\n' });
    commit(cwd, 'replace');
    expect(passingStop(cwd, 'session-1')).toMatchObject({
      files: ['src/keep.ts', 'src/rate.ts'],
    });

    rmSync(join(cwd, 'src/rate.ts'));
    expect(passingStop(cwd, 'session-1')).toMatchObject({ files: ['src/rate.ts'] });
  });

  it('keeps what changed at a stop whose checks didn’t all pass until one does, but stays quiet until something changes', () => {
    const cwd = repository();
    recordStart(cwd, 'session-1');
    write(cwd, { 'src/grade.ts': 'export const grade = 1;\n' });
    const record = join(cwd, '.git/claude-stop-hook/session-1');
    const start = readFileSync(record, 'utf8');

    expect(stopAt(cwd, 'session-1')).toMatchObject({ files: ['src/grade.ts'] });
    // The working copy seen, then the start, at which the checks last passed.
    expect(readFileSync(record, 'utf8')).toMatch(new RegExp(`^[0-9a-f]{40}\n${start}$`));
    expect(stopAt(cwd, 'session-1')).toStrictEqual({
      root: cwd,
      since: SINCE_PASSED,
      files: [],
    });

    write(cwd, { 'src/fix.ts': 'export const fix = 1;\n' });
    expect(passingStop(cwd, 'session-1')).toStrictEqual({
      root: cwd,
      since: SINCE_PASSED,
      files: ['src/fix.ts', 'src/grade.ts'],
    });
    expect(readFileSync(record, 'utf8')).toMatch(/^[0-9a-f]{40}\nhead [0-9a-f]{40}$/);

    write(cwd, { 'src/rate.ts': 'export const rate = 1;\n' });
    expect(stopAt(cwd, 'session-1')).toStrictEqual({
      root: cwd,
      since: SINCE_LAST_STOP,
      files: ['src/rate.ts'],
    });
  });

  it('gives the files changed since the last stop to format, though it checks those since the last that passed, and none at a first stop with no record', () => {
    const cwd = repository();
    write(cwd, { 'src/grade.ts': 'export const grade = 1;\n' });
    expect(finishedStop(cwd, 'session-1')).toMatchObject({ files: ['src/grade.ts'], recent: [] });

    write(cwd, { 'src/rate.ts': 'export const rate = 1;\n' });
    expect(finishedStop(cwd, 'session-1')).toMatchObject({
      files: ['src/grade.ts', 'src/rate.ts'],
      recent: ['src/rate.ts'],
    });
  });

  it('counts the hook’s own formatting as no change at the next stop, but an edit to another file still as one', () => {
    const cwd = repository();
    recordStart(cwd, 'session-1');
    write(cwd, { 'src/grade.ts': 'export const grade=1\n' });
    expect(atStop(cwd, 'session-1')).toMatchObject({ recent: ['src/grade.ts'] });

    // The hook formats src/grade.ts, while something else edits src/rate.ts.
    write(cwd, {
      'src/grade.ts': 'export const grade = 1;\n',
      'src/rate.ts': 'export const rate = 1;\n',
    });
    formatted(cwd, 'session-1', ['src/grade.ts']);
    passed(cwd, 'session-1');
    finished(cwd, 'session-1');

    expect(stopAt(cwd, 'session-1')).toMatchObject({ files: ['src/rate.ts'] });
  });

  it('records no formatting with nothing formatted, or without a record', () => {
    const cwd = repository();
    recordStart(cwd, 'session-1');
    write(cwd, { 'src/grade.ts': 'export const grade = 1;\n' });
    const record = readFileSync(join(cwd, '.git/claude-stop-hook/session-1'), 'utf8');

    formatted(cwd, 'session-1', []);
    formatted(cwd, 'session-2', ['src/grade.ts']);
    passed(cwd, 'session-2');

    expect(readFileSync(join(cwd, '.git/claude-stop-hook/session-1'), 'utf8')).toBe(record);
    expect(stopAt(cwd, 'session-1')).toMatchObject({ files: ['src/grade.ts'] });
    expect(readdirSync(join(cwd, '.git/claude-stop-hook'))).toStrictEqual(['session-1']);
  });

  it('records a stop that ended at the gate until the next stop, and only with a record', () => {
    const cwd = repository();
    recordStart(cwd, 'session-1');
    write(cwd, { 'src/grade.ts': 'export const grade = 1;\n' });
    atStop(cwd, 'session-1');

    gated(cwd, 'session-1');
    finished(cwd, 'session-1');
    gated(cwd, 'session-2');

    expect(wasGated(cwd, 'session-1')).toBe(true);
    expect(wasGated(cwd, 'session-2')).toBe(false);
    expect(stopAt(cwd, 'session-1')).toMatchObject({ files: [] });
    expect(wasGated(cwd, 'session-1')).toBe(false);
    expect(wasGated(folder(), 'session-1')).toBe(false);
  });

  it('takes a path starting `:` as a path when it records the hook’s formatting', () => {
    const cwd = repository();
    recordStart(cwd, 'session-1');
    write(cwd, { ':grade.ts': 'export const grade=1\n', 'src/rate.ts': 'export const rate=1\n' });
    finishedStop(cwd, 'session-1');

    write(cwd, {
      ':grade.ts': 'export const grade = 1;\n',
      'src/rate.ts': 'export const rate = 1;\n',
    });
    formatted(cwd, 'session-1', [':grade.ts']);
    passed(cwd, 'session-1');

    expect(stopAt(cwd, 'session-1')).toMatchObject({ files: ['src/rate.ts'] });
  });

  it('treats a stop that started its checks and never finished as killed: the next stop says so once, and checks only what changed since it', () => {
    const cwd = repository();
    recordStart(cwd, 'session-1');
    write(cwd, { 'src/grade.ts': 'export const grade = 1;\n' });
    expect(atStop(cwd, 'session-1')).toMatchObject({ files: ['src/grade.ts'], interrupted: false });

    // Killed here, before `finished`. Something changes, and the session stops again.
    write(cwd, { 'src/rate.ts': 'export const rate = 1;\n' });
    expect(finishedStop(cwd, 'session-1')).toMatchObject({
      since: "this session's last stop, or its start",
      files: ['src/rate.ts'],
      interrupted: true,
    });

    write(cwd, { 'src/total.ts': 'export const total = 1;\n' });
    expect(stopAt(cwd, 'session-1')).toMatchObject({ files: ['src/rate.ts', 'src/total.ts'] });
  });

  it('marks no stop as started when nothing changed, so a quiet stop is never taken for a killed one', () => {
    const cwd = repository();
    recordStart(cwd, 'session-1');
    write(cwd, { 'src/grade.ts': 'export const grade = 1;\n' });
    finishedStop(cwd, 'session-1');

    atStop(cwd, 'session-1');

    expect(stopAt(cwd, 'session-1')).toMatchObject({ files: [] });
  });

  it('keeps comparing with main until a first stop with no record passes', () => {
    const cwd = repository();
    write(cwd, { 'src/grade.ts': 'export const grade = 1;\n' });
    stopAt(cwd, 'session-1');

    write(cwd, { 'src/rate.ts': 'export const rate = 1;\n' });
    expect(passingStop(cwd, 'session-1')).toStrictEqual({
      root: cwd,
      since: SINCE_MAIN,
      files: ['src/grade.ts', 'src/rate.ts'],
    });
    write(cwd, { 'src/fix.ts': 'export const fix = 1;\n' });
    expect(stopAt(cwd, 'session-1')).toStrictEqual({
      root: cwd,
      since: SINCE_LAST_STOP,
      files: ['src/fix.ts'],
    });
  });

  it('counts a record git doesn’t know, as an older hook’s fingerprint is, as no record', () => {
    const cwd = repository();
    write(cwd, { 'src/grade.ts': 'export const grade = 1;\n' });
    passingStop(cwd, 'session-1');
    const record = join(cwd, '.git/claude-stop-hook/session-1');
    expect(readFileSync(record, 'utf8')).toMatch(/^[0-9a-f]{40}\nhead [0-9a-f]{40}$/);

    writeFileSync(record, 'a'.repeat(64));

    expect(stopAt(cwd, 'session-1')).toStrictEqual({
      root: cwd,
      since: SINCE_MAIN,
      files: ['src/grade.ts'],
    });

    // Nothing in it is a tree at all.
    writeFileSync(record, '');

    expect(stopAt(cwd, 'session-1')).toStrictEqual({
      root: cwd,
      since: SINCE_MAIN,
      files: ['src/grade.ts'],
    });
  });

  it('has nothing to compare with without a record or main, and records the stop, so the next compares with it', () => {
    const cwd = repository();
    git(cwd, 'branch', '--quiet', '-D', 'main');
    write(cwd, { 'src/grade.ts': 'export const grade = 1;\n' });

    expect(stopAt(cwd, 'session-1')).toStrictEqual({ root: cwd, since: undefined });

    write(cwd, { 'src/rate.ts': 'export const rate = 1;\n' });
    expect(stopAt(cwd, 'session-1')).toStrictEqual({
      root: cwd,
      since: SINCE_LAST_STOP,
      files: ['src/rate.ts'],
    });
  });

  it('compares with origin/main before main', () => {
    const cwd = repository();
    write(cwd, { 'src/grade.ts': 'export const grade = 1;\n' });
    commit(cwd, 'on origin/main');
    git(cwd, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
    write(cwd, { 'src/rate.ts': 'export const rate = 1;\n' });

    expect(stopAt(cwd, undefined)).toMatchObject({ files: ['src/rate.ts'] });
  });

  it('keeps each session’s record apart, and none without a session id', () => {
    const cwd = repository();
    write(cwd, { 'src/grade.ts': 'export const grade = 1;\n' });
    const changed = { root: cwd, since: SINCE_MAIN, files: ['src/grade.ts'] };

    expect(stopAt(cwd, 'one')).toStrictEqual(changed);
    expect(stopAt(cwd, 'two')).toStrictEqual(changed);
    for (const session of [undefined, undefined, '', '']) {
      expect(stopAt(cwd, session)).toStrictEqual(changed);
    }
    expect(readdirSync(join(cwd, '.git/claude-stop-hook')).toSorted()).toStrictEqual([
      'one',
      'two',
    ]);
  });

  it('names a session’s record safely, whatever its id', () => {
    const cwd = repository();

    recordStart(cwd, '../session/1');

    expect(readdirSync(join(cwd, '.git/claude-stop-hook'))).toStrictEqual(['___session_1']);
  });

  it('leaves the repository’s index and stash as they were', () => {
    const cwd = repository();
    write(cwd, {
      'src/staged.ts': 'export const staged = 1;\n',
      'src/unstaged.ts': 'export const unstaged = 1;\n',
    });
    git(cwd, 'add', 'src/staged.ts');
    const before = git(cwd, 'status', '--porcelain');

    recordStart(cwd, 'session-1');
    atStop(cwd, 'session-1');
    expect(stopAt(cwd, 'session-2')).toMatchObject({ files: ['src/staged.ts', 'src/unstaged.ts'] });

    expect(before).toBe('A  src/staged.ts\n?? src/unstaged.ts\n');
    expect(git(cwd, 'status', '--porcelain')).toBe(before);
    expect(git(cwd, 'stash', 'list')).toBe('');
  });

  it('keeps a file .gitignore names once it’s committed, and leaves out an ignored one that isn’t', () => {
    const cwd = repository();
    write(cwd, { 'src/tracked.ts': 'export {};\n' });
    commit(cwd, 'tracked');
    write(cwd, { '.gitignore': 'src/tracked.ts\nsrc/ignored.ts\n' });
    commit(cwd, 'ignore');
    recordStart(cwd, 'session-1');

    write(cwd, {
      'src/tracked.ts': 'export const changed = 1;\n',
      'src/ignored.ts': 'export {};\n',
    });

    expect(stopAt(cwd, 'session-1')).toMatchObject({ files: ['src/tracked.ts'] });
  });

  it('works in a repository with no commit yet', () => {
    const cwd = folder();
    git(cwd, 'init', '--quiet', '--initial-branch=main');
    write(cwd, { 'src/grade.ts': 'export {};\n' });
    recordStart(cwd, 'session-1');

    write(cwd, { 'src/rate.ts': 'export {};\n' });

    expect(stopAt(cwd, 'session-1')).toMatchObject({ files: ['src/rate.ts'] });
  });

  it('finds no repository, and records nothing, outside one', () => {
    const cwd = folder();

    expect(repositoryOf(cwd)).toBeUndefined();
    expect(stopAt(cwd, 'session-1')).toBeUndefined();
    recordStart(cwd, 'session-1');
    expect(readdirSync(cwd)).toStrictEqual([]);
  });

  it('prunes only records older than a week, and nothing else in their folder', () => {
    const cwd = repository();
    const records = join(cwd, '.git/claude-stop-hook');
    write(cwd, {
      '.git/claude-stop-hook/old-session': 'a'.repeat(40),
      '.git/claude-stop-hook/new-session': 'a'.repeat(40),
      '.git/claude-stop-hook/index.1': '',
      '.git/claude-stop-hook/run.1/unit/x': '',
    });
    // Last changed in 1970.
    for (const name of ['old-session', 'index.1', 'run.1']) utimesSync(join(records, name), 0, 0);

    expect(recordsFolder(cwd)).toBe(records);
    expect(readdirSync(records).toSorted()).toStrictEqual(['index.1', 'new-session', 'run.1']);
  });

  it('prunes a record as soon as it’s a week old by the clock, and a hook’s own folder a killed hook left', () => {
    const cwd = repository();
    const record = join(recordsFolder(cwd), 'session-1');
    writeFileSync(record, 'a'.repeat(40));
    // A tenth of a second past a week old, where the clock's parts matter.
    const old = (performance.timeOrigin + performance.now() - KEEP_MS - 100) / 1000;
    utimesSync(record, old, old);
    const left = mkdtempSync(join(tmpdir(), 'splitsmart-stop-hook-'));
    onTestFinished(() => rmSync(left, { force: true, recursive: true }));
    utimesSync(left, 0, 0);

    recordsFolder(cwd);

    expect(existsSync(record)).toBe(false);
    expect(existsSync(left)).toBe(false);
  });

  it('records a tree alone before the first commit, with no commit named', () => {
    const cwd = folder();
    git(cwd, 'init', '--quiet', '--initial-branch=main');

    recordStart(cwd, 'session-1');

    expect(readFileSync(join(cwd, '.git/claude-stop-hook/session-1'), 'utf8')).toMatch(
      /^[0-9a-f]{40}$/,
    );
  });

  it('counts a record as none when git has only one of its two trees', () => {
    const cwd = repository();
    recordStart(cwd, 'session-1');
    const record = join(cwd, '.git/claude-stop-hook/session-1');
    const [tree = ''] = readFileSync(record, 'utf8').split('\n');
    write(cwd, { 'src/grade.ts': 'export const grade = 1;\n' });

    writeFileSync(record, `${tree}\n${'a'.repeat(40)}`);

    expect(stopAt(cwd, 'session-1')).toMatchObject({ since: SINCE_MAIN });
  });

  it('compares with origin/main without a local main', () => {
    const cwd = repository();
    git(cwd, 'update-ref', 'refs/remotes/origin/main', 'main');
    git(cwd, 'branch', '--quiet', '-D', 'main');
    write(cwd, { 'src/grade.ts': 'export const grade = 1;\n' });

    expect(stopAt(cwd, undefined)).toStrictEqual({
      root: cwd,
      since: SINCE_MAIN,
      files: ['src/grade.ts'],
    });
  });

  it('gives no file, and none to format, at a stop after which nothing changed', () => {
    const cwd = repository();
    recordStart(cwd, 'session-1');

    expect(atStop(cwd, 'session-1')).toStrictEqual({
      root: cwd,
      since: SINCE_LAST_STOP,
      files: [],
      recent: [],
      pulled: false,
      interrupted: false,
    });
  });

  it('builds no tree when it has nothing to record', () => {
    const cwd = repository();
    recordStart(cwd, 'session-1');

    expect(gitCommands(() => recordStart(cwd, undefined))).not.toContain('write-tree');
    expect(gitCommands(() => formatted(cwd, 'session-1', []))).toStrictEqual([]);
  });

  it('deletes the folder it builds a tree in, also when git fails', () => {
    const cwd = repository();
    const temporary = folder();
    const before = process.env.TMPDIR;
    process.env.TMPDIR = temporary;
    try {
      recordStart(cwd, 'session-1');
      expect(readdirSync(temporary)).toStrictEqual([]);

      // Git runs a filter that must succeed on each file it adds, and this one can't.
      git(cwd, 'config', 'filter.broken.clean', 'false');
      git(cwd, 'config', 'filter.broken.required', 'true');
      write(cwd, { '.gitattributes': '*.ts filter=broken\n', 'src/grade.ts': 'export {};\n' });
      expect(() => atStop(cwd, 'session-1')).toThrow(/^git add failed: [^]*filter/);
      expect(readdirSync(temporary)).toStrictEqual([]);

      // This one deletes the folder itself, and the error is still git's.
      git(cwd, 'config', 'filter.broken.clean', 'rm -rf "$(dirname "$GIT_INDEX_FILE")"');
      expect(() => atStop(cwd, 'session-1')).toThrow(/^git add failed: /);
      expect(readdirSync(temporary)).toStrictEqual([]);
    } finally {
      if (before === undefined) delete process.env.TMPDIR;
      else process.env.TMPDIR = before;
    }
  });

  it('says why git can’t write a tree, as when a file’s contents are missing from the repository', () => {
    const cwd = repository();
    recordStart(cwd, 'session-1');
    const kept = git(cwd, 'rev-parse', 'HEAD:src/keep.ts').trim();
    rmSync(join(cwd, '.git/objects', kept.slice(0, 2), kept.slice(2)), { force: true });
    write(cwd, { 'src/grade.ts': 'export {};\n' });

    expect(() => formatted(cwd, 'session-1', ['src/grade.ts'])).toThrow(
      /^git write-tree failed: [^]*src\/keep\.ts/,
    );
  });

  it('says why git can’t compare two trees', () => {
    expect(() => changedFiles(repository(), 'no-such-tree', 'HEAD')).toThrow(
      /^git diff failed: [^]*no-such-tree/,
    );
  });

  it('keeps its records in a worktree’s own git folder', () => {
    const cwd = repository();
    const worktree = join(folder(), 'worktree');
    git(cwd, 'worktree', 'add', '--quiet', worktree, 'main');

    expect(recordsFolder(worktree)).toBe(join(cwd, '.git/worktrees/worktree/claude-stop-hook'));
    expect(existsSync(join(cwd, '.git/claude-stop-hook'))).toBe(false);
  });
});

/**
 * A clone of a repository standing in for GitHub, `upstream`, both on `main` with one commit, so
 * the clone has an `origin/main`.
 */
function cloned() {
  const upstream = repository();
  git(upstream, 'checkout', '--quiet', 'main');
  const cwd = join(folder(), 'clone');
  git(upstream, 'clone', '--quiet', upstream, cwd);
  return { upstream, cwd };
}

/** Commits `files` to main in `upstream`, as a pull request merged by someone else. */
function merge(upstream: string, files: Readonly<Record<string, string>>) {
  write(upstream, files);
  commit(upstream, 'a pull request merged into main');
}

/** Runs `git merge` in `cwd` with `args`, as the test's own user. */
function gitMerge(cwd: string, ...args: readonly string[]) {
  return spawnSync('git', [...AS_TEST, 'merge', '--quiet', ...args], { cwd, encoding: 'utf8' });
}

const MERGED = { 'src/merged.ts': 'export const merged = 1;\n' };
/** A file of two exports, far enough apart for git to merge a change to each. */
function twoLines(a: number, b: number) {
  return `export const a = ${a};\n\nexport const b = ${b};\n`;
}

/** The git commands run while `run` runs, as `GIT_TRACE` names them. */
function gitCommands(run: () => void) {
  const trace = join(folder(), 'trace');
  const before = process.env.GIT_TRACE;
  process.env.GIT_TRACE = trace;
  try {
    run();
  } finally {
    if (before === undefined) delete process.env.GIT_TRACE;
    else process.env.GIT_TRACE = before;
  }
  if (!existsSync(trace)) return [];
  return readFileSync(trace, 'utf8')
    .split('\n')
    .flatMap((line) => /trace: built-in: git (\S+)/.exec(line)?.[1] ?? []);
}

// Each case moves the session's working copy onto a newer origin/main, which it didn't write. The
// owner decided the rule on #476: a file only main changed doesn't count.
describe('changes, when origin/main moves', { timeout: 60_000 }, () => {
  it('counts no file at a stop right after a fast-forward pull with no other change, and says it pulled', () => {
    const { upstream, cwd } = cloned();
    recordStart(cwd, 'session-1');
    merge(upstream, { ...MERGED, 'src/keep.ts': 'export const keep = 2;\n' });

    git(cwd, 'pull', '--quiet', '--ff-only');

    expect(atStop(cwd, 'session-1')).toStrictEqual({
      root: cwd,
      since: SINCE_LAST_STOP,
      files: [],
      recent: [],
      pulled: true,
      interrupted: false,
    });
    // Marked as started, since lint and the type check run: killed there, the next stop says so.
    write(cwd, { 'src/rate.ts': 'export const rate = 1;\n' });
    expect(finishedStop(cwd, 'session-1')).toMatchObject({
      files: ['src/rate.ts'],
      pulled: false,
      interrupted: true,
    });
  });

  it('leaves out a file two pulls changed, with a stop that passed between them', () => {
    const { upstream, cwd } = cloned();
    recordStart(cwd, 'session-1');
    merge(upstream, MERGED);
    git(cwd, 'pull', '--quiet', '--ff-only');
    passingStop(cwd, 'session-1');
    merge(upstream, { 'src/merged.ts': 'export const merged = 2;\n' });

    git(cwd, 'pull', '--quiet', '--ff-only');

    expect(finishedStop(cwd, 'session-1')).toMatchObject({ files: [], pulled: true });
  });

  it('asks git for no merge base at a stop at which HEAD hasn’t moved since the last that passed, but does once it has', () => {
    const { upstream, cwd } = cloned();
    recordStart(cwd, 'session-1');
    write(cwd, { 'src/grade.ts': 'export const grade = 1;\n' });

    expect(gitCommands(() => passingStop(cwd, 'session-1'))).not.toContain('merge-base');

    merge(upstream, MERGED);
    git(cwd, 'pull', '--quiet', '--ff-only');
    expect(gitCommands(() => stopAt(cwd, 'session-1'))).toContain('merge-base');
  });

  it('counts only the edits at a stop after a pull with uncommitted edits, not the pull, nor an edit an earlier stop saw', () => {
    const { upstream, cwd } = cloned();
    recordStart(cwd, 'session-1');
    write(cwd, { 'src/seen.ts': 'export const seen = 1;\n' });
    passingStop(cwd, 'session-1');
    merge(upstream, MERGED);

    write(cwd, { 'src/keep.ts': 'export const keep = 2;\n' });
    git(cwd, 'pull', '--quiet', '--ff-only');
    write(cwd, { 'src/rate.ts': 'export const rate = 1;\n' });

    expect(finishedStop(cwd, 'session-1')).toMatchObject({
      files: ['src/keep.ts', 'src/rate.ts'],
      recent: ['src/keep.ts', 'src/rate.ts'],
      pulled: true,
    });
  });

  it('still checks what changed before a pull at a stop whose checks didn’t pass, without the pull’s files', () => {
    const { upstream, cwd } = cloned();
    recordStart(cwd, 'session-1');
    write(cwd, { 'src/grade.ts': 'export const grade = 1;\n' });
    stopAt(cwd, 'session-1');
    merge(upstream, MERGED);

    git(cwd, 'pull', '--quiet', '--ff-only');
    expect(stopAt(cwd, 'session-1')).toStrictEqual({
      root: cwd,
      since: SINCE_PASSED,
      files: ['src/grade.ts'],
    });

    write(cwd, { 'src/fix.ts': 'export const fix = 1;\n' });
    expect(stopAt(cwd, 'session-1')).toStrictEqual({
      root: cwd,
      since: SINCE_PASSED,
      files: ['src/fix.ts', 'src/grade.ts'],
    });
  });

  it('counts the branch’s files not yet checked, and the files both sides changed, at a stop after rebasing onto main', () => {
    const { upstream, cwd } = cloned();
    write(upstream, { 'src/shared.ts': twoLines(1, 1) });
    commit(upstream, 'a file both change');
    git(cwd, 'pull', '--quiet', '--ff-only');
    git(cwd, 'checkout', '--quiet', '-b', 'work');
    recordStart(cwd, 'unchecked');
    write(cwd, { 'src/grade.ts': 'export const grade = 1;\n', 'src/shared.ts': twoLines(1, 2) });
    commit(cwd, 'the branch’s own work');
    passingStop(cwd, 'checked');
    merge(upstream, { ...MERGED, 'src/shared.ts': twoLines(2, 1) });

    git(cwd, 'fetch', '--quiet');
    git(cwd, 'rebase', '--quiet', 'origin/main');

    expect(readFileSync(join(cwd, 'src/shared.ts'), 'utf8')).toBe(twoLines(2, 2));
    expect(stopAt(cwd, 'unchecked')).toMatchObject({ files: ['src/grade.ts', 'src/shared.ts'] });
    expect(stopAt(cwd, 'checked')).toMatchObject({ files: ['src/shared.ts'] });
  });

  it('counts the file the session resolved, and not the merge’s others, at a stop after a merge of main with a conflict', () => {
    const { upstream, cwd } = cloned();
    git(cwd, 'checkout', '--quiet', '-b', 'work');
    recordStart(cwd, 'session-1');
    write(cwd, { 'src/keep.ts': 'export const keep = 2;\n' });
    commit(cwd, 'the branch’s own work');
    passingStop(cwd, 'session-1');
    merge(upstream, { ...MERGED, 'src/keep.ts': 'export const keep = 3;\n' });
    git(cwd, 'fetch', '--quiet');

    expect(gitMerge(cwd, '--no-edit', 'origin/main').status).not.toBe(0);
    write(cwd, { 'src/keep.ts': 'export const keep = 5;\n' });
    commit(cwd, 'merge main');

    expect(stopAt(cwd, 'session-1')).toMatchObject({ files: ['src/keep.ts'] });
  });

  it('counts a change of the session’s own that a merge of main replaced with main’s version', () => {
    const { upstream, cwd } = cloned();
    git(cwd, 'checkout', '--quiet', '-b', 'work');
    recordStart(cwd, 'session-1');
    write(cwd, { 'src/keep.ts': 'export const keep = 2;\n' });
    commit(cwd, 'the branch’s own work');
    passingStop(cwd, 'session-1');
    merge(upstream, { ...MERGED, 'src/keep.ts': 'export const keep = 3;\n' });
    git(cwd, 'fetch', '--quiet');

    expect(gitMerge(cwd, '--no-edit', '-X', 'theirs', 'origin/main').status).toBe(0);

    expect(readFileSync(join(cwd, 'src/keep.ts'), 'utf8')).toBe('export const keep = 3;\n');
    expect(stopAt(cwd, 'session-1')).toMatchObject({ files: ['src/keep.ts'] });
  });

  it('counts the files two branches differ in, but not what main changed between their bases, at a stop after a checkout of a branch on a newer main', () => {
    const { upstream, cwd } = cloned();
    git(cwd, 'checkout', '--quiet', '-b', 'work');
    recordStart(cwd, 'session-1');
    write(cwd, { 'src/grade.ts': 'export const grade = 1;\n' });
    commit(cwd, 'the branch’s own work');
    passingStop(cwd, 'session-1');
    merge(upstream, MERGED);
    git(cwd, 'fetch', '--quiet');

    git(cwd, 'checkout', '--quiet', '-b', 'other', 'origin/main');
    write(cwd, { 'src/other.ts': 'export const other = 1;\n' });
    commit(cwd, 'another branch’s work');

    expect(stopAt(cwd, 'session-1')).toMatchObject({ files: ['src/grade.ts', 'src/other.ts'] });
  });

  it('counts every file that differs from the last stop that passed when the merge base doesn’t descend from that stop’s, as after a checkout of a branch on an older main', () => {
    const { upstream, cwd } = cloned();
    const older = git(cwd, 'rev-parse', 'HEAD').trim();
    merge(upstream, MERGED);
    git(cwd, 'pull', '--quiet', '--ff-only');
    git(cwd, 'checkout', '--quiet', '-b', 'work');
    recordStart(cwd, 'session-1');
    write(cwd, { 'src/grade.ts': 'export const grade = 1;\n' });
    commit(cwd, 'the branch’s own work');
    passingStop(cwd, 'session-1');

    git(cwd, 'checkout', '--quiet', '-b', 'old', older);

    expect(finishedStop(cwd, 'session-1')).toMatchObject({
      files: ['src/grade.ts', 'src/merged.ts'],
      pulled: false,
    });
  });

  it('keeps comparing a first stop with no record with the merge base as main moves, without what main brought', () => {
    const { upstream, cwd } = cloned();
    git(cwd, 'checkout', '--quiet', '-b', 'work');
    write(cwd, { 'src/grade.ts': 'export const grade = 1;\n' });
    commit(cwd, 'the branch’s own work');
    expect(stopAt(cwd, 'session-1')).toMatchObject({ since: SINCE_MAIN, files: ['src/grade.ts'] });
    merge(upstream, MERGED);

    git(cwd, 'pull', '--quiet', '--rebase', 'origin', 'main');
    expect(stopAt(cwd, 'session-1')).toStrictEqual({
      root: cwd,
      since: SINCE_MAIN,
      files: ['src/grade.ts'],
    });
  });

  it('leaves out the session’s own commits once it pushes them to origin/main, the case the README names', () => {
    const { cwd } = cloned();
    recordStart(cwd, 'session-1');
    write(cwd, { 'src/grade.ts': 'export const grade = 1;\n' });
    commit(cwd, 'committed on main');

    git(cwd, 'push', '--quiet', 'origin', 'HEAD:refs/heads/pushed');
    git(cwd, 'update-ref', 'refs/remotes/origin/main', 'HEAD');

    expect(stopAt(cwd, 'session-1')).toMatchObject({ files: [] });
  });

  it('counts no pull after a stop that was killed', () => {
    const { upstream, cwd } = cloned();
    recordStart(cwd, 'session-1');
    write(cwd, { 'src/grade.ts': 'export const grade = 1;\n' });
    atStop(cwd, 'session-1');
    merge(upstream, MERGED);

    git(cwd, 'pull', '--quiet', '--ff-only');

    expect(finishedStop(cwd, 'session-1')).toMatchObject({
      files: [],
      pulled: true,
      interrupted: true,
    });
  });

  it('counts a pull as a change with a record that names no commit git knows, or none, as an older hook’s', () => {
    const { upstream, cwd } = cloned();
    for (const session of ['older', 'unknown']) recordStart(cwd, session);
    const records = join(cwd, '.git/claude-stop-hook');
    const [tree = ''] = readFileSync(join(records, 'older'), 'utf8').split('\n');
    writeFileSync(join(records, 'older'), tree);
    writeFileSync(join(records, 'unknown'), `${tree}\nhead ${'a'.repeat(40)}`);
    merge(upstream, MERGED);

    git(cwd, 'pull', '--quiet', '--ff-only');

    for (const session of ['older', 'unknown']) {
      expect(stopAt(cwd, session)).toMatchObject({ files: ['src/merged.ts'] });
    }
  });

  it('counts what pulls brought at every stop after an older hook’s record until one passes, recording that `checked` has no known commit', () => {
    const { upstream, cwd } = cloned();
    recordStart(cwd, 'session-1');
    const record = join(cwd, '.git/claude-stop-hook/session-1');
    const [tree = ''] = readFileSync(record, 'utf8').split('\n');
    writeFileSync(record, tree);
    merge(upstream, MERGED);
    git(cwd, 'pull', '--quiet', '--ff-only');
    expect(stopAt(cwd, 'session-1')).toMatchObject({ files: ['src/merged.ts'] });
    expect(readFileSync(record, 'utf8')).toMatch(
      /^[0-9a-f]{40}\n[0-9a-f]{40}\nhead [0-9a-f]{40}\nchecked-head none$/,
    );
    merge(upstream, { 'src/later.ts': 'export const later = 1;\n' });

    git(cwd, 'pull', '--quiet', '--ff-only');

    expect(stopAt(cwd, 'session-1')).toMatchObject({
      files: ['src/later.ts', 'src/merged.ts'],
    });
  });

  it('takes no branch named `none` for the commit of an older hook’s `checked`', () => {
    const { upstream, cwd } = cloned();
    git(cwd, 'branch', '--quiet', 'none');
    recordStart(cwd, 'session-1');
    const record = join(cwd, '.git/claude-stop-hook/session-1');
    const [tree = ''] = readFileSync(record, 'utf8').split('\n');
    writeFileSync(record, tree);
    write(cwd, { 'src/grade.ts': 'export const grade = 1;\n' });
    stopAt(cwd, 'session-1');
    expect(readFileSync(record, 'utf8')).toMatch(/\nchecked-head none$/);
    merge(upstream, MERGED);

    git(cwd, 'pull', '--quiet', '--ff-only');

    expect(stopAt(cwd, 'session-1')).toMatchObject({ files: ['src/grade.ts', 'src/merged.ts'] });
  });

  it('takes no branch named `undefined` for a commit it doesn’t know, nor for origin/main', () => {
    const { upstream, cwd } = cloned();
    git(cwd, 'branch', '--quiet', 'undefined');
    recordStart(cwd, 'older');
    const record = join(cwd, '.git/claude-stop-hook/older');
    const [tree = ''] = readFileSync(record, 'utf8').split('\n');
    writeFileSync(record, tree);
    recordStart(cwd, 'no-main');
    merge(upstream, MERGED);
    git(cwd, 'pull', '--quiet', '--ff-only');

    expect(stopAt(cwd, 'older')).toMatchObject({ files: ['src/merged.ts'] });

    git(cwd, 'update-ref', '-d', 'refs/remotes/origin/main');
    git(cwd, 'branch', '--quiet', '--force', 'undefined', 'HEAD');
    expect(stopAt(cwd, 'no-main')).toMatchObject({ files: ['src/merged.ts'] });
  });

  it('counts every file that differs once HEAD shares no commit with origin/main', () => {
    const { upstream, cwd } = cloned();
    recordStart(cwd, 'session-1');
    merge(upstream, MERGED);
    git(cwd, 'fetch', '--quiet');
    // A name git could take for the commit it can't find.
    git(cwd, 'branch', '--quiet', 'undefined', 'origin/main');

    git(cwd, 'checkout', '--quiet', '--orphan', 'unrelated', 'origin/main');
    commit(cwd, 'a history of its own');

    expect(stopAt(cwd, 'session-1')).toMatchObject({ files: ['src/merged.ts'] });
  });

  it('compares trees once at a stop after a passing one, also when the session has committed', () => {
    const { cwd } = cloned();
    recordStart(cwd, 'session-1');
    /** How often git compares two trees at a passing stop. */
    function comparisons() {
      return gitCommands(() => passingStop(cwd, 'session-1')).filter((name) => name === 'diff');
    }

    write(cwd, { 'src/grade.ts': 'export const grade = 1;\n' });
    expect(comparisons()).toHaveLength(1);

    write(cwd, { 'src/rate.ts': 'export const rate = 1;\n' });
    commit(cwd, 'the session’s own work');
    expect(comparisons()).toHaveLength(1);
  });

  it('uses origin/main only, never a local main, for what a pull brought', () => {
    const cwd = repository();
    recordStart(cwd, 'session-1');
    git(cwd, 'checkout', '--quiet', 'main');
    write(cwd, MERGED);
    commit(cwd, 'on the local main');
    git(cwd, 'checkout', '--quiet', 'work');

    expect(gitMerge(cwd, '--ff-only', 'main').status).toBe(0);

    expect(stopAt(cwd, 'session-1')).toMatchObject({ files: ['src/merged.ts'] });
  });

  it('has nothing to compare with when the branch shares no commit with main', () => {
    const { cwd } = cloned();
    git(cwd, 'checkout', '--quiet', '--orphan', 'unrelated');
    commit(cwd, 'a history of its own');

    expect(stopAt(cwd, 'session-1')).toStrictEqual({ root: cwd, since: undefined });
  });
});

describe('importersOf', { timeout: 60_000 }, () => {
  it('finds the files that import a file directly, relative or through @/, committed or new', () => {
    const cwd = repository();
    write(cwd, {
      'tsconfig.json': JSON.stringify({ compilerOptions: { paths: { '@/*': ['./src/*'] } } }),
      'src/list/list.testing.ts': 'export const listed = 1;\n',
      'app/room/Room.motion.browser.test.tsx': "import { listed } from '@/list/list.testing';\n",
      'src/table/table.testing.ts': "export { listed } from '../list/list.testing';\n",
      'src/table/Table.test.ts': "import { listed } from './table.testing.ts';\n",
      'app/room/Unrelated.browser.test.tsx': '// Mentions list.testing, imports nothing.\n',
    });
    commit(cwd, 'a helper');
    write(cwd, {
      'src/other/Other.stories.tsx': "import { listed } from '../list/list.testing';\n",
    });

    expect(importersOf(cwd, 'src/list/list.testing.ts').toSorted()).toStrictEqual([
      'app/room/Room.motion.browser.test.tsx',
      'src/other/Other.stories.tsx',
      'src/table/table.testing.ts',
    ]);
    expect(importersOf(cwd, 'src/table/Table.test.ts')).toStrictEqual([]);
  });

  it('says why rev-dep failed', () => {
    const cwd = repository();

    expect(() => importersOf(cwd, 'src/missing.ts')).toThrow(/^rev-dep imported-by failed: /);
  });
});
