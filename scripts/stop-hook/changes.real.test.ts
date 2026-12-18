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

import { describe, expect, it, onTestFinished } from 'vitest';

import {
  atStop,
  finished,
  formatted,
  gated,
  importersOf,
  passed,
  recordStart,
  recordsFolder,
  repositoryOf,
  wasGated,
} from './changes.ts';

function write(cwd: string, files: Readonly<Record<string, string>>) {
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(cwd, path)), { recursive: true });
    writeFileSync(join(cwd, path), content);
  }
}

function git(cwd: string, ...args: readonly string[]) {
  const result = spawnSync('git', args, { cwd, encoding: 'utf8' });
  if (result.status !== 0) throw new Error(result.stderr);
  return result.stdout;
}

function commit(cwd: string, message: string) {
  git(cwd, 'add', '.');
  git(cwd, '-c', 'user.name=Test', '-c', 'user.email=test@example.com', 'commit', '-qm', message);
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
  const { recent: _recent, interrupted, ...rest } = stop;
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
    expect(readFileSync(record, 'utf8')).toMatch(/^[0-9a-f]{40}$/);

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
    expect(readFileSync(record, 'utf8')).toMatch(/^[0-9a-f]{40}$/);

    writeFileSync(record, 'a'.repeat(64));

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

  it('keeps its records in a worktree’s own git folder', () => {
    const cwd = repository();
    const worktree = join(folder(), 'worktree');
    git(cwd, 'worktree', 'add', '--quiet', worktree, 'main');

    expect(recordsFolder(worktree)).toBe(join(cwd, '.git/worktrees/worktree/claude-stop-hook'));
    expect(existsSync(join(cwd, '.git/claude-stop-hook'))).toBe(false);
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
