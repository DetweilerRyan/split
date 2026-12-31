import { spawnSync } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { throwawayRepository } from './guide-check.testing.ts';

const hook = fileURLToPath(new URL('ready-gate.ts', import.meta.url));
const URL_12 = 'https://example.test/post/depot/pull/12';
const HOW =
  'Have the guide reviewer check the branch, then put the last line of its report in the description. docs/delivery/reviewing-work.md#the-guide-check says how.';

/**
 * A repository whose branch `parcels` changes code since `main`, with a fake `gh` first on the
 * path. The fake records what it was asked, and answers with pull request 12 of that branch, whose
 * description is `body`, or fails with `failure`.
 */
function sortingOffice() {
  const { cwd, git, commit } = throwawayRepository({ 'src/ledger.ts': 'first\n', 'README.md': '' });
  git('checkout', '--quiet', '-b', 'parcels');
  commit({ 'src/ledger.ts': 'FIRST\n' });
  const bin = join(cwd, '.git', 'fake-bin');
  mkdirSync(bin);
  writeFileSync(
    join(bin, 'gh'),
    '#!/bin/sh\necho "$*" >> "$0.asked"\nif [ -f "$0.failure" ]; then cat "$0.failure" >&2; exit 1; fi\ncat "$0.answer"\n',
  );
  chmodSync(join(bin, 'gh'), 0o755);
  function describedBy(body: string) {
    const pullRequest = {
      url: URL_12,
      body,
      baseRefOid: git('rev-parse', 'main'),
      headRefOid: git('rev-parse', 'parcels'),
    };
    writeFileSync(join(bin, 'gh.answer'), JSON.stringify(pullRequest));
  }
  /** The script and what it imports of ours, copied to where no package is installed. */
  function withoutPackages(): string {
    const scripts = join(cwd, '.git', 'scripts');
    for (const name of ['ready-gate', 'repository-variables.ts', 'spawned.ts']) {
      cpSync(fileURLToPath(new URL(`../${name}`, import.meta.url)), join(scripts, name), {
        recursive: true,
      });
    }
    return join(scripts, 'ready-gate', 'ready-gate.ts');
  }
  function failing(failure: string) {
    writeFileSync(join(bin, 'gh.failure'), failure);
  }
  /** Runs the gate's `script` with `args`, and `stdin` on its standard input, from `from`. */
  function gate(args: readonly string[], stdin: string, from = cwd, script = hook) {
    const env = {
      ...process.env,
      PATH: `${bin}${delimiter}${process.env.PATH}`,
      FORCE_COLOR: '0',
      NO_COLOR: '1',
    };
    const { status, stdout, stderr } = spawnSync(process.execPath, [script, ...args], {
      cwd: from,
      input: stdin,
      env,
      encoding: 'utf8',
    });
    return { status, stdout, stderr };
  }
  /** What the hook does before a Bash call of `command`, in a session whose folder is `from`. */
  function before(command: string, from = cwd, script = hook) {
    const input = {
      hook_event_name: 'PreToolUse',
      tool_name: 'Bash',
      cwd: from,
      tool_input: { command },
    };
    // Run from another folder: the input, not the hook's own folder, says where the session is.
    return gate([], JSON.stringify(input), join(from, '..'), script);
  }
  function asked(): string {
    return existsSync(join(bin, 'gh.asked')) ? readFileSync(join(bin, 'gh.asked'), 'utf8') : '';
  }
  return { cwd, git, commit, describedBy, failing, withoutPackages, gate, before, asked };
}

const VIEW = 'pr view 12 --json url,body,baseRefOid,headRefOid\n';

