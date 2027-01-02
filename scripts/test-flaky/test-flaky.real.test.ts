// Why some of these tests have longer time limits than their project's, and why the lock's test reads
// a process's open files as it does, is in test-flaky.real.test.meta.md beside this file; read it only
// when changing or questioning one.

import { spawn, spawnSync } from 'node:child_process';
import {
  closeSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readFileSync,
  readdirSync,
  readlinkSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it, onTestFinished } from 'vitest';
import { z } from 'zod';

const script = fileURLToPath(new URL('./test-flaky.ts', import.meta.url));
const file = 'app/Card.motion.browser.test.tsx';

// Vitest: notes where and with what it ran, and the repository its variables name, then hangs while
// `hang` exists, or reports one test, which fails when the test file says `broken`. A file that says
// `crashes` makes it fail once its test has passed, and one that says `silent` makes every run but
// the first report nothing. One that says `stuck` leaves its worktree one git can't remove.
const vitest = `#!/bin/sh
echo "$PWD $*" >> "$FIXTURE/vitest.calls"
echo "$GIT_DIR $GIT_INDEX_FILE" >> "$FIXTURE/vitest.repositories"
if [ -f "$FIXTURE/hang" ]; then echo $$ > "$FIXTURE/vitest.pid"; exec sleep 60; fi
if grep -q silent "$2" && [ "$(wc -l < "$FIXTURE/vitest.calls")" -gt 1 ]; then echo "lost the browser"; exit 1; fi
if grep -q stuck "$2"; then rm -f .git; fi
failed=false
messages=
if grep -q broken "$2"; then failed=true; messages='"too late"'; fi
echo "{\\"files\\":[\\"$(realpath "$2")\\"],\\"selected\\":[{\\"project\\":\\"motion (webkit)\\",\\"test\\":\\"slides\\"}],\\"report\\":{\\"results\\":[{\\"project\\":\\"motion (webkit)\\",\\"test\\":\\"slides\\",\\"failed\\":$failed,\\"messages\\":[$messages]}],\\"errors\\":[]}}" > "$TEST_FLAKY_REPORT"
if grep -q crashes "$2"; then echo "closing timed out"; exit 1; fi
[ "$failed" = false ]
`;
// stress-ng: answers --version, and otherwise notes its PID and options, and keeps running.
const stressNg = `#!/bin/sh
[ "$1" = --version ] && exit 0
echo "$*" >> "$FIXTURE/stress-ng.calls"
echo $$ > "$FIXTURE/stress-ng.pid"
exec sleep 60
`;

const manifestSchema = z.object({ scripts: z.object({ 'test:flaky': z.string() }) });

/** A repository with one test file, a fake Vitest and, unless told not to, a fake stress-ng. */
function fixture({ withStressNg = true } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'test-flaky-fixture-'));
  onTestFinished(() => rmSync(root, { recursive: true, force: true }));
  for (const folder of ['app', 'bin', 'tmp', 'node_modules/.bin']) {
    mkdirSync(join(root, folder), { recursive: true });
  }
  writeFileSync(join(root, file), 'fine');
  writeFileSync(join(root, 'node_modules/.bin/vitest'), vitest, { mode: 0o755 });
  // A machine with a stress-ng of its own finds this one first, and it fails as a missing one does.
  const missing = '#!/bin/sh\necho "no stress-ng" >&2\nexit 127\n';
  writeFileSync(join(root, 'bin/stress-ng'), withStressNg ? stressNg : missing, { mode: 0o755 });
  const env = {
    ...process.env,
    PATH: `${join(root, 'bin')}:${process.env.PATH}`,
    TMPDIR: join(root, 'tmp'),
    FIXTURE: root,
    // Vitest colours what it prints on GitHub, which would split the text the tests look for.
    FORCE_COLOR: '0',
    NO_COLOR: '1',
  };
  function read(name: string) {
    return readFileSync(join(root, name), 'utf8');
  }
  /** Runs the program to its end, with `extra` over its environment. */
  function runWith(extra: Readonly<Record<string, string>>, ...args: readonly string[]) {
    const options = { cwd: root, env: { ...env, ...extra }, encoding: 'utf8' } as const;
    return spawnSync('node', [script, ...args], options);
  }
  /** Runs the program to its end. */
  function run(...args: readonly string[]) {
    return runWith({}, ...args);
  }
  function launch(command: string, args: readonly string[]) {
    const child = spawn(command, args, { cwd: root, env, stdio: 'ignore' });
    const { pid } = child;
    // A program that couldn't start has no PID.
    if (pid === undefined) throw new Error(`Couldn't start "${command}".`);
    onTestFinished(() => {
      child.kill('SIGKILL');
    });
    const { promise: ended, resolve } = Promise.withResolvers<number | null>();
    child.on('exit', resolve);
    return { child, pid, ended };
  }
  /**
   * Starts the program, holding a lock on the file `lock` as under `flock`, and gives its PID and how
   * it ends.
   */
  function begin(...args: readonly string[]) {
    // --no-fork makes the child the program itself, so a signal sent to it reaches the program.
    return launch('flock', ['--no-fork', join(root, 'lock'), 'node', script, ...args]);
  }
  /** Starts the repository's own npm script, and gives how npm ends. */
  function beginNpm(...args: readonly string[]) {
    symlinkSync(fileURLToPath(new URL('..', import.meta.url)), join(root, 'scripts'));
    const manifest = readFileSync(new URL('../../package.json', import.meta.url), 'utf8');
    const { scripts } = manifestSchema.parse(JSON.parse(manifest));
    writeFileSync(join(root, 'package.json'), JSON.stringify({ scripts }));
    return launch('npm', ['run', 'test:flaky', '--', ...args]);
  }
  /**
   * The PID a program noted, once it has. It waits 12 s unless told, which fits a fake program
   * under the project's 15 s.
   */
  async function pidOf(program: 'vitest' | 'worker' | 'stress-ng', timeout = 12_000) {
    const noted = `${program}.pid`;
    await expect
      .poll(() => (existsSync(join(root, noted)) ? read(noted) : ''), { timeout })
      .toMatch(/^\d+\n$/);
    return Number(read(noted));
  }
  return { root, read, run, runWith, begin, beginNpm, pidOf };
}

