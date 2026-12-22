import { spawn, spawnSync } from 'node:child_process';
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it, onTestFinished } from 'vitest';
import { z } from 'zod';

const script = fileURLToPath(new URL('./stop-hook.ts', import.meta.url));
const repositoryRoot = fileURLToPath(new URL('../../', import.meta.url));

/** What the hook prints when it has advice. */
const hookOutput = z.object({
  hookSpecificOutput: z.object({ hookEventName: z.string(), additionalContext: z.string() }),
});

// Fakes of the npm scripts. `lint` and `typecheck`, which the hook runs, fail when LINT_FAILS and
// TYPECHECK_FAILS are set, and `typecheck` kills the hook's process group, as a time limit would
// kill the hook, when KILL_HOOK is. Lint adds what src/grade.ts holds then to npm-runs, if it exists, so a
// test sees whether formatting came first. Each adds its name to npm-runs, and so do `format`,
// `check:entry-imports`, `test`, `test:tooling`, `oxcrap:app` and `oxcrap:tooling`, which the hook
// must not run: it formats, and runs Vitest and oxCrap, on the changed files itself, and leaves the
// entry imports check to the definition of done.
function named(name: string, then = '') {
  return `node -e "require('fs').appendFileSync('npm-runs', '${name}\\n'); ${then}"`;
}
const scripts = {
  lint: named(
    'lint',
    "const fs = require('fs'); if (fs.existsSync('src/grade.ts')) fs.appendFileSync('npm-runs', 'lint saw ' + fs.readFileSync('src/grade.ts', 'utf8')); if (process.env.LINT_FAILS) { console.log('lint: 1 problem'); process.exit(1) }",
  ),
  typecheck: named(
    'typecheck',
    "if (process.env.KILL_HOOK) process.kill(0, 'SIGKILL'); if (process.env.TYPECHECK_FAILS) { console.log('src/grade.ts(1,14): error TS2322'); process.exit(1) }",
  ),
  format: named('format'),
  'check:entry-imports': named('check:entry-imports'),
  test: named('test'),
  'test:tooling': named('test:tooling'),
  'oxcrap:app': named('oxcrap:app'),
  'oxcrap:tooling': named('oxcrap:tooling'),
} as const;
// The temporary folder of a stop's own files, as the fakes write it in vitest-runs and
// oxcrap-runs: `<run>`.
const ownFolder = String.raw`/^(.*=)?.*[\\/]splitsmart-stop-hook-[^\\/]+[\\/]/`;
// A fake of Vitest, as node_modules/.bin/vitest, where `npm exec` finds it. It adds its arguments
// to vitest-runs, and fails when they contain the text of a file named vitest-fails. Unless it
// fails, it writes the coverage report it's asked for: `"from"`, its folder's name, and a line run
// in each file a file named vitest-loads lists, or without it each file it was given that isn't a
// test. It writes the JSON report it's asked for, of the tests a file named vitest-related lists.
const fakeVitest = `#!/usr/bin/env node
const { appendFileSync, existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } = require('node:fs');
const { basename, join, resolve } = require('node:path');
const args = process.argv.slice(2);
appendFileSync('vitest-runs', args.map((arg) => arg.replace(${ownFolder}, '$1<run>/')).join(' ') + '\\n');
const run = args.join(' ');
if (existsSync('vitest-fails') && run.includes(readFileSync('vitest-fails', 'utf8'))) {
  console.log('FAIL adds up');
  process.exit(1);
}
function option(name) {
  const arg = args.find((arg) => arg.startsWith(name + '='));
  return arg === undefined ? undefined : arg.slice(name.length + 1);
}
const coverage = option('--coverage.reportsDirectory');
if (coverage !== undefined) {
  mkdirSync(coverage, { recursive: true });
  const loads = existsSync('vitest-loads')
    ? readFileSync('vitest-loads', 'utf8').split('\\n').filter((line) => line !== '')
    : args.filter((arg) => !arg.startsWith('-') && !arg.includes('.test.') && existsSync(arg));
  const report = { from: basename(coverage) };
  for (const file of loads) report[realpathSync(file)] = { s: { 0: 1, 1: 0 } };
  writeFileSync(join(coverage, 'coverage-final.json'), JSON.stringify(report));
}
const json = option('--outputFile.json');
if (json !== undefined) {
  const tests = existsSync('vitest-related') ? readFileSync('vitest-related', 'utf8').trim().split('\\n') : [];
  writeFileSync(json, JSON.stringify({ testResults: tests.map((test) => ({ name: resolve(test) })) }));
}
`;
// A fake of oxCrap. It adds its arguments to oxcrap-runs, and the coverage report's `from`, or
// "no report", and reports a finding when a file named oxcrap-fails exists. Without the report it
// fails as oxCrap does.
const fakeOxCrap = `const { appendFileSync, existsSync, readFileSync } = require('node:fs');
// The script's own path first, as the hook gave it.
const args = [require('node:path').relative(process.cwd(), process.argv[1]), ...process.argv.slice(2)];
const report = args[args.indexOf('--coverage') + 1];
const from = existsSync(report) ? JSON.parse(readFileSync(report, 'utf8')).from : 'no report';
appendFileSync('oxcrap-runs', args.map((arg) => arg.replace(${ownFolder}, '$1<run>/')).join(' ') + ' from ' + from + '\\n');
if (!existsSync(report)) {
  console.error('No coverage report at ' + report);
  process.exit(1);
}
if (existsSync('oxcrap-fails')) {
  console.log('CRAP findings:\\nsrc/grade.ts:1:8: grade: CRAP 56, complexity 7, coverage 0%.');
  process.exit(1);
}
console.log('No CRAP findings.');
`;
/** How the hook starts each Vitest run, before the files it names. */
const UNIT =
  'related --run --project unit --passWithNoTests --coverage.reportsDirectory=<run>/unit --reporter=default --reporter=json --outputFile.json=<run>/unit.json';
