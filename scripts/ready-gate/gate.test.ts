import { describe, expect, it } from 'vitest';

import { verdict } from './gate.ts';
import type { Output } from './guide-check.ts';
import type { ReadyCall } from './ready-calls.ts';

const READY: ReadyCall = { pullRequest: '12', repository: undefined, folders: [] };
const URL = 'https://example.test/post/depot/pull/12';
const ID = 'c0ffee';
const PULL_REQUEST = {
  url: URL,
  body: `## Verification\n\n- Guide check: ${ID}\n`,
  baseRefOid: 'ba5e',
  headRefOid: '4ead',
};
const VIEW = '`gh pr view 12 --json url,body,baseRefOid,headRefOid`';
const HOW =
  'Have the guide reviewer check the branch, then put the last line of its report in the description. docs/delivery/reviewing-work.md#the-guide-check says how.';

function printed(stdout: string): Output {
  return { status: 0, stdout, stderr: '' };
}

/** What a fake git and gh answer: gh's output, the commits the checkout lacks, and the diff's id. */
type Answers = {
  readonly gh?: Output | undefined;
  readonly lacks?: readonly string[] | undefined;
  readonly id?: string | undefined;
};

/** A git and a gh that answer as given, and record each run. */
function fakeProgramRunner({
  gh = printed(JSON.stringify(PULL_REQUEST)),
  lacks = [],
  id = ID,
}: Answers = {}) {
  const runs: {
    program: string;
    args: readonly string[];
    cwd: string;
    input: string | undefined;
  }[] = [];
  function git([command, , commit]: readonly string[]): Output {
    if (command === 'cat-file') {
      const held = !lacks.some((lacked) => commit === `${lacked}^{commit}`);
      return { status: held ? 0 : 1, stdout: '', stderr: '' };
    }
    if (command === 'merge-base') return printed('f04c\n');
    if (command === 'diff') return printed('the diff\n');
    return printed(id === '' ? '' : `${id} 0000000\n`);
  }
  function run(program: string, args: readonly string[], cwd: string, input?: string): Output {
    runs.push({ program, args, cwd, input });
    return program === 'gh' ? gh : git(args);
  }
  return { run, runs };
}

