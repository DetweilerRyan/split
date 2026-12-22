import { chmodSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it, onTestFinished } from 'vitest';

import { branched, runIn, write } from './changed-tests.testing.ts';

// One suite's program, since what it does when git fails is the same for each.
const program = fileURLToPath(new URL('./story-tests.ts', import.meta.url));

/** A folder with a git that can't list files, and otherwise runs the machine's. */
function gitThatListsNothing() {
  const folder = mkdtempSync(join(tmpdir(), 'splitsmart-changed-tests-fakes-'));
  onTestFinished(() => rmSync(folder, { recursive: true }));
  write(folder, {
    git: `#!/bin/sh
case " $* " in *' ls-files '*) echo 'fatal: index file corrupt' >&2; exit 128 ;; esac
PATH=\${PATH#*:} exec git "$@"
`,
  });
  chmodSync(join(folder, 'git'), 0o755);
  return folder;
}

describe('runChanged', () => {
  // Read as an empty list, a failure would choose nothing, and pass.
  it('fails, saying why, when git can’t list the files', () => {
    const cwd = branched('test:stories', {
      'app/cafe/Menu.tsx': 'export const Menu = 1;\n',
      'app/cafe/Menu.stories.tsx': "import { Menu } from './Menu';\nMenu;\n",
    });
    write(cwd, { 'app/cafe/Menu.tsx': 'export const Menu = 2;\n' });

    const { status, stdout, stderr } = runIn(cwd, program, gitThatListsNothing());

    expect(status).toBe(1);
    expect(stdout).toBe('');
    expect(stderr).toContain('failed: fatal: index file corrupt');
  });
});