/** How the advice shows the unit tests' run, with coverage off. */
const UNIT_SHOWN = 'related --run --project unit --coverage.enabled=false --passWithNoTests';
const REAL = 'related --run --project real --coverage.enabled=false --passWithNoTests';
const BESIDE =
  'run --project unit --project browser (chromium) --passWithNoTests --coverage.reportsDirectory=<run>/browser';
const STORIES = 'run --project storybook --coverage.enabled=false --passWithNoTests';
const TOOLING_UNIT =
  'related --run -c vitest.tooling.config.ts --passWithNoTests --coverage.reportsDirectory=<run>/tooling';
const TOOLING_REAL = 'related --run -c vitest.tooling-real.config.ts --passWithNoTests';
/** How the hook starts oxCrap on the app's changed files, and on its own. */
const CRAP = 'scripts/oxcrap/oxcrap.ts --coverage <run>/unit/coverage-final.json';
const TOOLING_CRAP =
  'scripts/oxcrap/oxcrap.ts -c scripts/oxcrap/.oxcraprc.json --coverage <run>/tooling/coverage-final.json';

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

/** A git repository on `main` with the fake npm scripts and Vitest, checked out on a branch `work`. */
function repository() {
  const cwd = mkdtempSync(join(tmpdir(), 'splitsmart-stop-hook-test-'));
  onTestFinished(() => rmSync(cwd, { recursive: true }));
  write(cwd, {
    'package.json': JSON.stringify({ scripts }),
    'node_modules/.bin/vitest': fakeVitest,
    'scripts/oxcrap/oxcrap.ts': fakeOxCrap,
    '.gitignore':
      'node_modules\nvitest-fails\nvitest-loads\nvitest-related\nvitest-runs\nnpm-runs\noxcrap-fails\noxcrap-runs\n',
    'src/keep.ts': 'export const keep = 1;\n',
    // The repository's own oxCrap configs, which say which changed files the hook scores, and the
    // `@/` alias rev-dep follows to find a test helper's importers.
    '.oxcraprc.json': readFileSync(join(repositoryRoot, '.oxcraprc.json'), 'utf8'),
    'scripts/oxcrap/.oxcraprc.json': readFileSync(
      join(repositoryRoot, 'scripts/oxcrap/.oxcraprc.json'),
      'utf8',
    ),
    'tsconfig.json': JSON.stringify({ compilerOptions: { paths: { '@/*': ['./src/*'] } } }),
    // Single quotes, as the repository's own config has them, so oxfmt leaves the fixtures' imports.
    '.oxfmtrc.json': '{ "singleQuote": true }\n',
  });
  chmodSync(join(cwd, 'node_modules/.bin/vitest'), 0o755);
  git(cwd, 'init', '--quiet', '--initial-branch=main');
  commit(cwd, 'base');
  git(cwd, 'checkout', '--quiet', '-b', 'work');
  return cwd;
}

/** A folder holding a copy of the hook and the modules it shares, with no packages. */
function copyOfHook() {
  const copy = mkdtempSync(join(tmpdir(), 'splitsmart-stop-hook-test-'));
  onTestFinished(() => rmSync(copy, { recursive: true }));
  for (const path of ['stop-hook', 'repository-variables.ts', 'spawned.ts']) {
    cpSync(join(repositoryRoot, 'scripts', path), join(copy, 'scripts', path), { recursive: true });
  }
  return copy;
}

/** Runs the hook, the repository's own or the copy at `path`, on `input`. */
function hook(
  cwd: string,
  input: object,
  env: Readonly<Record<string, string>> = {},
  path: string = script,
) {
  const result = spawnSync(process.execPath, [path], {
    cwd,
    input: JSON.stringify({ cwd, ...input }),
    encoding: 'utf8',
    env: { ...process.env, ...env },
  });
  const output =
    result.stdout !== ''
      ? hookOutput.parse(JSON.parse(result.stdout)).hookSpecificOutput
      : undefined;
  return {
    status: result.status,
    stdout: result.stdout,
    stderr: result.stderr,
    output,
    context: output?.additionalContext,
  };
}

/**
 * Runs the hook in a process group of its own, which the fake `typecheck` kills with KILL_HOOK,
 * and gives the signal that ended it.
 */
async function killedHook(cwd: string, input: object): Promise<NodeJS.Signals | null> {
  const child = spawn(process.execPath, [script], {
    cwd,
    detached: true,
    env: { ...process.env, KILL_HOOK: '1' },
    stdio: ['pipe', 'ignore', 'ignore'],
  });
  child.stdin.end(JSON.stringify({ cwd, ...input }));
  return new Promise((resolve) => child.on('exit', (_, signal) => resolve(signal)));
}