describe('the ready gate, as a hook', () => {
  it('refuses gh pr ready inside a longer line when the description has no guide check', () => {
    const { describedBy, before, asked } = sortingOffice();
    describedBy('## Verification\n\nEvery check passed.\n');

    expect(before('git push 2>&1 | tail -1 && gh pr ready 12; echo "done"')).toStrictEqual({
      status: 2,
      stdout: '',
      stderr: `The ready gate refused \`gh pr ready\`. The description of pull request "${URL_12}" records no guide check of its code as it is now. It has no "Guide check:" line. ${HOW}\n`,
    });
    expect(asked()).toBe(VIEW);
  });

  it('allows it once the description carries the line the script prints for the branch', () => {
    const { describedBy, gate, before } = sortingOffice();
    const line = gate(['--line', 'main'], '');
    expect({ ...line, stdout: line.stdout.replace(/[0-9a-f]{40}/, '<id>') }).toStrictEqual({
      status: 0,
      stdout: 'Guide check: <id>\n',
      stderr: '',
    });
    describedBy(`## Verification\n\n- ${line.stdout}`);

    expect(before('gh pr ready 12')).toStrictEqual({ status: 0, stdout: '', stderr: '' });
  });

  it('still allows it after a commit that changes only Markdown', () => {
    const { commit, describedBy, gate, before } = sortingOffice();
    const line = gate(['--line', 'main'], '').stdout;
    commit({ 'README.md': 'How parcels are sorted.\n' });
    describedBy(`- ${line}`);

    expect(before('gh pr ready 12')).toStrictEqual({ status: 0, stdout: '', stderr: '' });
  });

  it('refuses it again after a commit that changes code', () => {
    const { commit, describedBy, gate, before } = sortingOffice();
    const line = gate(['--line', 'main'], '').stdout;
    commit({ 'src/ledger.ts': 'FIRST\nSECOND\n' });
    describedBy(`- ${line}`);

    expect(before('gh pr ready 12')).toStrictEqual({
      status: 2,
      stdout: '',
      stderr: `The ready gate refused \`gh pr ready\`. The description of pull request "${URL_12}" records no guide check of its code as it is now. Its "Guide check:" line names another diff: the code changed after that check. ${HOW}\n`,
    });
  });

  it('reads the pull request of the folder a cd moved to, when the call names none', () => {
    const { cwd, describedBy, before, asked } = sortingOffice();
    describedBy('');

    expect(before(`cd ${cwd} && gh pr ready`, join(cwd, '..'))).toStrictEqual({
      status: 2,
      stdout: '',
      stderr: `The ready gate refused \`gh pr ready\`. The description of pull request "${URL_12}" records no guide check of its code as it is now. It has no "Guide check:" line. ${HOW}\n`,
    });
    expect(asked()).toBe('pr view --json url,body,baseRefOid,headRefOid\n');
  });

  it.each([
    'gh pr ready 12 --undo',
    'cd /tmp && gh pr ready --undo 12 | cat',
    'echo "then run gh pr ready 12"',
    'git log # gh pr ready 12',
    "cat > steps.md <<'END'\ngh pr ready 12\nEND",
    'gh pr view 12 --json isDraft',
    'echo ready',
  ])('lets %j run without asking gh', (command) => {
    const { describedBy, before, asked } = sortingOffice();
    describedBy('');

    expect(before(command)).toStrictEqual({ status: 0, stdout: '', stderr: '' });
    expect(asked()).toBe('');
  });

  it('refuses when gh fails, with what gh said', () => {
    const { cwd, failing, before } = sortingOffice();
    failing('error connecting to api.example.test\n');

    expect(before('gh pr ready 12')).toStrictEqual({
      status: 2,
      stdout: '',
      stderr: `The ready gate refused \`gh pr ready\`. It couldn't read the pull request: \`gh ${VIEW.trim()}\` failed in "${cwd}": error connecting to api.example.test\n`,
    });
  });

  it('refuses gh pr ready where its packages aren’t installed', () => {
    const { cwd, describedBy, withoutPackages, before } = sortingOffice();
    describedBy('');

    const { status, stdout, stderr } = before('gh pr ready 12', cwd, withoutPackages());

    expect({ status, stdout }).toStrictEqual({ status: 2, stdout: '' });
    // After its own words comes Node's account of the import that failed.
    expect(stderr).toMatch(
      /^The ready gate refused `gh pr ready`, since the gate itself failed: [\s\S]*Cannot find package 'zod'/,
    );
  });

  it('lets any other command run where its packages aren’t installed', () => {
    const { cwd, withoutPackages, before } = sortingOffice();

    expect(before('npm ci && echo ready', cwd, withoutPackages())).toStrictEqual({
      status: 0,
      stdout: '',
      stderr: '',
    });
  });

  it('lets a call run when its input isn’t the JSON a hook is sent', () => {
    const { gate } = sortingOffice();

    const { status, stdout, stderr } = gate([], 'gh pr ready 12');

    expect({ status, stdout }).toStrictEqual({ status: 0, stdout: '' });
    // After its own words comes the JSON parser's.
    expect(stderr).toMatch(
      /^The ready gate couldn't read its input as JSON, so it let the call run: .+\n$/,
    );
  });
});

describe('the ready gate, asked for the line', () => {
  it('says a branch that changes only Markdown needs no guide check', () => {
    const { git, commit, gate } = sortingOffice();
    git('checkout', '--quiet', '-b', 'words', 'main');
    commit({ 'README.md': 'How parcels are sorted.\n' });

    expect(gate(['--line', 'main'], '')).toStrictEqual({
      status: 0,
      stdout: '"HEAD" changes no file but Markdown since "main", so it needs no guide check.\n',
      stderr: '',
    });
  });

  it('prints the line for another head when given one', () => {
    const { git, gate } = sortingOffice();
    const line = gate(['--line', 'main'], '').stdout;
    git('checkout', '--quiet', 'main');

    expect(gate(['--line', 'main', 'parcels'], '').stdout).toBe(line);
  });

  it('fails with what git said when the checkout has no origin/main to compare with', () => {
    const { cwd, gate } = sortingOffice();

    const { status, stdout, stderr } = gate(['--line'], '');

    expect({ status, stdout }).toStrictEqual({ status: 1, stdout: '' });
    // What follows is git's own wording.
    expect(stderr).toContain(`\`git merge-base origin/main HEAD\` failed in "${cwd}": fatal:`);
  });
});