describe('verdict', () => {
  it('allows a call whose pull request’s description records a guide check of its code', () => {
    const { run, runs } = fakeProgramRunner();

    expect(verdict([READY], '/work', run)).toStrictEqual({ kind: 'allowed' });
    expect(runs).toStrictEqual([
      {
        program: 'gh',
        args: ['pr', 'view', '12', '--json', 'url,body,baseRefOid,headRefOid'],
        cwd: '/work',
        input: undefined,
      },
      { program: 'git', args: ['cat-file', '-e', 'ba5e^{commit}'], cwd: '/work', input: undefined },
      { program: 'git', args: ['cat-file', '-e', '4ead^{commit}'], cwd: '/work', input: undefined },
      { program: 'git', args: ['merge-base', 'ba5e', '4ead'], cwd: '/work', input: undefined },
      {
        program: 'git',
        args: ['diff', '-U0', 'f04c', '4ead', '--', ':(top)', ':(top,exclude,glob)**/*.md'],
        cwd: '/work',
        input: undefined,
      },
      { program: 'git', args: ['patch-id', '--stable'], cwd: '/work', input: 'the diff\n' },
    ]);
  });

  it('allows a call with no call to check', () => {
    expect(verdict([], '/work', fakeProgramRunner().run)).toStrictEqual({ kind: 'allowed' });
  });

  it('allows a pull request that changes no code, whatever its description says', () => {
    const { run } = fakeProgramRunner({
      gh: printed(JSON.stringify({ ...PULL_REQUEST, body: '' })),
      id: '',
    });

    expect(verdict([READY], '/work', run)).toStrictEqual({ kind: 'allowed' });
  });

  it('refuses a pull request whose description has no guide check', () => {
    const { run } = fakeProgramRunner({
      gh: printed(
        JSON.stringify({ ...PULL_REQUEST, body: '## Verification\n\nEvery check passed.' }),
      ),
    });

    expect(verdict([READY], '/work', run)).toStrictEqual({
      kind: 'refused',
      reason: `The ready gate refused \`gh pr ready\`. The description of pull request "${URL}" records no guide check of its code as it is now. It has no "Guide check:" line. ${HOW}`,
    });
  });

  it('refuses a pull request whose code changed after its guide check', () => {
    const { run } = fakeProgramRunner({ id: 'decaf' });

    expect(verdict([READY], '/work', run)).toStrictEqual({
      kind: 'refused',
      reason: `The ready gate refused \`gh pr ready\`. The description of pull request "${URL}" records no guide check of its code as it is now. Its "Guide check:" line names another diff: the code changed after that check. ${HOW}`,
    });
  });

  it('refuses a guide check of a diff whose id only starts the same', () => {
    const { run } = fakeProgramRunner({ id: `${ID}00` });

    expect(verdict([READY], '/work', run)).toStrictEqual({
      kind: 'refused',
      reason: `The ready gate refused \`gh pr ready\`. The description of pull request "${URL}" records no guide check of its code as it is now. Its "Guide check:" line names another diff: the code changed after that check. ${HOW}`,
    });
  });

  it('reads the pull request of the branch, in the folder the line moved to, when the call names none', () => {
    const { run, runs } = fakeProgramRunner();
    const call = {
      pullRequest: undefined,
      repository: 'post/depot',
      folders: ['../depot', 'parcels'],
    };

    expect(verdict([call], '/work/sorting', run)).toStrictEqual({ kind: 'allowed' });
    expect(runs[0]).toStrictEqual({
      program: 'gh',
      args: ['pr', 'view', '--repo', 'post/depot', '--json', 'url,body,baseRefOid,headRefOid'],
      cwd: '/work/depot/parcels',
      input: undefined,
    });
    expect(new Set(runs.map(({ cwd }) => cwd))).toStrictEqual(new Set(['/work/depot/parcels']));
  });

  it('refuses when gh can’t read the pull request, giving what gh said', () => {
    const { run } = fakeProgramRunner({
      gh: { status: 1, stdout: '', stderr: 'no pull requests found for branch "feat/parcels"\n' },
    });

    expect(verdict([{ ...READY, pullRequest: undefined }], '/work', run)).toStrictEqual({
      kind: 'refused',
      reason:
        'The ready gate refused `gh pr ready`. It couldn\'t read the pull request: `gh pr view --json url,body,baseRefOid,headRefOid` failed in "/work": no pull requests found for branch "feat/parcels"',
    });
  });

  it('refuses when gh’s answer lacks a field, naming each', () => {
    const { run } = fakeProgramRunner({ gh: printed(JSON.stringify({ url: URL, body: '' })) });

    expect(verdict([READY], '/work', run)).toStrictEqual({
      kind: 'refused',
      reason: `The ready gate refused \`gh pr ready\`. It couldn't read the pull request: ${VIEW} printed no usable "baseRefOid", "headRefOid".`,
    });
  });

  it('refuses when gh prints what isn’t JSON', () => {
    const { run } = fakeProgramRunner({ gh: printed('Welcome to GitHub CLI!\n') });

    expect(verdict([READY], '/work', run)).toStrictEqual({
      kind: 'refused',
      reason: `The ready gate refused \`gh pr ready\`. It couldn't read the pull request: ${VIEW} printed no usable JSON object.`,
    });
  });

  it('refuses a commit id that isn’t hexadecimal, before git is given it', () => {
    const { run, runs } = fakeProgramRunner({
      gh: printed(JSON.stringify({ ...PULL_REQUEST, headRefOid: '--exec=weigh' })),
    });

    expect(verdict([READY], '/work', run)).toStrictEqual({
      kind: 'refused',
      reason: `The ready gate refused \`gh pr ready\`. It couldn't read the pull request: ${VIEW} printed no usable "headRefOid".`,
    });
    expect(runs.map(({ program }) => program)).toStrictEqual(['gh']);
  });

  it('refuses when the checkout lacks one of the pull request’s commits, and says what to fetch', () => {
    const { run, runs } = fakeProgramRunner({ lacks: ['4ead'] });

    expect(verdict([READY], '/work', run)).toStrictEqual({
      kind: 'refused',
      reason: `The ready gate refused \`gh pr ready\`. The checkout in "/work" lacks commit "4ead" of pull request "${URL}", so it can't tell what the pull request changes. Run \`git fetch origin 4ead\`, then mark it ready again.`,
    });
    expect(runs.map(({ args }) => args[0])).toStrictEqual(['pr', 'cat-file', 'cat-file']);
  });

  it.each(['$number', '`weigh`'])(
    'refuses a pull request named %j, which the shell would expand',
    (pullRequest) => {
      const { run, runs } = fakeProgramRunner();

      expect(verdict([{ ...READY, pullRequest }], '/work', run)).toStrictEqual({
        kind: 'refused',
        reason: `The ready gate refused \`gh pr ready\`. It can't tell which pull request "${pullRequest}" names. Name it by its number.`,
      });
      expect(runs).toStrictEqual([]);
    },
  );

  it.each(['$DEPOT', '~/depot', '-', 'dep*'])(
    'refuses after a cd to %j, which the shell would expand',
    (folder) => {
      const { run, runs } = fakeProgramRunner();

      expect(verdict([{ ...READY, folders: ['/work', folder] }], '/work', run)).toStrictEqual({
        kind: 'refused',
        reason: `The ready gate refused \`gh pr ready\`. It can't tell which folder \`cd "${folder}"\` moves to. Run \`gh pr ready\` from the branch's worktree, with no \`cd\` before it.`,
      });
      expect(runs).toStrictEqual([]);
    },
  );

  it('refuses when a program can’t run, giving why', () => {
    function run(): Output {
      throw new Error("Couldn't run gh: spawnSync gh ENOENT");
    }

    expect(verdict([READY], '/work', run)).toStrictEqual({
      kind: 'refused',
      reason: "The ready gate refused `gh pr ready`. Couldn't run gh: spawnSync gh ENOENT",
    });
  });

  it('refuses a line when any of its calls is refused', () => {
    const { run } = fakeProgramRunner();

    expect(verdict([READY, { ...READY, pullRequest: '$number' }], '/work', run)).toStrictEqual({
      kind: 'refused',
      reason:
        'The ready gate refused `gh pr ready`. It can\'t tell which pull request "$number" names. Name it by its number.',
    });
  });
});
