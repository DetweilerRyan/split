import { spawnSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it, onTestFinished } from 'vitest';

import mutationConfig from './stop-hook/vitest.mutation.config.ts';

const root = fileURLToPath(new URL('..', import.meta.url));

// What a tooling test does: it commits in a repository of its own, which git finds by the folder
// it's run in. It also writes down which `GIT_*` variables it was left.
const commits = `import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { it } from 'vitest';

it('commits in a repository of its own', () => {
  const names = Object.keys(process.env).filter((name) => name.startsWith('GIT_'));
  writeFileSync(join(import.meta.dirname, 'left.json'), JSON.stringify(names));
  const cwd = join(import.meta.dirname, 'own');
  mkdirSync(cwd);
  writeFileSync(join(cwd, 'own.txt'), 'own');
  for (const args of [
    ['init', '--quiet', '--initial-branch=main'],
    ['config', 'user.name', 'Own'],
    ['config', 'user.email', 'own@example.com'],
    ['add', '.'],
    ['commit', '--quiet', '--message=own'],
    ['checkout', '--quiet', '-b', 'own'],
  ]) execFileSync('git', args, { cwd });
});
`;

/**
 * A temporary root for one of this repository's Vitest configs: its packages, the setup files at
 * the paths the configs name, and the test above at `file`.
 */
function configured(file: string) {
  const cwd = mkdtempSync(join(tmpdir(), 'splitsmart-git-environment-'));
  onTestFinished(() => rmSync(cwd, { recursive: true }));
  mkdirSync(join(cwd, 'scripts/stop-hook'), { recursive: true });
  for (const path of [
    'node_modules',
    'scripts/git-environment.setup.ts',
    'scripts/property-soak',
    'scripts/stop-hook/mutation.setup.ts',
  ]) {
    symlinkSync(join(root, path), join(cwd, path));
  }
  writeFileSync(join(cwd, file), commits);
  return cwd;
}

/**
 * The whole environment of each program these tests start. They pass on nothing they inherit but
 * `PATH`, so they can't reach the real checkout even when the setup file they check is missing.
 */
function environment(home: string) {
  return { PATH: process.env.PATH, HOME: home, NODE_ENV: 'test' } as const;
}

function git(cwd: string, ...args: readonly string[]) {
  const result = spawnSync('git', args, { cwd, encoding: 'utf8', env: environment(cwd) });
  if (result.status !== 0) throw new Error(result.stderr);
  return result.stdout;
}

/** A repository standing in for the real checkout, with a commit, and a file only its index has. */
function checkout(cwd: string) {
  mkdirSync(cwd);
  writeFileSync(join(cwd, 'committed.txt'), 'committed');
  git(cwd, 'init', '--quiet', '--initial-branch=main');
  git(cwd, 'add', '.');
  git(cwd, '-c', 'user.name=A', '-c', 'user.email=a@example.com', 'commit', '-qm', 'base');
  writeFileSync(join(cwd, 'staged.txt'), 'staged');
  git(cwd, 'add', '.');
  unlinkSync(join(cwd, 'staged.txt'));
  return cwd;
}

/** What a stray git command could change in the repository at `cwd`. */
function state(cwd: string) {
  return {
    head: readFileSync(join(cwd, '.git/HEAD'), 'utf8'),
    index: git(cwd, 'ls-files', '--stage'),
    refs: git(cwd, 'for-each-ref'),
    config: readFileSync(join(cwd, '.git/config'), 'utf8'),
  };
}

// Each test starts Vitest.
describe('git-environment.setup.ts', { timeout: 60_000 }, () => {
  it.each([
    ['vitest.tooling.config.ts', 'scripts/commits.test.ts', []],
    ['vitest.tooling-real.config.ts', 'scripts/commits.real.test.ts', []],
    [
      'scripts/stop-hook/vitest.mutation.config.ts',
      'scripts/stop-hook/commits.test.ts',
      // mutation.setup.ts sets this one, which must outlast the clearing.
      ['GIT_CEILING_DIRECTORIES'],
    ],
  ])('keeps the repository a git hook names from the tests %s runs', (config, file, left) => {
    const cwd = configured(file);
    const real = checkout(join(cwd, 'checkout'));
    const before = state(real);

    const result = spawnSync(
      join(root, 'node_modules/.bin/vitest'),
      ['run', '-c', join(root, config), '--root', cwd, '--coverage.enabled=false', file],
      {
        cwd,
        encoding: 'utf8',
        env: {
          ...environment(cwd),
          GIT_DIR: join(real, '.git'),
          GIT_INDEX_FILE: join(real, '.git/index'),
          GIT_PREFIX: '',
        },
      },
    );

    expect(state(real)).toStrictEqual(before);
    expect(JSON.parse(readFileSync(join(cwd, dirname(file), 'left.json'), 'utf8'))).toStrictEqual(
      left,
    );
    expect(result.status, `${result.stdout}${result.stderr}`).toBe(0);
  });

  // Run side by side, as Vitest does by default, the two usually still end in the right order, so
  // the test above wouldn't notice.
  it('runs before mutation.setup.ts, which sets a variable it would clear', () => {
    expect(mutationConfig.test?.sequence).toStrictEqual({ setupFiles: 'list' });
    expect(mutationConfig.test?.setupFiles).toStrictEqual([
      'scripts/git-environment.setup.ts',
      'scripts/stop-hook/mutation.setup.ts',
    ]);
  });
});