/** A repository holding `files` and the real Vitest, in a project named `notes` that leaves out `out/`
 * and, as the repository's do, its worktrees. */
function withRealVitest(files: Readonly<Record<string, string>>) {
  const { root, run, begin, read, pidOf } = fixture();
  const link = join(root, 'node_modules/.bin/vitest');
  rmSync(link);
  symlinkSync(fileURLToPath(new URL('../../node_modules/.bin/vitest', import.meta.url)), link);
  const config = `const test = { name: 'notes', globals: true, exclude: ['out/**', '.claude/worktrees/**'] };
export default { test: { projects: [{ test }] } };
`;
  for (const [path, content] of Object.entries({ ...files, 'vitest.config.mjs': config })) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  }
  return { root, run, begin, read, pidOf };
}

/**
 * A test file whose test `opens` fails in the tries `failing` names, counted in the file `tries` from
 * the first, with two errors each time, beside tests it mustn't run.
 */
function opensBut(...failing: readonly number[]) {
  return `import { appendFileSync, readFileSync } from 'node:fs';
const tries = process.env.FIXTURE + '/tries';
describe('Note', () => {
  it('opens', () => {
    appendFileSync(tries, 'x');
    if (!${JSON.stringify(failing)}.includes(readFileSync(tries, 'utf8').length)) return;
    expect.soft('late').toBe('early');
    throw new Error('too late');
  });
  it('opens twice', () => { throw new Error('not this one'); });
  it.skip('prints', () => {});
});
`;
}

/** Commits the repository's test files, and any Vitest config, as origin/main, and gives what runs git there. */
function committed(root: string) {
  function git(...args: readonly string[]) {
    const identity = ['-c', 'user.name=Test', '-c', 'user.email=test@example.com'];
    const result = spawnSync('git', [...identity, ...args], { cwd: root, encoding: 'utf8' });
    expect(result.status, result.stderr).toBe(0);
    return result.stdout.trim();
  }
  git('init', '--quiet');
  const config = 'vitest.config.mjs';
  git('add', 'app', ...(existsSync(join(root, config)) ? [config] : []));
  git('commit', '--quiet', '-m', 'Add the card');
  git('update-ref', 'refs/remotes/origin/main', 'HEAD');
  return git;
}

function isRunning(pid: number) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

/**
 * Whether the process has the file at `path` open. A process at work closes files between the listing
 * and the read of each, and one it has closed is one it no longer holds.
 */
function hasOpen(pid: number, path: string) {
  return readdirSync(`/proc/${pid}/fd`).some((fd) => {
    try {
      return readlinkSync(`/proc/${pid}/fd/${fd}`) === path;
    } catch (error) {
      // A file closed since the listing is an answer, not a failure. Any other error is one.
      if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return false;
      throw error;
    }
  });
}

describe.skipIf(process.platform !== 'linux')('hasOpen', () => {
  it('tells a file a process has open from one it has closed, past a file closed mid-read', () => {
    const folder = mkdtempSync(join(tmpdir(), 'test-flaky-open-'));
    onTestFinished(() => rmSync(folder, { recursive: true, force: true }));
    const path = join(folder, 'lock');
    const descriptor = openSync(path, 'w');
    const whileOpen = hasOpen(process.pid, path);
    closeSync(descriptor);
    // To list its own open files, this process opens one more, and closes it before the read. So the
    // reading that finds nothing meets a closed file every time, as the lock's test does by chance.
    expect([whileOpen, hasOpen(process.pid, path)]).toEqual([true, false]);
  });
});