/** Each line the fakes added to `file` since it was last read, which this empties. */
function runs(cwd: string, file: 'vitest-runs' | 'npm-runs' | 'oxcrap-runs') {
  const path = join(cwd, file);
  if (!existsSync(path)) return [];
  const lines = readFileSync(path, 'utf8').trimEnd().split('\n');
  rmSync(path);
  return lines;
}

// Each test runs the hook, which runs git and the fakes, several times: under load one took 6.6 s.
// The hook run whole, as Claude Code runs it, on throwaway git repositories. The modules' own tests
// cover each rule; these check that the entry point puts them together.
describe('stop-hook', { timeout: 60_000 }, () => {
  it('gives Claude what fails as additional context, saying what it checked, and exits 0', () => {
    const cwd = repository();
    write(cwd, { 'src/grade.ts': 'export const grade = 1;\n', 'vitest-fails': '--project unit' });

    const result = hook(cwd, { stop_hook_active: false });

    expect(result.status).toBe(0);
    expect(result.output?.hookEventName).toBe('Stop');
    expect(result.context).toBe(
      `The unit tests the changes affect fail. Run them again with \`npx vitest ${UNIT_SHOWN} src/grade.ts\`:\nFAIL adds up\n\n` +
        "oxCrap didn't score src/grade.ts, since a test this stop ran fails. It scores it at the next stop whose tests all pass.\n\n" +
        'The hook checked only what changed since the branch left main; the definition of done runs every check.\n' +
        'This is advice; the definition of done fails on each of these.',
    );
  });

  it('runs lint, the tests a changed module affects and oxCrap on it, and never the entry imports check or the full tests', () => {
    const cwd = repository();
    write(cwd, { 'src/grade.ts': 'export const grade = 1;\n' });

    expect(hook(cwd, { stop_hook_active: false })).toMatchObject({ status: 0, stdout: '' });
    expect(runs(cwd, 'npm-runs')).toStrictEqual([
      'lint',
      'lint saw export const grade = 1;',
      'typecheck',
    ]);
    expect(runs(cwd, 'vitest-runs')).toStrictEqual([
      `${UNIT} src/grade.ts`,
      `${REAL} src/grade.ts`,
    ]);
    expect(runs(cwd, 'oxcrap-runs')).toStrictEqual([`${CRAP} src/grade.ts from unit`]);
  });

  it('runs lint and the type check only, at a stop after a pull of origin/main with no change of the session’s own', () => {
    const cwd = repository();
    hook(cwd, { hook_event_name: 'SessionStart', session_id: 'session-1' });
    // A pull request merged into origin/main, which the session then pulls.
    git(cwd, 'checkout', '--quiet', 'main');
    write(cwd, { 'src/merged.ts': 'export const merged = 1;\n' });
    commit(cwd, 'a pull request merged into main');
    git(cwd, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
    git(cwd, 'checkout', '--quiet', 'work');
    git(cwd, 'merge', '--quiet', '--ff-only', 'origin/main');

    expect(hook(cwd, { stop_hook_active: false, session_id: 'session-1' })).toMatchObject({
      status: 0,
      stdout: '',
    });
    expect(runs(cwd, 'npm-runs')).toStrictEqual(['lint', 'typecheck']);
    expect(runs(cwd, 'vitest-runs')).toStrictEqual([]);
    expect(runs(cwd, 'oxcrap-runs')).toStrictEqual([]);
  });

  it('checks a session’s first stop against the working copy its start recorded, not against main', () => {
    const cwd = repository();
    write(cwd, { 'src/grade.ts': 'export const grade = 1;\n' });
    commit(cwd, 'earlier work on the branch');
    write(cwd, { 'src/draft.ts': 'export const draft = 1;\n' });

    const start = hook(cwd, { hook_event_name: 'SessionStart', session_id: 'session-1' });
    expect(start).toMatchObject({ status: 0, stdout: '' });
    expect(runs(cwd, 'npm-runs')).toStrictEqual([]);

    write(cwd, { 'src/rate.ts': 'export const rate = 1;\n' });
    hook(cwd, { hook_event_name: 'Stop', stop_hook_active: false, session_id: 'session-1' });
    expect(runs(cwd, 'vitest-runs')).toStrictEqual([`${UNIT} src/rate.ts`, `${REAL} src/rate.ts`]);
  });

  it('leaves the npm scripts running oxCrap on everything its configs name, with no paths', () => {
    const packageJson = z
      .object({ scripts: z.record(z.string(), z.string()) })
      .parse(JSON.parse(readFileSync(join(repositoryRoot, 'package.json'), 'utf8')));

    expect(packageJson.scripts['oxcrap:app']).toBe('node scripts/oxcrap/oxcrap.ts');
    expect(packageJson.scripts['oxcrap:tooling']).toBe(
      'node scripts/oxcrap/oxcrap.ts -c scripts/oxcrap/.oxcraprc.json',
    );
  });

  it('runs the unit tests again with the browser tests, so oxCrap reads one report of both', () => {
    const cwd = repository();
    write(cwd, {
      'app/card/Card.browser.test.tsx': 'export {};\n',
      'app/card/Card.tsx': 'export {};\n',
      'app/card/useCard.test.ts': 'export {};\n',
    });
    commit(cwd, 'a card');
    hook(cwd, { hook_event_name: 'SessionStart', session_id: 'session-1' });
    // The unit tests `vitest related` ran, which its JSON report lists.
    write(cwd, {
      'app/card/Card.tsx': 'export const changed = 1;\n',
      'vitest-related': 'app/card/useCard.test.ts\n',
      'vitest-loads': 'app/card/Card.tsx\n',
    });

    hook(cwd, { stop_hook_active: false, session_id: 'session-1' });

    expect(runs(cwd, 'vitest-runs')).toStrictEqual([
      `${UNIT} app/card/Card.tsx`,
      `${REAL} app/card/Card.tsx`,
      `${BESIDE} app/card/Card.browser.test.tsx app/card/useCard.test.ts`,
    ]);
    expect(runs(cwd, 'oxcrap-runs')).toStrictEqual([
      'scripts/oxcrap/oxcrap.ts --coverage <run>/browser/coverage-final.json app/card/Card.tsx from browser',
    ]);
  });

  it('gives oxCrap’s findings on the changed files it scores as advice', () => {
    const cwd = repository();
    write(cwd, {
      'src/grade.ts': 'export const grade = 1;\n',
      'src/grade.test.ts': 'export {};\n',
      'src/.hidden/rate.ts': 'export {};\n',
      'oxcrap-fails': '',
    });

    const { context } = hook(cwd, { stop_hook_active: false });

    expect(runs(cwd, 'oxcrap-runs')).toStrictEqual([`${CRAP} src/grade.ts from unit`]);
    expect(context).toBe(
      "oxCrap reports on the changed files, with the coverage of only the tests the hook ran; `npm test && npm run oxcrap:app` scores them with every test's:\n" +
        'CRAP findings:\nsrc/grade.ts:1:8: grade: CRAP 56, complexity 7, coverage 0%.\n\n' +
        'The hook checked only what changed since the branch left main; the definition of done runs every check.\n' +
        'This is advice; the definition of done fails on each of these.',
    );
  });

  it('deletes its own temporary folders, coverage reports included, after oxCrap has read them, and those a killed hook left', () => {
    const cwd = repository();
    const temporary = mkdtempSync(join(tmpdir(), 'splitsmart-stop-hook-test-tmp-'));
    onTestFinished(() => rmSync(temporary, { recursive: true }));
    write(cwd, { 'src/grade.ts': 'export const grade = 1;\n' });
    // Left by a hook killed in 1970, and another program's folder of the same age.
    for (const name of ['splitsmart-stop-hook-killed', 'other-program']) {
      write(temporary, { [`${name}/index`]: '' });
      utimesSync(join(temporary, name), 0, 0);
    }

    hook(cwd, { stop_hook_active: false, session_id: 'session-1' }, { TMPDIR: temporary });

    expect(runs(cwd, 'oxcrap-runs')).toStrictEqual([`${CRAP} src/grade.ts from unit`]);
    // Node keeps its compile cache there too.
    expect(readdirSync(temporary).filter((name) => name.startsWith('splitsmart-'))).toStrictEqual(
      [],
    );
    expect(readdirSync(temporary)).toContain('other-program');
    expect(readdirSync(join(cwd, '.git/claude-stop-hook'))).toStrictEqual(['session-1']);
  });

  it('records many sessions starting at once, while they prune the same old records', async () => {
    const cwd = repository();
    const records = join(cwd, '.git/claude-stop-hook');
    const sessions = Array.from({ length: 32 }, (_, index) => `session-${String(index)}`);
    // Enough old records that the hooks are still listing them while others delete them.
    for (const index of Array.from({ length: 2000 }, (_, at) => at)) {
      write(cwd, { [`.git/claude-stop-hook/old-${String(index)}`]: 'a'.repeat(40) });
      utimesSync(join(records, `old-${String(index)}`), 0, 0);
    }

    const results = await Promise.all(
      sessions.map(
        (session) =>
          new Promise<{ readonly status: number | null; readonly output: string }>((done) => {
            const child = spawn(process.execPath, [script], { cwd });
            let output = '';
            child.stdout.setEncoding('utf8');
            child.stderr.setEncoding('utf8');
            child.stdout.on('data', (chunk: string) => (output += chunk));
            child.stderr.on('data', (chunk: string) => (output += chunk));
            child.on('close', (status) => done({ status, output }));
            child.stdin.end(
              JSON.stringify({ cwd, hook_event_name: 'SessionStart', session_id: session }),
            );
          }),
      ),
    );

    expect(results).toStrictEqual(sessions.map(() => ({ status: 0, output: '' })));
    expect(readdirSync(records).toSorted()).toStrictEqual(sessions.toSorted());
  });

  it('says why it can’t read its input on standard error only, since it may be a SessionStart’s', () => {
    const cwd = repository();

    const result = spawnSync(process.execPath, [script], {
      cwd,
      input: '{"hook_event_name": "SessionStart", ',
      encoding: 'utf8',
    });

    expect(result.status).toBe(0);
    expect(result.stdout).toBe('');
    expect(result.stderr).toMatch(/^The Stop hook couldn't run: /);
  });

  it('runs the tests, stories and helpers that import a changed test helper, but no motion test', () => {
    const cwd = repository();
    write(cwd, {
      'src/list/list.testing.ts': 'export const listed = 1;\n',
      'app/room/Room.browser.test.tsx': "import { listed } from '@/list/list.testing';\n",
      'app/room/Room.motion.browser.test.tsx': "import { listed } from '@/list/list.testing';\n",
      'app/room/Unrelated.browser.test.tsx': '// Mentions list.testing, imports nothing.\n',
      'src/other/Other.stories.tsx': "import { listed } from '../list/list.testing';\n",
      'src/table/table.testing.ts': "export { listed } from '@/list/list.testing';\n",
      'src/table/Table.test.ts': "import { listed } from './table.testing.ts';\n",
    });
    commit(cwd, 'a helper');
    hook(cwd, { hook_event_name: 'SessionStart', session_id: 'session-1' });

    write(cwd, { 'src/list/list.testing.ts': 'export const listed = 2;\n' });
    hook(cwd, { stop_hook_active: false, session_id: 'session-1' });

    const followed = 'src/list/list.testing.ts src/table/Table.test.ts src/table/table.testing.ts';
    expect(runs(cwd, 'vitest-runs')).toStrictEqual([
      `${UNIT} ${followed}`,
      `${REAL} ${followed}`,
      `${BESIDE} app/room/Room.browser.test.tsx`,
      `${STORIES} src/other/Other.stories.tsx`,
    ]);
  });

  it('runs the tooling tests a change needs, and oxCrap with its own config on its own changed code, with the tooling unit tests’ coverage', () => {
    const cwd = repository();
    write(cwd, {
      'scripts/oxcrap/check.ts': 'export {};\n',
      'scripts/oxcrap/check.test.ts': 'export {};\n',
      'scripts/oxcrap/features/steps.ts': 'export {};\n',
      'scripts/tool.ts': 'export {};\n',
      'oxcrap-fails': '',
    });

    const { context } = hook(cwd, { stop_hook_active: false });

    // Its own changed code, but not its tests, its features or another script: as its config says.
    const files =
      'scripts/oxcrap/check.test.ts scripts/oxcrap/check.ts scripts/oxcrap/features/steps.ts scripts/tool.ts';
    expect(runs(cwd, 'npm-runs')).toStrictEqual(['lint', 'typecheck']);
    expect(runs(cwd, 'vitest-runs')).toStrictEqual([
      `${TOOLING_UNIT} ${files}`,
      `${TOOLING_REAL} ${files}`,
    ]);
    expect(runs(cwd, 'oxcrap-runs')).toStrictEqual([
      `${TOOLING_CRAP} scripts/oxcrap/check.ts from tooling`,
    ]);
    expect(context).toContain(
      "oxCrap reports on the changed files, with the coverage of only the tests the hook ran; `npm run test:tooling && npm run oxcrap:tooling` scores them with every test's:\nCRAP findings:",
    );

    write(cwd, {
      'scripts/oxcrap/check.ts': 'export const changed = 1;\n',
      'vitest-fails': '-c vitest.tooling.config.ts',
    });
    expect(hook(cwd, { stop_hook_active: false }).context).toContain(
      "oxCrap didn't score scripts/oxcrap/check.ts, since a test this stop ran fails. It scores it at the next stop whose tests all pass.",
    );
    expect(runs(cwd, 'oxcrap-runs')).toStrictEqual([]);
  });

  it('says why it couldn’t record a session’s start on standard error, where Claude doesn’t read it', () => {
    const cwd = repository();
    // A file where the hook keeps its records' folder, so it can't make the folder.
    write(cwd, { '.git/claude-stop-hook': '' });

    const start = hook(cwd, { hook_event_name: 'SessionStart', session_id: 'session-1' });

    expect(start).toMatchObject({ status: 0, stdout: '' });
    expect(start.stderr).toMatch(
      /^The Stop hook couldn't run: EEXIST: file already exists, mkdir /,
    );
    expect(hook(cwd, { stop_hook_active: false }).context).toMatch(
      /^The Stop hook couldn't run: EEXIST: file already exists, mkdir /,
    );
  });

  it('records a session’s start without the packages, and says at a stop to run `npm ci`, exiting 0', () => {
    const cwd = repository();
    // A copy of the hook with no node_modules beside it or above it.
    const copy = copyOfHook();
    const copied = join(copy, 'scripts/stop-hook/stop-hook.ts');
    function run(input: object) {
      return spawnSync(process.execPath, [copied], {
        cwd,
        input: JSON.stringify({ cwd, ...input }),
        encoding: 'utf8',
      });
    }

    const start = run({ hook_event_name: 'SessionStart', session_id: 'session-1' });
    write(cwd, { 'src/grade.ts': 'export const grade = 1;\n' });
    const stop = run({ stop_hook_active: false, session_id: 'session-1' });

    // A start needs only git.
    expect(start).toMatchObject({ status: 0, stdout: '', stderr: '' });
    expect(readFileSync(join(cwd, '.git/claude-stop-hook/session-1'), 'utf8')).toMatch(
      /^[0-9a-f]{40}\nhead [0-9a-f]{40}$/,
    );
    expect(stop).toMatchObject({ status: 0, stderr: '' });
    expect(hookOutput.parse(JSON.parse(stop.stdout)).hookSpecificOutput.additionalContext).toMatch(
      /^The Stop hook couldn't run: Cannot find package '[^']+' imported from [^\n]+\nRun `npm ci` to install the packages it needs\.$/,
    );
  });

  it('still reports what lint finds when the session only deleted a file and oxfmt isn’t installed', () => {
    const cwd = repository();
    // A copy of the hook beside every package but oxfmt.
    const copy = copyOfHook();
    mkdirSync(join(copy, 'node_modules'));
    const packages = join(repositoryRoot, 'node_modules');
    for (const name of readdirSync(packages).filter((entry) => entry !== 'oxfmt')) {
      symlinkSync(join(packages, name), join(copy, 'node_modules', name), 'junction');
    }
    const copied = join(copy, 'scripts/stop-hook/stop-hook.ts');
    const session = { session_id: 'session-1' };
    hook(cwd, { hook_event_name: 'SessionStart', ...session }, {}, copied);
    rmSync(join(cwd, 'src/keep.ts'));

    const { context } = hook(
      cwd,
      { stop_hook_active: false, ...session },
      { LINT_FAILS: '1' },
      copied,
    );

    expect(context).toContain('lint: 1 problem');
    expect(context).not.toContain("couldn't run");
  });

  it('formats only the files changed since the last stop, in place, before lint and the type check, `.feature` files too, and counts its own formatting as no change at the next stop', () => {
    const cwd = repository();
    write(cwd, {
      'src/messy.ts': 'export const messy=1\n',
      'e2e/features/messy.feature': 'Feature:   Messy\n',
    });
    commit(cwd, 'files formatted badly, which the session won’t change');
    hook(cwd, { hook_event_name: 'SessionStart', session_id: 'session-1' });
    write(cwd, {
      'src/grade.ts': 'export const grade=1\n',
      'e2e/features/grade.feature': 'Feature:   Grade\n',
      'vitest-fails': '--project unit',
    });

    const { context } = hook(cwd, { stop_hook_active: false, session_id: 'session-1' });

    expect(readFileSync(join(cwd, 'src/grade.ts'), 'utf8')).toBe('export const grade = 1;\n');
    expect(readFileSync(join(cwd, 'e2e/features/grade.feature'), 'utf8')).toBe('Feature: Grade\n');
    expect(readFileSync(join(cwd, 'src/messy.ts'), 'utf8')).toBe('export const messy=1\n');
    expect(readFileSync(join(cwd, 'e2e/features/messy.feature'), 'utf8')).toBe(
      'Feature:   Messy\n',
    );
    expect(runs(cwd, 'npm-runs')).toStrictEqual([
      'lint',
      'lint saw export const grade = 1;',
      'typecheck',
    ]);
    expect(context).toMatch(
      /^The hook formatted e2e\/features\/grade\.feature, src\/grade\.ts in place, as `npm run format` would\.\n\nThe unit tests the changes affect fail\./,
    );

    rmSync(join(cwd, 'vitest-fails'));
    expect(hook(cwd, { stop_hook_active: false, session_id: 'session-1' })).toMatchObject({
      status: 0,
      stdout: '',
    });
    expect(runs(cwd, 'npm-runs')).toStrictEqual([]);
  });

  it('formats nothing at a first stop with no record, and never again a file an earlier stop saw', () => {
    const cwd = repository();
    write(cwd, { 'src/early.ts': 'export const early=1\n' });

    hook(cwd, { stop_hook_active: false, session_id: 'session-1' });
    write(cwd, { 'src/grade.ts': 'export const grade=1\n' });
    hook(cwd, { stop_hook_active: false, session_id: 'session-1' });

    expect(readFileSync(join(cwd, 'src/early.ts'), 'utf8')).toBe('export const early=1\n');
    expect(readFileSync(join(cwd, 'src/grade.ts'), 'utf8')).toBe('export const grade = 1;\n');
  });

  it('formats files named with a leading `!` or `-` as files, and leaves symlinks and what they point to', () => {
    const cwd = repository();
    write(cwd, { 'src/messy.ts': 'export const messy=1\n', 'src/folder/inner.ts': 'export {};\n' });
    commit(cwd, 'a file formatted badly, which the session won’t change');
    hook(cwd, { hook_event_name: 'SessionStart', session_id: 'session-1' });
    write(cwd, {
      'src/!bang.ts': 'export const bang=1\n',
      'src/-dash.ts': 'export const dash=1\n',
    });
    symlinkSync('messy.ts', join(cwd, 'src/link.ts'));
    symlinkSync('folder', join(cwd, 'src/linked-folder'));

    const result = hook(cwd, { stop_hook_active: false, session_id: 'session-1' });

    expect(result.context ?? '').not.toContain("couldn't run");
    expect(readFileSync(join(cwd, 'src/!bang.ts'), 'utf8')).toBe('export const bang = 1;\n');
    expect(readFileSync(join(cwd, 'src/-dash.ts'), 'utf8')).toBe('export const dash = 1;\n');
    expect(readFileSync(join(cwd, 'src/messy.ts'), 'utf8')).toBe('export const messy=1\n');
  });

  it('says formatting fails on a file it can’t parse, and runs lint and the type check still', () => {
    const cwd = repository();
    hook(cwd, { hook_event_name: 'SessionStart', session_id: 'session-1' });
    write(cwd, {
      'src/grade.ts': 'export const grade = (\n',
      'src/rate.ts': 'export const rate=1\n',
    });

    const { context } = hook(cwd, { stop_hook_active: false, session_id: 'session-1' });

    expect(readFileSync(join(cwd, 'src/grade.ts'), 'utf8')).toBe('export const grade = (\n');
    expect(readFileSync(join(cwd, 'src/rate.ts'), 'utf8')).toBe('export const rate = 1;\n');
    expect(context).toMatch(
      /^The hook formatted src\/rate\.ts in place, as `npm run format` would\.\n\nFormatting fails, so the files it names stay as they are:\n[^]*src\/grade\.ts/,
    );
    expect(runs(cwd, 'npm-runs')).toStrictEqual([
      'lint',
      'lint saw export const grade = (',
      'typecheck',
    ]);
  });

  // A process group, and killing one, are POSIX's.
  it.skipIf(process.platform === 'win32')(
    'treats a stop killed during its checks as a crash: the next stop says so once, and checks only what changed since it',
    async () => {
      const cwd = repository();
      hook(cwd, { hook_event_name: 'SessionStart', session_id: 'session-1' });
      write(cwd, { 'src/grade.ts': 'export const grade = 1;\n' });

      expect(await killedHook(cwd, { stop_hook_active: false, session_id: 'session-1' })).toBe(
        'SIGKILL',
      );
      expect(runs(cwd, 'npm-runs')).toStrictEqual([
        'lint',
        'lint saw export const grade = 1;',
        'typecheck',
      ]);

      write(cwd, { 'src/rate.ts': 'export const rate = 1;\n', 'vitest-fails': '--project unit' });
      const { context } = hook(cwd, { stop_hook_active: false, session_id: 'session-1' });

      expect(context).toMatch(
        /^The hook's last stop didn't finish, so it may have reached its 180 s time limit\. This stop checks only what changed since then; the definition of done checks the rest\.\n\nThe unit tests the changes affect fail\./,
      );
      expect(runs(cwd, 'vitest-runs')).toStrictEqual([
        `${UNIT} src/rate.ts`,
        `${REAL} src/rate.ts`,
      ]);

      write(cwd, { 'src/total.ts': 'export const total = 1;\n' });
      expect(hook(cwd, { stop_hook_active: false, session_id: 'session-1' }).context).not.toMatch(
        /didn't finish/,
      );
    },
  );

  it.each([
    ['LINT_FAILS', '`npm run lint` fails. Fix it first:\nlint: 1 problem'],
    [
      'TYPECHECK_FAILS',
      '`npm run typecheck` fails. Fix it first:\nsrc/grade.ts(1,14): error TS2322',
    ],
  ])(
    'runs neither the tests nor oxCrap while %s, then all of them once more, for the first change too, at the follow-up stop, and no further round',
    (variable, failure) => {
      const cwd = repository();
      hook(cwd, { hook_event_name: 'SessionStart', session_id: 'session-1' });
      write(cwd, { 'src/grade.ts': 'export const grade = 1;\n' });

      const gated = hook(
        cwd,
        { stop_hook_active: false, session_id: 'session-1' },
        {
          [variable]: '1',
        },
      );

      expect(gated.context).toBe(
        `${failure}\n\n` +
          "The tests and oxCrap didn't run, since lint or the type check fails. Once you've fixed it, the hook runs them all when you stop.\n\n" +
          "The hook checked only what changed since this session's last stop, or its start; the definition of done runs every check.\n" +
          'This is advice; the definition of done fails on each of these.',
      );
      expect(runs(cwd, 'vitest-runs')).toStrictEqual([]);
      expect(runs(cwd, 'oxcrap-runs')).toStrictEqual([]);

      // Claude continues: its tool calls fix the error elsewhere, and commit, then Claude Code stops
      // again with `stop_hook_active`, as it does whatever tools Claude called in between.
      write(cwd, { 'src/fix.ts': 'export const fix = 1;\n' });
      commit(cwd, 'the fix');
      const followUp = hook(cwd, { stop_hook_active: true, session_id: 'session-1' });
      expect(followUp).toMatchObject({ status: 0, stdout: '' });
      expect(runs(cwd, 'vitest-runs')).toStrictEqual([
        `${UNIT} src/fix.ts src/grade.ts`,
        `${REAL} src/fix.ts src/grade.ts`,
      ]);
      expect(runs(cwd, 'oxcrap-runs')).toStrictEqual([`${CRAP} src/fix.ts src/grade.ts from unit`]);

      // A second follow-up in the same turn is quiet, whatever changed.
      write(cwd, { 'src/more.ts': 'export const more = 1;\n' });
      expect(hook(cwd, { stop_hook_active: true, session_id: 'session-1' }).stdout).toBe('');
      expect(runs(cwd, 'npm-runs')).toStrictEqual([
        'lint',
        'lint saw export const grade = 1;',
        'typecheck',
        'lint',
        'lint saw export const grade = 1;',
        'typecheck',
      ]);
    },
  );

  it('gives a follow-up stop that fails the gate again no further round, and says they run at a later turn’s stop', () => {
    const cwd = repository();
    hook(cwd, { hook_event_name: 'SessionStart', session_id: 'session-1' });
    write(cwd, { 'src/grade.ts': 'export const grade = 1;\n' });
    const failing = { TYPECHECK_FAILS: '1' };
    hook(cwd, { stop_hook_active: false, session_id: 'session-1' }, failing);

    write(cwd, { 'src/grade.ts': 'export const grade = 2;\n' });
    const again = hook(cwd, { stop_hook_active: true, session_id: 'session-1' }, failing);
    write(cwd, { 'src/grade.ts': 'export const grade = 3;\n' });
    const quiet = hook(cwd, { stop_hook_active: true, session_id: 'session-1' }, failing);

    expect(again.context).toContain(
      "The tests and oxCrap didn't run, since lint or the type check still fails. They run at your next stop after this turn that changes a file.",
    );
    expect(quiet.stdout).toBe('');
    expect(runs(cwd, 'vitest-runs')).toStrictEqual([]);
  });

  it('scores with oxCrap only once every test the stop ran passed, a real test and a story too, and last', () => {
    const cwd = repository();
    write(cwd, {
      'app/card/Card.tsx': 'export {};\n',
      'app/card/Card.stories.tsx': 'export {};\n',
    });
    commit(cwd, 'a card');
    hook(cwd, { hook_event_name: 'SessionStart', session_id: 'session-1' });

    for (const failing of ['--project real', '--project storybook']) {
      write(cwd, {
        'app/card/Card.tsx': `export const failing = '${failing}';\n`,
        'vitest-fails': failing,
      });
      expect(hook(cwd, { stop_hook_active: false, session_id: 'session-1' }).context).toContain(
        "oxCrap didn't score app/card/Card.tsx, since a test this stop ran fails. It scores it at the next stop whose tests all pass.",
      );
      expect(runs(cwd, 'oxcrap-runs')).toStrictEqual([]);
    }

    rmSync(join(cwd, 'vitest-fails'));
    runs(cwd, 'vitest-runs');
    write(cwd, { 'app/card/Card.tsx': 'export const passing = 1;\n' });
    hook(cwd, { stop_hook_active: false, session_id: 'session-1' });
    expect(runs(cwd, 'vitest-runs')).toStrictEqual([
      `${UNIT} app/card/Card.tsx`,
      `${REAL} app/card/Card.tsx`,
      `${STORIES} app/card/Card.stories.tsx`,
    ]);
    expect(runs(cwd, 'oxcrap-runs')).toStrictEqual([`${CRAP} app/card/Card.tsx from unit`]);
  });

  it('formats a changed file outside the app and tooling, and runs nothing else for it', () => {
    const cwd = repository();
    hook(cwd, { hook_event_name: 'SessionStart', session_id: 'session-1' });
    write(cwd, { 'docs/guide.md': '#  Guide\n' });

    expect(hook(cwd, { stop_hook_active: false, session_id: 'session-1' })).toMatchObject({
      status: 0,
      stdout: '',
    });
    expect(readFileSync(join(cwd, 'docs/guide.md'), 'utf8')).toBe('# Guide\n');
    expect(runs(cwd, 'npm-runs')).toStrictEqual([]);
    expect(runs(cwd, 'vitest-runs')).toStrictEqual([]);
  });

  // The variables name only repositories these tests make, so a hook that followed them would still
  // never reach the real checkout.
  it.each([
    ['the session’s own', (cwd: string) => join(cwd, '.git')],
    ['the session’s own by a relative path', () => '.git'],
    ['another', () => join(repository(), '.git')],
  ])(
    'checks the repository a session in a subfolder is in when a git hook’s variables name %s',
    (_, folderNamed) => {
      const cwd = repository();
      const gitDir = folderNamed(cwd);
      const inherited = {
        GIT_DIR: gitDir,
        GIT_INDEX_FILE: join(gitDir, 'index'),
        GIT_PREFIX: 'src/',
        LINT_FAILS: '1',
      };
      const session = { cwd: join(cwd, 'src'), session_id: 'session-1' };
      hook(cwd, { hook_event_name: 'SessionStart', ...session }, inherited);
      write(cwd, { 'src/grade.ts': 'export const grade = 1;\n' });

      expect(hook(cwd, { stop_hook_active: false, ...session }, inherited).context).toBe(
        '`npm run lint` fails. Fix it first:\nlint: 1 problem\n\n' +
          "The tests and oxCrap didn't run, since lint or the type check fails. Once you've fixed it, the hook runs them all when you stop.\n\n" +
          "The hook checked only what changed since this session's last stop, or its start; the definition of done runs every check.\n" +
          'This is advice; the definition of done fails on each of these.',
      );
    },
  );

  it('keeps a git hook’s repository from the checks it starts, and passes on git’s settings', () => {
    const cwd = repository();
    const lint = `node -e "console.log('given', Object.keys(process.env).filter((name) => /^GIT_(DIR|INDEX_FILE|PREFIX|CONFIG_COUNT)$/.test(name)).join()); process.exit(1)"`;
    write(cwd, {
      'package.json': JSON.stringify({ scripts: { ...scripts, lint } }),
      'src/grade.ts': 'export const grade = 1;\n',
    });

    const { context } = hook(
      cwd,
      { stop_hook_active: false },
      {
        GIT_CONFIG_COUNT: '0',
        GIT_DIR: join(cwd, '.git'),
        GIT_INDEX_FILE: join(cwd, '.git/index'),
        GIT_PREFIX: '',
      },
    );

    expect(context).toContain('`npm run lint` fails. Fix it first:\ngiven GIT_CONFIG_COUNT\n');
  });
});
