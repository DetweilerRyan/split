import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it, onTestFinished } from 'vitest';

const script = fileURLToPath(new URL('./mutation.ts', import.meta.url));

function git(cwd: string, ...args: readonly string[]) {
  const result = spawnSync('git', args, { cwd, encoding: 'utf8' });
  if (result.status !== 0) throw new Error(result.stderr);
}

/** A git repository with no commit yet, on `main`. */
function repository() {
  const cwd = mkdtempSync(join(tmpdir(), 'splitsmart-mutation-test-'));
  onTestFinished(() => rmSync(cwd, { recursive: true }));
  git(cwd, 'init', '--quiet', '--initial-branch=main');
  return cwd;
}

describe('mutation', () => {
  // Both repositories are the test's own, and neither has a Stryker to start.
  it('compares in the repository it runs in, not the one a git hook’s GIT_DIR names', () => {
    const cwd = repository();
    const identity = ['-c', 'user.name=Test', '-c', 'user.email=test@example.com'];
    git(cwd, ...identity, 'commit', '--quiet', '--allow-empty', '-m', 'base');

    const { status, stdout, stderr } = spawnSync(process.execPath, [script, '--changed'], {
      cwd,
      env: { ...process.env, GIT_DIR: join(repository(), '.git') },
      encoding: 'utf8',
    });

    expect({ status, stdout, stderr }).toStrictEqual({
      status: 0,
      stdout: `Mutation-testing the changed lines of oxCrap.
No changed code in scripts/oxcrap/ to mutation-test.
Mutation-testing the changed lines of the Stop hook.
No changed code in scripts/stop-hook/ to mutation-test.
`,
      stderr: '',
    });
  });
});