describe.skipIf(process.platform !== 'linux')('test-flaky', () => {
  it('measures with no load where stress-ng is missing, with only the projects it was given', () => {
    const { root, run, read } = fixture({ withStressNg: false });
    const result = run(file, '--quiet=2', '--loaded=0', '--project=motion (webkit)');
    expect(result.stdout.replaceAll(/\d+ s, load average [\d.]+/g, '<time and load>')).toBe(
      `quiet, 1 of 2: passed, <time and load>
quiet, 2 of 2: passed, <time and load>

| Project | Test | Failed, quiet |
| :-- | :-- | --: |
| motion (webkit) | (any test) | 0 of 2 (0%) |

0 of 2 doesn't rule out a test that fails up to 78% of the time (95% confidence).
`,
    );
    expect(result).toMatchObject({ status: 0, stderr: '' });
    const reporter = fileURLToPath(new URL('./reporter.ts', import.meta.url));
    const call = `${root} run ${file} --coverage.enabled=false --reporter=default --reporter=${reporter} --project=motion (webkit)\n`;
    expect(read('vitest.calls')).toBe(call.repeat(2));
  });

  it('makes no run when stress-ng is missing and a loaded run needs it', () => {
    const { root, run } = fixture({ withStressNg: false });
    expect(run(file, '--quiet=1', '--loaded=1')).toMatchObject({
      status: 2,
      stdout: '',
      stderr: `Loaded runs need stress-ng, which didn't run: no stress-ng
In the sandbox, install it with \`sh scripts/prepare-sandbox.sh\`. Anywhere else, measure without load, with \`--loaded 0\`.
`,
    });
    expect(existsSync(join(root, 'vitest.calls'))).toBe(false);
  });

  it('starts stress-ng for a loaded run, and ends it when the run fails', async () => {
    const { root, run, read, pidOf } = fixture();
    writeFileSync(join(root, file), 'broken');
    const { status, stdout } = run(file, '--quiet=0', '--loaded=1');
    expect(status).toBe(1);
    expect(stdout).toContain('\n  motion (webkit) › slides\n  too late\n');
    expect(stdout).toContain('| motion (webkit) | slides | 1 of 1 (100%) |');
    expect(read('stress-ng.calls')).toMatch(
      /^--cpu 0 --switch 0 --timeout 1h --temp-path \S+\/tmp\/test-flaky-\w+\n$/,
    );
    expect(isRunning(await pidOf('stress-ng'))).toBe(false);
  });

  it('on Ctrl-C, ends the run and its load', async () => {
    const { root, begin, pidOf } = fixture();
    writeFileSync(join(root, 'hang'), '');
    const { child, ended } = begin(file, '--quiet=0', '--loaded=1');
    const pids = [await pidOf('stress-ng'), await pidOf('vitest')];
    child.kill('SIGINT');
    expect(await ended).toBe(130);
    expect(pids.map(isRunning)).toEqual([false, false]);
  });

  it('on SIGTERM to npm, ends the run and its load, rather than measuring on', async () => {
    const { root, beginNpm, pidOf } = fixture();
    writeFileSync(join(root, 'hang'), '');
    const { child, ended } = beginNpm(file, '--quiet=0', '--loaded=2');
    const pids = [await pidOf('stress-ng'), await pidOf('vitest')];
    child.kill('SIGTERM');
    expect(await ended).toBe(143);
    expect(pids.map(isRunning)).toEqual([false, false]);
  });

  it('when interrupted as the load settles, starts no run', async () => {
    const { root, begin, pidOf } = fixture();
    const { child, ended } = begin(file, '--quiet=0', '--loaded=1');
    const pid = await pidOf('stress-ng');
    child.kill('SIGINT');
    expect(await ended).toBe(130);
    expect(isRunning(pid)).toBe(false);
    expect(existsSync(join(root, 'vitest.calls'))).toBe(false);
  });

  it('counts a run that Vitest failed though its test passed, with what Vitest printed', () => {
    const { root, run } = fixture();
    writeFileSync(join(root, file), 'crashes');
    const { status, stdout } = run(file, '--quiet=1', '--loaded=0');
    expect(status).toBe(1);
    expect(stdout).toContain(
      '\n  Vitest ended with status 1, reporting no failed test:\n  closing timed out\n',
    );
    expect(stdout).toContain(`| motion (webkit) | (any test) | 0 of 1 (0%) |
| (the whole run) | (outside any test) | 1 of 1 (100%) |`);
  });

  it("counts a run that reported nothing as failed, and not with the last run's report", () => {
    const { root, run } = fixture();
    writeFileSync(join(root, file), 'silent');
    const { status, stdout } = run(file, '--quiet=2', '--loaded=0');
    expect(status).toBe(1);
    expect(stdout).toContain(
      '\n  Vitest ended with status 1, reporting no failed test:\n  lost the browser\n',
    );
    expect(stdout).toContain(`| motion (webkit) | (any test) | 0 of 1 (0%) |
| (the whole run) | (outside any test) | 1 of 2 (50%) |`);
  });

  it('measures a file with the real Vitest', () => {
    const { run } = withRealVitest({ 'app/[id]/Note.test.ts': "it('opens', () => {});\n" });
    const result = run('app/[id]/Note.test.ts', '--quiet=1', '--loaded=0');
    expect(result).toMatchObject({ status: 0, stderr: '' });
    expect(result.stdout).toContain('| notes | (any test) | 0 of 1 (0%) |');
  });

  it("stops when Vitest also runs another file, whose path holds the given one's", () => {
    const { root, run } = withRealVitest({
      'app/Note.test.ts': "it('opens', () => {});\n",
      'app/Note.test.tsx': "it('is another', () => {});\n",
    });
    expect(run('app/Note.test.ts', '--quiet=1', '--loaded=0')).toMatchObject({
      status: 2,
      stdout: '',
      stderr: `Vitest can't run "${root}/app/Note.test.ts" alone: it also ran "${root}/app/Note.test.tsx".\n`,
    });
  });

  it('stops at a file no project takes, with what Vitest said', () => {
    const { run } = withRealVitest({ 'out/Note.test.ts': "it('opens', () => {});\n" });
    const { status, stderr } = run('out/Note.test.ts', '--quiet=3', '--loaded=0');
    expect(status).toBe(2);
    expect(stderr).toMatch(/^The run ran no test:\nVitest ended with status 1, /);
    expect(stderr).toContain('No test files found');
  });

  it.each([
    ['SIGTERM', 143],
    // A closed terminal's.
    ['SIGHUP', 129],
  ] as const)('on %s, ends the run, cleans up and exits %i', async (signal, status) => {
    const { root, begin, pidOf } = fixture();
    writeFileSync(join(root, 'hang'), '');
    const { child, ended } = begin(file, '--quiet=1', '--loaded=0');
    const pid = await pidOf('vitest');
    child.kill(signal);
    expect(await ended).toBe(status);
    expect(isRunning(pid)).toBe(false);
    expect(readdirSync(join(root, 'tmp'))).toEqual([]);
  });

  it('measures a file given by a path through a link, which Vitest reports by its real one', () => {
    const { root, run } = fixture();
    symlinkSync(join(root, 'app'), join(root, 'linked'));
    const given = file.replace('app/', 'linked/');
    expect(run(given, '--quiet=1', '--loaded=0')).toMatchObject({ status: 0, stderr: '' });
  });

  it("exits 2, not 1 as a failed run does, when it can't make its temporary folder", () => {
    const { root, run } = fixture();
    rmSync(join(root, 'tmp'), { recursive: true });
    const { status, stderr } = run(file, '--quiet=1', '--loaded=0');
    expect(status).toBe(2);
    expect(stderr).toMatch(/^ENOENT: .*\/tmp\/test-flaky-/);
  });

  it('leaves no load when it is killed outright', async () => {
    const { begin, pidOf } = fixture();
    const { child, ended } = begin(file, '--quiet=0', '--loaded=1');
    const stressNgPid = await pidOf('stress-ng');
    child.kill('SIGKILL');
    await ended;
    await expect.poll(() => isRunning(stressNgPid), { timeout: 8000 }).toBe(false);
  });

  it("doesn't pass on a lock it runs under, which stress-ng would hold until it ended", async () => {
    const { root, begin, pidOf } = fixture();
    writeFileSync(join(root, 'hang'), '');
    const { child, pid: program, ended } = begin(file, '--quiet=0', '--loaded=1');
    const pids = [program, await pidOf('stress-ng'), await pidOf('vitest')];
    const holding = pids.map((pid) => hasOpen(pid, join(root, 'lock')));
    child.kill('SIGTERM');
    await ended;
    expect(holding).toEqual([true, false, false]);
  });

  it("also runs origin/main's file, from a worktree it removes", () => {
    const { root, run, read } = fixture();
    const git = committed(root);
    writeFileSync(join(root, file), 'broken');
    const { status, stdout, stderr } = run(file, '--quiet=1', '--loaded=0', '--compare-main');
    expect({ status, stderr }).toEqual({ status: 1, stderr: '' });
    expect(stdout).toContain(
      `origin/main is ${git('rev-parse', '--short', 'HEAD')} Add the card\n`,
    );
    expect(stdout).toContain(`| Project | Test | Failed, quiet | Failed, quiet, origin/main |
| :-- | :-- | --: | --: |
| motion (webkit) | (any test) | 1 of 1 (100%) | 0 of 1 (0%) |
| motion (webkit) | slides | 1 of 1 (100%) | 0 of 1 (0%) |
`);
    expect(read('vitest.calls').split('\n')[1]).toMatch(
      /\/\.claude\/worktrees\/test-flaky-main-\d+ run app\/Card/,
    );
    expect(git('worktree', 'list').split('\n')).toHaveLength(1);
  });

  // Each names a repository the test makes, so a program that followed it would still never reach the
  // real checkout.
  it.each([
    ['GIT_DIR', ['GIT_DIR']],
    ['GIT_INDEX_FILE', ['GIT_INDEX_FILE']],
    ['GIT_DIR and GIT_INDEX_FILE', ['GIT_DIR', 'GIT_INDEX_FILE']],
  ] as const)(
    'compares in the repository it runs in, and leaves alone the one %s from a git hook names',
    (_, names) => {
      const { root, runWith, read } = fixture();
      const git = committed(root);
      const named = fixture().root;
      const gitNamed = committed(named);
      // A commit of its own, and a change only its index holds.
      gitNamed('commit', '--quiet', '--allow-empty', '-m', 'Add a commit of its own');
      writeFileSync(join(named, file), 'staged');
      gitNamed('add', 'app');
      writeFileSync(join(named, file), 'fine');
      function state() {
        return [
          readFileSync(join(named, '.git/HEAD'), 'utf8'),
          readFileSync(join(named, '.git/config'), 'utf8'),
          gitNamed('ls-files', '--stage'),
          gitNamed('for-each-ref'),
          gitNamed('worktree', 'list'),
        ];
      }
      const before = state();
      const paths = { GIT_DIR: join(named, '.git'), GIT_INDEX_FILE: join(named, '.git/index') };
      const inherited = Object.fromEntries(names.map((name) => [name, paths[name]]));

      const compared = ['--quiet=1', '--loaded=0', '--compare-main'];
      const { status, stdout, stderr } = runWith(inherited, file, ...compared);

      expect(state()).toStrictEqual(before);
      expect({ status, stderr }).toEqual({ status: 0, stderr: '' });
      expect(stdout).toContain(
        `origin/main is ${git('rev-parse', '--short', 'HEAD')} Add the card\n`,
      );
      expect(read('vitest.repositories')).toBe(' \n \n');
    },
  );

  it("exits 2, naming the folder, when it can't remove one it made", () => {
    const { root, run } = fixture();
    writeFileSync(join(root, file), 'stuck');
    committed(root);
    writeFileSync(join(root, file), 'fine');
    const { status, stderr } = run(file, '--quiet=1', '--loaded=0', '--compare-main');
    expect(status).toBe(2);
    expect(stderr).toMatch(/^Couldn't remove ".*\/\.claude\/worktrees\/test-flaky-main-\d+": /);
    expect(readdirSync(join(root, 'tmp'))).toEqual([]);
  });

  it('stops at a whole file that runs no test, with what Vitest printed', () => {
    const { run } = withRealVitest({ 'app/Note.test.ts': "it.skip('opens', () => {});\n" });
    const { status, stdout, stderr } = run('app/Note.test.ts', '--quiet=1', '--loaded=0');
    expect({ status, stdout }).toEqual({ status: 2, stdout: '' });
    expect(stderr).toMatch(
      /^The run ran no test:\nVitest ended with status 0, reporting no failed test:\n/,
    );
    expect(stderr).toContain('Tests  1 skipped (1)');
  });

  // Each test starts the real Vitest once a run, up to four times, and git too for a comparison.
  // Beside another file's programs, a busy CI runner slowed one fivefold, past the project's 15 s
  // (#548).
  describe('measures one test, which', { timeout: 60_000 }, () => {
    const note = 'app/Note.test.ts';
    const onlyToo = 'A `.only` on another test in the file would leave it out too.';
    const once = ['--quiet=1', '--loaded=0'];
    // How long the real Vitest gets to note its PID. The 60 s above doesn't reach a wait inside a
    // test, and the helper's own 12 s fits only the fake.
    const realStart = 45_000;

    it('counts each try that failed once, however many errors it had, and goes on after one', () => {
      const { run, read } = withRealVitest({ [note]: opensBut(2, 5, 8) });
      const args = ['--test=Note > opens', '--tries=4', '--quiet=3', '--loaded=0'];
      const { status, stdout, stderr } = run(note, ...args);
      expect({ status, stderr }).toEqual({ status: 1, stderr: '' });
      expect(read('tries')).toHaveLength(12);
      expect(stdout.replaceAll(/\d+ s, load average [\d.]+/g, '<time and load>')).toBe(
        `quiet, 1 of 3: 1 of 4 tries failed, <time and load>
  try 2: notes › Note > opens
  expected 'late' to be 'early' // Object.is equality
  too late
quiet, 2 of 3: 2 of 4 tries failed, <time and load>
  try 1: notes › Note > opens
  expected 'late' to be 'early' // Object.is equality
  too late
  try 4: notes › Note > opens
  expected 'late' to be 'early' // Object.is equality
  too late
quiet, 3 of 3: 0 of 4 tries failed, <time and load>

This checkout ran "Note > opens" as "Note > opens".

| Project | Test | Tries failed, quiet |
| :-- | :-- | --: |
| notes | Note > opens | 3 of 12 (25.0%), in 2 of 3 runs |

`,
      );
    });

    it("gives each try new modules and globals, so one's leftovers can't fail the next", () => {
      const { run } = withRealVitest({
        'app/count.ts': 'export const made: string[] = [];\n',
        [note]: `import { made } from './count';
it('opens', () => {
  made.push('try');
  globalThis.left = (globalThis.left ?? 0) + 1;
  expect([made.length, globalThis.left]).toEqual([1, 1]);
});
`,
      });
      const { status, stdout } = run(note, '--test=opens', '--tries=3', ...once);
      expect(status).toBe(0);
      expect(stdout).toContain('| notes | opens | 0 of 3 (0.0%) |');
    });

    it('counts a try whose file or hooks fail as failed outside the test, and makes the rest', () => {
      const { run } = withRealVitest({
        [note]: `import { appendFileSync, readFileSync } from 'node:fs';
const tries = process.env.FIXTURE + '/tries';
appendFileSync(tries, 'x');
const made = readFileSync(tries, 'utf8').length;
if (made === 1) throw new Error('no paper');
beforeAll(() => { if (made === 3) throw new Error('no ink'); });
it('opens', { retry: 1 }, ({ task }) => { if (made === 4 && task.result.retryCount === 0) throw new Error('too late'); });
`,
      });
      const { status, stdout } = run(note, '--test=opens', '--tries=5', ...once);
      expect(status).toBe(1);
      expect(stdout).toContain(
        '  try 4: notes › opens\n  It passed only on a retry.\n  too late\n',
      );
      expect(stdout).toContain(`| notes | opens | 3 of 5 (60.0%), in 1 of 1 runs |
| notes | (outside any test) | 2 of 5 (40.0%), in 1 of 1 runs |
`);
    });

    it('counts the try Vitest died in as failed, and not those it never made', () => {
      const { run } = withRealVitest({
        [note]: `import { appendFileSync, readFileSync } from 'node:fs';
const tries = process.env.FIXTURE + '/tries';
it('opens', async () => {
  appendFileSync(tries, 'x');
  if (readFileSync(tries, 'utf8').length < 3) return;
  process.kill(process.ppid, 'SIGKILL');
  await new Promise(() => {});
});
`,
      });
      const { status, stdout } = run(note, '--test=opens', '--tries=5', ...once);
      expect(status).toBe(1);
      expect(stdout).toContain('\n  try 3: Vitest ended with status null after 2 of 5 tries:\n');
      expect(stdout).toContain(`| :-- | :-- | --: |
| notes | opens | 1 of 3 (33.3%), in 1 of 1 runs |
| (the whole run) | (outside any test) | 1 of 3 (33.3%), in 1 of 1 runs |
`);
      expect(stdout).not.toContain('rule out');
    });

    it('counts a try whose test threw outside itself as a failure of the test, leaving nothing open', () => {
      const { run } = withRealVitest({
        [note]: `import { appendFileSync, readFileSync } from 'node:fs';
const tries = process.env.FIXTURE + '/tries';
it('opens', async () => {
  appendFileSync(tries, 'x');
  if (readFileSync(tries, 'utf8').length === 2) {
    setTimeout(() => { throw new Error('thrown late'); });
  }
  await new Promise((resolve) => setTimeout(resolve, 50));
});
`,
      });
      const { status, stdout } = run(note, '--test=opens', '--tries=3', ...once);
      expect(status).toBe(1);
      expect(stdout).toContain('\n  try 2: thrown late\n');
      expect(stdout).toContain(`| :-- | :-- | --: |
| notes | opens | 1 of 3 (33.3%), in 1 of 1 runs |
| (the whole run) | (outside any test) | 1 of 3 (33.3%), in 1 of 1 runs |
`);
      expect(stdout).not.toContain('rule out');
    });

    it('counts a try in which the test skipped itself as a failure, saying it ran no test', () => {
      const { run } = withRealVitest({
        [note]: `import { appendFileSync, readFileSync } from 'node:fs';
const tries = process.env.FIXTURE + '/tries';
it('opens', (context) => {
  appendFileSync(tries, 'x');
  if (readFileSync(tries, 'utf8').length === 2) context.skip();
});
`,
      });
      const { status, stdout } = run(note, '--test=opens', '--tries=3', ...once);
      expect(status).toBe(1);
      expect(stdout).toContain('\n  try 2: The try ran no test.\n');
      expect(stdout).toContain(`| :-- | :-- | --: |
| notes | opens | 1 of 3 (33.3%), in 1 of 1 runs |
`);
      expect(stdout).not.toContain('rule out');
    });

    it('prints what Vitest printed once in a run, however many of its tries it explains', () => {
      const { run } = withRealVitest({
        [note]: `import { appendFileSync, readFileSync } from 'node:fs';
const tries = process.env.FIXTURE + '/tries';
it('opens', (context) => {
  appendFileSync(tries, 'x');
  const made = readFileSync(tries, 'utf8').length;
  if (made === 2) context.skip();
  if (made === 4) process.kill(process.ppid, 'SIGKILL');
  return new Promise((resolve) => setTimeout(resolve, made === 4 ? 60_000 : 0));
});
`,
      });
      const { stdout } = run(note, '--test=opens', '--tries=5', ...once);
      expect(stdout).toContain('\n  try 2: The try ran no test.\n');
      expect(stdout.split('Vitest ended with status')).toHaveLength(2);
    });

    it.each([
      ['no test', 'closes'],
      ['only part of a title', 'pens'],
      ['a skipped test', 'prints'],
    ])('stops at a name that fits %s', (_, name) => {
      const { run } = withRealVitest({ [note]: opensBut() });
      expect(run(note, `--test=${name}`, ...once)).toMatchObject({
        status: 2,
        stdout: '',
        stderr: `This checkout runs no test named "${name}" in "${note}". ${onlyToo}\n`,
      });
    });

    it("says a `.only` could leave out a test it doesn't find", () => {
      const { run } = withRealVitest({
        [note]: "it('opens', () => {});\nit.only('closes', () => {});\n",
      });
      expect(run(note, '--test=opens', ...once)).toMatchObject({
        status: 2,
        stderr: `This checkout runs no test named "opens" in "${note}". ${onlyToo}\n`,
      });
    });

    it('stops at a name that fits no test in a file that fails to import', () => {
      const { run, read } = withRealVitest({
        [note]: `import { appendFileSync } from 'node:fs';
appendFileSync(process.env.FIXTURE + '/tries', 'x');
throw new Error('no paper');
`,
      });
      const { status, stdout, stderr } = run(note, '--test=closes', '--tries=3', ...once);
      expect({ status, stdout }).toEqual({ status: 2, stdout: '' });
      expect(stderr).toMatch(
        new RegExp(
          `^This checkout can't tell whether "${note}" has a test named "closes", since its tries ` +
            'failed before any test was set to run:\\n',
        ),
      );
      expect(stderr).toContain('no paper');
      expect(read('tries')).toBe('xxx');
    });

    it('stops after one try of a name that fits several tests, naming them', () => {
      const { run, read } = withRealVitest({
        [note]: `${opensBut()}describe('Page', () => { it('opens', () => {}); });\n`,
      });
      expect(run(note, '--test=opens', ...once)).toMatchObject({
        status: 2,
        stdout: '',
        stderr: `"opens" names 2 tests in notes. Give one's whole name:\n  Note > opens\n  Page > opens\n`,
      });
      expect(read('tries')).toBe('x');
    });

    it('stops at a file no project takes, with what Vitest said', () => {
      const { run } = withRealVitest({ 'out/Note.test.ts': opensBut() });
      const { status, stderr } = run('out/Note.test.ts', '--test=opens', ...once);
      expect(status).toBe(2);
      expect(stderr).toMatch(
        /^The run ran no test:\nVitest ended with status 1 after 0 of 10 tries:/,
      );
      expect(stderr).toContain('No test files found');
    });

    it("counts origin/main's tries apart, with --compare-main", () => {
      const { root, run } = withRealVitest({ [note]: opensBut(1, 2, 3, 4, 5, 6) });
      const git = committed(root);
      writeFileSync(join(root, note), opensBut());
      const { status, stdout, stderr } = run(
        note,
        '--test=Note > opens',
        '--tries=3',
        '--compare-main',
        ...once,
      );
      expect({ status, stderr }).toEqual({ status: 1, stderr: '' });
      expect(stdout)
        .toContain(`| Project | Test | Tries failed, quiet | Tries failed, quiet, origin/main |
| :-- | :-- | --: | --: |
| notes | Note > opens | 0 of 3 (0.0%) | 3 of 3 (100.0%), in 1 of 1 runs |`);
      expect(git('worktree', 'list').split('\n')).toHaveLength(1);
    });

    it('counts the failures of a test a hook always skips on origin/main, with --compare-main', () => {
      const { root, run } = withRealVitest({
        [note]: `describe('Card', () => {
  beforeAll(() => { throw new Error('no card'); });
  it('opens', () => {});
});
`,
      });
      const git = committed(root);
      writeFileSync(join(root, note), "describe('Card', () => { it('opens', () => {}); });\n");
      const args = ['--test=opens', '--tries=3', '--compare-main', '--quiet=2', '--loaded=0'];
      const { status, stdout, stderr } = run(note, ...args);
      expect({ status, stderr }).toEqual({ status: 1, stderr: '' });
      expect(stdout).not.toContain('runs no test named');
      expect(stdout)
        .toContain(`| Project | Test | Tries failed, quiet | Tries failed, quiet, origin/main |
| :-- | :-- | --: | --: |
| notes | opens | 0 of 6 (0.0%) | 6 of 6 (100.0%), in 2 of 2 runs |
| notes | (outside any test) | 0 of 6 (0.0%) | 6 of 6 (100.0%), in 2 of 2 runs |
`);
      expect(git('worktree', 'list').split('\n')).toHaveLength(1);
    });

    it('gives the test one row a project when its whole name differs on origin/main, and both names', () => {
      const { root, run } = withRealVitest({
        [note]: "describe('Card', () => { it('opens', () => { throw new Error('late'); }); });\n",
      });
      const git = committed(root);
      writeFileSync(
        join(root, note),
        "describe('Card', () => { describe('inner', () => { it('opens', () => {}); }); });\n",
      );
      const args = ['--test=opens', '--tries=3', '--compare-main', ...once];
      const { status, stdout, stderr } = run(note, ...args);
      expect({ status, stderr }).toEqual({ status: 1, stderr: '' });
      expect(stdout).toContain(`
This checkout ran "opens" as "Card > inner > opens".
origin/main ran "opens" as "Card > opens".

| Project | Test | Tries failed, quiet | Tries failed, quiet, origin/main |
| :-- | :-- | --: | --: |
| notes | opens | 0 of 3 (0.0%) | 3 of 3 (100.0%), in 1 of 1 runs |
`);
      expect(git('worktree', 'list').split('\n')).toHaveLength(1);
    });

    it("stops when origin/main's file fails to import, rather than say it has no such test", () => {
      const { root, run } = withRealVitest({ [note]: "throw new Error('no paper');\n" });
      const git = committed(root);
      writeFileSync(join(root, note), "it('opens', () => {});\n");
      const args = ['--test=opens', '--tries=2', '--compare-main', '--quiet=2', '--loaded=0'];
      const { status, stdout, stderr } = run(note, ...args);
      expect(status).toBe(2);
      expect(stdout).not.toContain('runs no test named');
      expect(stderr).toMatch(
        new RegExp(
          `^origin/main can't tell whether "${note}" has a test named "opens", since its tries ` +
            'failed before any test was set to run:\\n',
        ),
      );
      expect(stderr).toContain('no paper');
      expect(git('worktree', 'list').split('\n')).toHaveLength(1);
    });

    it.each([
      ['test', "it('closes', () => {});\n"],
      ['file', undefined],
    ])('measures this checkout alone when origin/main has no such %s, and says so', (_, onMain) => {
      const { root, run } = withRealVitest(onMain === undefined ? {} : { [note]: onMain });
      const git = committed(root);
      writeFileSync(join(root, note), "it('opens', () => {});\n");
      const args = ['--test=opens', '--tries=2', '--compare-main', '--quiet=2', '--loaded=0'];
      const { status, stdout, stderr } = run(note, ...args);
      expect({ status, stderr }).toEqual({ status: 0, stderr: '' });
      const said = `origin/main runs no test named "opens" in "${note}", so only this checkout's is measured. ${onlyToo}\n`;
      expect(stdout.split(said)).toHaveLength(2);
      expect(stdout).toContain(`| Project | Test | Tries failed, quiet |
| :-- | :-- | --: |
| notes | opens | 0 of 4 (0.0%) |`);
      expect(git('worktree', 'list').split('\n')).toHaveLength(1);
    });

    // Notes the PIDs of the program making the tries and of its worker, then takes a while.
    const slow = `import { appendFileSync, writeFileSync } from 'node:fs';
it('opens', async () => {
  appendFileSync(process.env.FIXTURE + '/tries', 'x');
  writeFileSync(process.env.FIXTURE + '/vitest.pid', process.ppid + '\\n');
  writeFileSync(process.env.FIXTURE + '/worker.pid', process.pid + '\\n');
  await new Promise((resolve) => setTimeout(resolve, 1500));
});
`;

    it('leaves nothing running when interrupted in a try', async () => {
      const { root, read, begin, pidOf } = withRealVitest({
        [note]: slow,
      });
      const { child, ended } = begin(note, '--test=opens', '--quiet=0', '--loaded=1');
      const vitestPid = await pidOf('vitest', realStart);
      const pids = [await pidOf('stress-ng'), vitestPid, await pidOf('worker')];
      child.kill('SIGTERM');
      expect(await ended).toBe(143);
      expect(pids.slice(0, 2).map(isRunning)).toEqual([false, false]);
      // Vitest ends without stopping its workers, so one can see its test out, as with `vitest` itself.
      await expect.poll(() => isRunning(pids[2] ?? 0), { timeout: 3000 }).toBe(false);
      expect(read('tries')).toBe('x');
      expect(readdirSync(join(root, 'tmp'))).toEqual([]);
    });

    it('makes no more tries once the program was killed outright', async () => {
      const { read, begin, pidOf } = withRealVitest({ [note]: slow });
      const { child, ended } = begin(note, '--test=opens', ...once);
      const pid = await pidOf('vitest', realStart);
      child.kill('SIGKILL');
      await ended;
      await expect.poll(() => isRunning(pid), { timeout: 8000 }).toBe(false);
      expect(read('tries')).toBe('x');
    });
  });
});
