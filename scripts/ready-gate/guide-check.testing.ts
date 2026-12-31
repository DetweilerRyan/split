// What the real tests of the ready gate share: a throwaway git repository, and the real git.

import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { onTestFinished } from 'vitest';

import type { Output } from './guide-check.ts';

/** Runs the real `program` in `cwd`, as the gate's entry point does. */
export function run(program: string, args: readonly string[], cwd: string, input?: string): Output {
  const { status, stdout, stderr } = spawnSync(program, args, { cwd, input, encoding: 'utf8' });
  return { status, stdout, stderr };
}

/**
 * A git repository in a folder of its own, deleted when the test ends, with a commit on `main`
 * that holds `files`. Its `git` runs a git command there, as someone a runner hasn't, and gives
 * what it printed.
 */
export function throwawayRepository(files: Readonly<Record<string, string>>) {
  const cwd = mkdtempSync(join(tmpdir(), 'ready-gate-'));
  onTestFinished(() => rmSync(cwd, { recursive: true, force: true }));
  function git(...args: readonly string[]): string {
    const who = ['-c', 'user.name=Clerk', '-c', 'user.email=clerk@example.test'];
    const { status, stdout, stderr } = run(
      'git',
      [...who, '-c', 'commit.gpgsign=false', ...args],
      cwd,
    );
    if (status !== 0) throw new Error(`git ${args.join(' ')} failed: ${stderr}`);
    return stdout.trim();
  }
  function write(written: Readonly<Record<string, string>>) {
    for (const [path, content] of Object.entries(written)) {
      mkdirSync(dirname(join(cwd, path)), { recursive: true });
      writeFileSync(join(cwd, path), content);
    }
  }
  /** Writes `written` and commits it, with everything else that changed. */
  function commit(written: Readonly<Record<string, string>>, message = 'Change') {
    write(written);
    git('add', '--all');
    git('commit', '--quiet', '--message', message);
  }
  git('init', '--quiet', '--initial-branch', 'main');
  commit(files, 'Start');
  return { cwd, git, commit };
}
