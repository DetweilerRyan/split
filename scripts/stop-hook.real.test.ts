import { spawn, spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it, onTestFinished } from 'vitest';
import { z } from 'zod';

const script = fileURLToPath(new URL('./stop-hook.ts', import.meta.url));

/** What the hook prints when it has advice. */
const hookOutput = z.object({
  hookSpecificOutput: z.object({ hookEventName: z.string(), additionalContext: z.string() }),
});

// Fakes of the npm scripts the hook runs. `lint` fails when LINT_FAILS is set, and
// `check:entry-imports` when a file named entry-imports-fails exists. Each adds its name to
// npm-runs, and so do `test`, `test:tooling`, `oxcrap:app` and `oxcrap:tooling`, which the hook
// must not run: it runs Vitest and oxCrap on the changed files itself.
function named(name: string, then = '') {
  return `node -e "require('fs').appendFileSync('npm-runs', '${name}\\n'); ${then}"`;
}
const scripts = {
  lint: named(
    'lint',
    "if (process.env.LINT_FAILS) { console.log('lint: 1 problem'); process.exit(1) }",
  ),
  'check:entry-imports': named(
    'check:entry-imports',
    "if (require('fs').existsSync('entry-imports-fails')) { console.log('app/page.tsx imports zod statically'); process.exit(1) }",
  ),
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
  'run --project unit --project browser (chromium) --project motion (chromium) --passWithNoTests --coverage.reportsDirectory=<run>/browser';
const STORIES = 'run --project storybook --coverage.enabled=false --passWithNoTests';
const NAMED_TOOLING = 'run -c vitest.tooling-real.config.ts --passWithNoTests';
const TOOLING_UNIT =
  'related --run -c vitest.tooling.config.ts --passWithNoTests --coverage.reportsDirectory=<run>/tooling';
const TOOLING_UNIT_SHOWN =
  'related --run -c vitest.tooling.config.ts --coverage.enabled=false --passWithNoTests';
const TOOLING_REAL = 'related --run -c vitest.tooling-real.config.ts --passWithNoTests';
/** How the hook starts oxCrap on the app's changed files, and on its own. */
const CRAP = 'scripts/oxcrap/oxcrap.ts --coverage <run>/unit/coverage-final.json';
const TOOLING_CRAP =
  'scripts/oxcrap/oxcrap.ts -c scripts/oxcrap/.oxcraprc.json --coverage <run>/tooling/coverage-final.json';
/** The advice's last two lines, after a session's first stop. */
const SINCE_LAST_STOP =
  "The hook checked only what changed since this session's last stop, or its start; the definition of done runs every check.\nThis is advice; the definition of done fails on each of these.";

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
      'node_modules\nentry-imports-fails\nvitest-fails\nvitest-loads\nvitest-related\nvitest-runs\nnpm-runs\noxcrap-fails\noxcrap-runs\n',
    'src/keep.ts': 'export const keep = 1;\n',
  });
  chmodSync(join(cwd, 'node_modules/.bin/vitest'), 0o755);
  git(cwd, 'init', '--quiet', '--initial-branch=main');
  commit(cwd, 'base');
  git(cwd, 'checkout', '--quiet', '-b', 'work');
  return cwd;
}

function hook(cwd: string, input: object, env: Readonly<Record<string, string>> = {}) {
  const result = spawnSync(process.execPath, [script], {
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

/** Each line the fakes added to `file` since it was last read, which this empties. */
function runs(cwd: string, file: 'vitest-runs' | 'npm-runs' | 'oxcrap-runs') {
  const path = join(cwd, file);
  if (!existsSync(path)) return [];
  const lines = readFileSync(path, 'utf8').trimEnd().split('\n');
  rmSync(path);
  return lines;
}

// Each test runs the hook, which runs git and the fakes, several times: under load one took 6.6 s.
describe('stop-hook', { timeout: 60_000 }, () => {
  it('gives Claude what fails as additional context, saying what it checked, and exits 0', () => {
    const cwd = repository();
    write(cwd, { 'src/grade.ts': 'export const grade = 1;\n', 'vitest-fails': '--project unit' });

    const result = hook(cwd, { stop_hook_active: false });

    expect(result.status).toBe(0);
    expect(result.output?.hookEventName).toBe('Stop');
    expect(result.context).toBe(
      `The unit tests the changes affect fail. Run them again with \`npx vitest ${UNIT_SHOWN} src/grade.ts\`:\nFAIL adds up\n\n` +
        "oxCrap didn't score src/grade.ts, since a test run that fails writes no coverage report.\n\n" +
        'The hook checked only what changed since the branch left main; the definition of done runs every check.\n' +
        'This is advice; the definition of done fails on each of these.',
    );
  });

  it('runs lint, the tests a changed module affects, oxCrap on it, and the entry imports check, and never the full tests', () => {
    const cwd = repository();
    write(cwd, { 'src/grade.ts': 'export const grade = 1;\n' });

    expect(hook(cwd, { stop_hook_active: false })).toMatchObject({ status: 0, stdout: '' });
    expect(runs(cwd, 'npm-runs')).toStrictEqual(['lint', 'check:entry-imports']);
    expect(runs(cwd, 'vitest-runs')).toStrictEqual([
      `${UNIT} src/grade.ts`,
      `${REAL} src/grade.ts`,
    ]);
    expect(runs(cwd, 'oxcrap-runs')).toStrictEqual([`${CRAP} src/grade.ts from unit`]);
  });

  it('checks only the files changed since the session’s last stop', () => {
    const cwd = repository();
    const stop = { stop_hook_active: false, session_id: 'session-1' };
    write(cwd, { 'src/grade.ts': 'export const grade = 1;\n' });
    hook(cwd, stop);
    expect(runs(cwd, 'vitest-runs')).toStrictEqual([
      `${UNIT} src/grade.ts`,
      `${REAL} src/grade.ts`,
    ]);

    write(cwd, { 'src/rate.ts': 'export const rate = 1;\n', 'vitest-fails': 'src/rate.ts' });

    expect(hook(cwd, stop).context).toBe(
      `The unit tests the changes affect fail. Run them again with \`npx vitest ${UNIT_SHOWN} src/rate.ts\`:\nFAIL adds up\n\n` +
        `The real tests the changes affect fail. Run them again with \`npx vitest ${REAL} src/rate.ts\`:\nFAIL adds up\n\n` +
        `oxCrap didn't score src/rate.ts, since a test run that fails writes no coverage report.\n\n${SINCE_LAST_STOP}`,
    );
    expect(runs(cwd, 'vitest-runs')).toStrictEqual([`${UNIT} src/rate.ts`, `${REAL} src/rate.ts`]);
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

  it('keeps the record a session already has when it starts again, as on a resume', () => {
    const cwd = repository();
    const start = { hook_event_name: 'SessionStart', session_id: 'session-1' };
    hook(cwd, start);
    write(cwd, { 'src/grade.ts': 'export const grade = 1;\n' });

    hook(cwd, start);

    hook(cwd, { stop_hook_active: false, session_id: 'session-1' });
    expect(runs(cwd, 'vitest-runs')).toStrictEqual([
      `${UNIT} src/grade.ts`,
      `${REAL} src/grade.ts`,
    ]);
  });

  it('checks everything changed since the merge base with main when the session has no record', () => {
    const cwd = repository();
    write(cwd, { 'src/grade.ts': 'export const grade = 1;\n' });
    commit(cwd, 'earlier work on the branch');
    write(cwd, { 'src/rate.ts': 'export const rate = 1;\n' });

    hook(cwd, { stop_hook_active: false, session_id: 'session-1' });

    expect(runs(cwd, 'vitest-runs')).toStrictEqual([
      `${UNIT} src/grade.ts src/rate.ts`,
      `${REAL} src/grade.ts src/rate.ts`,
    ]);
  });

  it('counts a record git doesn’t know, as an older hook’s fingerprint is, as no record', () => {
    const cwd = repository();
    write(cwd, { 'src/grade.ts': 'export const grade = 1;\n' });
    const stop = { stop_hook_active: false, session_id: 'session-1' };
    hook(cwd, stop);
    runs(cwd, 'vitest-runs');
    const record = join(cwd, '.git/claude-stop-hook/session-1');
    expect(readFileSync(record, 'utf8')).toMatch(/^[0-9a-f]{40}$/);

    writeFileSync(record, 'a'.repeat(64));

    hook(cwd, stop);
    expect(runs(cwd, 'vitest-runs')).toStrictEqual([
      `${UNIT} src/grade.ts`,
      `${REAL} src/grade.ts`,
    ]);
  });

  it('says it has neither a record nor main to compare with, once, and compares with that stop from then on', () => {
    const cwd = repository();
    git(cwd, 'branch', '--quiet', '-D', 'main');
    write(cwd, { 'src/grade.ts': 'export const grade = 1;\n' });
    const stop = { stop_hook_active: false, session_id: 'session-1' };

    expect(hook(cwd, stop).context).toBe(
      "The Stop hook couldn't find origin/main or main to compare with.",
    );
    expect(runs(cwd, 'npm-runs')).toStrictEqual([]);

    write(cwd, { 'src/rate.ts': 'export const rate = 1;\n' });
    expect(hook(cwd, stop)).toMatchObject({ status: 0, stdout: '' });
    expect(runs(cwd, 'vitest-runs')).toStrictEqual([`${UNIT} src/rate.ts`, `${REAL} src/rate.ts`]);
  });

  it('says nothing, and runs nothing, at a session’s next stop if nothing has changed, and checks again after an edit', () => {
    const cwd = repository();
    write(cwd, { 'src/grade.ts': 'export const grade = 1;\n', 'vitest-fails': '--project unit' });
    const stop = { stop_hook_active: false, session_id: 'session-1' };

    expect(hook(cwd, stop).context).toContain('The unit tests the changes affect fail.');
    runs(cwd, 'npm-runs');
    expect(hook(cwd, stop)).toMatchObject({ status: 0, stdout: '' });
    expect(runs(cwd, 'npm-runs')).toStrictEqual([]);

    write(cwd, { 'src/grade.ts': 'export const grade = 2;\n' });
    expect(hook(cwd, stop).context).toContain('The unit tests the changes affect fail.');
  });

  it('notices a new file’s contents changing, a commit that changes files, and a deleted file', () => {
    const cwd = repository();
    const stop = { stop_hook_active: false, session_id: 'session-1' };
    write(cwd, { 'src/new.ts': 'export const a = 1;\n' });
    hook(cwd, stop);
    runs(cwd, 'vitest-runs');

    write(cwd, { 'src/new.ts': 'export const a = 2;\n' });
    hook(cwd, stop);
    expect(runs(cwd, 'vitest-runs')).toStrictEqual([`${UNIT} src/new.ts`, `${REAL} src/new.ts`]);

    // A commit of what the last stop saw changes no file.
    commit(cwd, 'add');
    hook(cwd, stop);
    expect(runs(cwd, 'vitest-runs')).toStrictEqual([]);

    git(cwd, 'rm', '--quiet', 'src/keep.ts');
    write(cwd, { 'src/rate.ts': 'export const rate = 1;\n' });
    commit(cwd, 'replace');
    runs(cwd, 'oxcrap-runs');
    hook(cwd, stop);
    // The deleted file counts as a change, and isn't named to Vitest or oxCrap, which have
    // nothing to find.
    expect(runs(cwd, 'vitest-runs')).toStrictEqual([`${UNIT} src/rate.ts`, `${REAL} src/rate.ts`]);
    expect(runs(cwd, 'oxcrap-runs')).toStrictEqual([`${CRAP} src/rate.ts from unit`]);

    rmSync(join(cwd, 'src/rate.ts'));
    hook(cwd, stop);
    expect(runs(cwd, 'npm-runs').slice(-2)).toStrictEqual(['lint', 'check:entry-imports']);
    expect(runs(cwd, 'vitest-runs')).toStrictEqual([]);
    expect(runs(cwd, 'oxcrap-runs')).toStrictEqual([]);
  });

  it('leaves the repository’s index and stash as they were', () => {
    const cwd = repository();
    write(cwd, {
      'src/staged.ts': 'export const staged = 1;\n',
      'src/unstaged.ts': 'export const unstaged = 1;\n',
    });
    git(cwd, 'add', 'src/staged.ts');
    const before = git(cwd, 'status', '--porcelain');

    hook(cwd, { hook_event_name: 'SessionStart', session_id: 'session-1' });
    hook(cwd, { stop_hook_active: false, session_id: 'session-1' });
    hook(cwd, { stop_hook_active: false, session_id: 'session-2' });

    expect(before).toBe('A  src/staged.ts\n?? src/unstaged.ts\n');
    expect(git(cwd, 'status', '--porcelain')).toBe(before);
    expect(git(cwd, 'stash', 'list')).toBe('');
    expect(runs(cwd, 'vitest-runs')).toStrictEqual([
      `${UNIT} src/staged.ts src/unstaged.ts`,
      `${REAL} src/staged.ts src/unstaged.ts`,
    ]);
  });

  it('keeps each session’s record apart, and checks every stop without a session id', () => {
    const cwd = repository();
    write(cwd, { 'src/grade.ts': 'export const grade = 1;\n', 'vitest-fails': '--project unit' });
    const fails = 'The unit tests the changes affect fail.';

    expect(hook(cwd, { stop_hook_active: false, session_id: 'one' }).context).toContain(fails);
    expect(hook(cwd, { stop_hook_active: false, session_id: 'two' }).context).toContain(fails);
    expect(hook(cwd, { stop_hook_active: false }).context).toContain(fails);
    expect(hook(cwd, { stop_hook_active: false }).context).toContain(fails);
    expect(hook(cwd, { stop_hook_active: false, session_id: '' }).context).toContain(fails);
    expect(hook(cwd, { stop_hook_active: false, session_id: '' }).context).toContain(fails);
  });

  it('says nothing when Claude is already continuing because of a stop hook', () => {
    const cwd = repository();
    write(cwd, { 'src/grade.ts': 'export const grade = 1;\n', 'vitest-fails': '--project unit' });

    expect(hook(cwd, { stop_hook_active: true })).toMatchObject({ status: 0, stdout: '' });
    expect(runs(cwd, 'npm-runs')).toStrictEqual([]);
  });

  it('says nothing, and runs nothing, when neither the app nor tooling has changed', () => {
    const cwd = repository();
    write(cwd, { 'README.md': 'Changed.\n', 'docs/guide.test.ts': 'export {};\n' });

    expect(hook(cwd, { stop_hook_active: false }, { LINT_FAILS: '1' })).toMatchObject({
      status: 0,
      stdout: '',
    });
    expect(runs(cwd, 'npm-runs')).toStrictEqual([]);
    expect(runs(cwd, 'vitest-runs')).toStrictEqual([]);
    expect(runs(cwd, 'oxcrap-runs')).toStrictEqual([]);
  });

  it('runs the tests and stories beside a changed module, motion tests included, naming each browser test and story to Vitest', () => {
    const cwd = repository();
    write(cwd, {
      'app/card/Card.browser.test.tsx': 'export {};\n',
      'app/card/Card.motion.browser.test.tsx': 'export {};\n',
      'app/card/Card.property.test.ts': 'export {};\n',
      'app/card/Card.stories.tsx': 'export {};\n',
      'app/card/Card.test.ts': 'export {};\n',
      'app/card/Card.testing.ts': 'export {};\n',
      'app/card/Card.tsx': 'export {};\n',
      'app/card/CardList.browser.test.tsx': 'export {};\n',
      'app/card/CardList.tsx': 'export {};\n',
    });
    commit(cwd, 'a card');
    const stop = { stop_hook_active: false, session_id: 'session-1' };
    hook(cwd, { hook_event_name: 'SessionStart', session_id: 'session-1' });

    write(cwd, { 'app/card/Card.testing.ts': 'export const changed = 1;\n' });
    hook(cwd, stop);
    // A module's test helper is beside the same tests, by its name up to the first dot, and
    // oxCrap doesn't score it.
    const unit = 'app/card/Card.property.test.ts app/card/Card.test.ts';
    const browser = 'app/card/Card.browser.test.tsx app/card/Card.motion.browser.test.tsx';
    expect(runs(cwd, 'vitest-runs')).toStrictEqual([
      `${UNIT} ${unit} app/card/Card.testing.ts`,
      `${REAL} ${unit} app/card/Card.testing.ts`,
      `${BESIDE} ${browser}`,
      `${STORIES} app/card/Card.stories.tsx`,
    ]);
    expect(runs(cwd, 'oxcrap-runs')).toStrictEqual([]);
  });

  it('narrows oxCrap only by naming the changed files on its command line', () => {
    const cwd = repository();
    write(cwd, { 'src/grade.ts': 'export const grade = 1;\n' });
    commit(cwd, 'earlier work');
    hook(cwd, { hook_event_name: 'SessionStart', session_id: 'session-1' });
    write(cwd, {
      'src/rate.ts': 'export const rate = 1;\n',
      'app/page.tsx': 'export default function Page() {}\n',
    });

    hook(cwd, { stop_hook_active: false, session_id: 'session-1' });

    // The changed files, as `<path>...` arguments, and no option of the hook's own: oxCrap
    // itself knows nothing of what changed.
    expect(runs(cwd, 'oxcrap-runs')).toStrictEqual([`${CRAP} app/page.tsx src/rate.ts from unit`]);
  });

  it('leaves the npm scripts running oxCrap on everything its configs name, with no paths', () => {
    const repositoryRoot = dirname(dirname(script));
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

  it('runs a changed browser test, motion test or story itself, in Chromium, with no oxCrap', () => {
    const cwd = repository();
    write(cwd, {
      'app/card/Card.browser.test.tsx': 'export {};\n',
      'app/card/Card.motion.browser.test.tsx': 'export {};\n',
      'src/list/List.stories.tsx': 'export {};\n',
      'vitest-fails': 'run --project',
    });

    const { context } = hook(cwd, { stop_hook_active: false });

    const files = 'app/card/Card.browser.test.tsx app/card/Card.motion.browser.test.tsx';
    expect(runs(cwd, 'vitest-runs')).toStrictEqual([
      `${BESIDE} ${files}`,
      `${STORIES} src/list/List.stories.tsx`,
    ]);
    expect(runs(cwd, 'oxcrap-runs')).toStrictEqual([]);
    expect(context).toBe(
      `The tests beside the changes fail. Run them again with \`npx vitest run --project unit --project "browser (chromium)" --project "motion (chromium)" --coverage.enabled=false --passWithNoTests ${files}\`:\nFAIL adds up\n\n` +
        `The stories beside the changes fail. Run them again with \`npx vitest ${STORIES} src/list/List.stories.tsx\`:\nFAIL adds up\n\n` +
        'The hook checked only what changed since the branch left main; the definition of done runs every check.\n' +
        'This is advice; the definition of done fails on each of these.',
    );
  });

  it('gives oxCrap’s findings on the changed files as advice, after the tests’ and before the entry imports check’s', () => {
    const cwd = repository();
    write(cwd, {
      'src/grade.ts': 'export const grade = 1;\n',
      'src/grade.test.ts': 'export {};\n',
      'src/.hidden/rate.ts': 'export {};\n',
      'oxcrap-fails': '',
      'entry-imports-fails': '',
    });

    const { context } = hook(cwd, { stop_hook_active: false });

    expect(runs(cwd, 'oxcrap-runs')).toStrictEqual([`${CRAP} src/grade.ts from unit`]);
    expect(context).toBe(
      "oxCrap reports on the changed files, with the coverage of only the tests the hook ran; `npm test && npm run oxcrap:app` scores them with every test's:\n" +
        'CRAP findings:\nsrc/grade.ts:1:8: grade: CRAP 56, complexity 7, coverage 0%.\n\n' +
        '`npm run check:entry-imports` fails:\napp/page.tsx imports zod statically\n\n' +
        'The hook checked only what changed since the branch left main; the definition of done runs every check.\n' +
        'This is advice; the definition of done fails on each of these.',
    );
  });

  it('runs no oxCrap when a browser test beside the change fails, and says why', () => {
    const cwd = repository();
    write(cwd, {
      'app/card/Card.browser.test.tsx': 'export {};\n',
      'app/card/Card.tsx': 'export {};\n',
      'vitest-fails': 'browser (chromium)',
    });

    const { context } = hook(cwd, { stop_hook_active: false });

    expect(runs(cwd, 'oxcrap-runs')).toStrictEqual([]);
    expect(context).toContain(
      "oxCrap didn't score app/card/Card.tsx, since a test run that fails writes no coverage report.",
    );
  });

  it('deletes its own temporary folders, coverage reports included, after oxCrap has read them', () => {
    const cwd = repository();
    const temporary = mkdtempSync(join(tmpdir(), 'splitsmart-stop-hook-test-tmp-'));
    onTestFinished(() => rmSync(temporary, { recursive: true }));
    write(cwd, { 'src/grade.ts': 'export const grade = 1;\n' });

    hook(cwd, { stop_hook_active: false, session_id: 'session-1' }, { TMPDIR: temporary });

    expect(runs(cwd, 'oxcrap-runs')).toStrictEqual([`${CRAP} src/grade.ts from unit`]);
    // Node keeps its compile cache there too.
    expect(readdirSync(temporary).filter((name) => name.startsWith('splitsmart-'))).toStrictEqual(
      [],
    );
    expect(readdirSync(join(cwd, '.git/claude-stop-hook'))).toStrictEqual(['session-1']);
  });

  it('prunes only records older than a week, and nothing else in their folder', () => {
    const cwd = repository();
    const records = join(cwd, '.git/claude-stop-hook');
    write(cwd, {
      '.git/claude-stop-hook/old-session': 'a'.repeat(40),
      '.git/claude-stop-hook/index.1': '',
      '.git/claude-stop-hook/run.1/unit/x': '',
    });
    // Last changed in 1970.
    for (const name of ['old-session', 'index.1', 'run.1']) utimesSync(join(records, name), 0, 0);

    hook(cwd, { hook_event_name: 'SessionStart', session_id: 'session-1' });

    expect(readdirSync(records).toSorted()).toStrictEqual(['index.1', 'run.1', 'session-1']);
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

  it('scores only the changed files a test it ran loads, and names the others', () => {
    const cwd = repository();
    // A hook no test beside it covers: the browser tests that do import it from elsewhere.
    write(cwd, {
      'app/room/usePeople.ts': 'export function usePeople() {}\n',
      'app/room/Room.browser.test.tsx': "import { usePeople } from './usePeople';\n",
      'src/grade.ts': 'export const grade = 1;\n',
    });
    commit(cwd, 'a room');
    hook(cwd, { hook_event_name: 'SessionStart', session_id: 'session-1' });
    write(cwd, {
      'app/room/usePeople.ts': 'export function usePeople() {}\n// probe\n',
      'src/grade.ts': 'export const grade = 2;\n',
      'vitest-loads': 'src/grade.ts\n',
      'oxcrap-fails': '',
    });

    const { context } = hook(cwd, { stop_hook_active: false, session_id: 'session-1' });

    expect(runs(cwd, 'oxcrap-runs')).toStrictEqual([`${CRAP} src/grade.ts from unit`]);
    expect(context).toBe(
      "oxCrap reports on the changed files, with the coverage of only the tests the hook ran; `npm test && npm run oxcrap:app` scores them with every test's:\n" +
        'CRAP findings:\nsrc/grade.ts:1:8: grade: CRAP 56, complexity 7, coverage 0%.\n\n' +
        'No test this stop ran loads app/room/usePeople.ts; `npm test && npm run oxcrap:app` scores it.\n\n' +
        SINCE_LAST_STOP,
    );

    // With no file loaded, oxCrap doesn't run at all.
    write(cwd, {
      'app/room/usePeople.ts': 'export function usePeople() {}\n// probe 2\n',
      'vitest-loads': '',
    });
    expect(hook(cwd, { stop_hook_active: false, session_id: 'session-1' }).context).toContain(
      'No test this stop ran loads app/room/usePeople.ts;',
    );
    expect(runs(cwd, 'oxcrap-runs')).toStrictEqual([]);
  });

  it('runs the tests, stories and helpers that import a changed test helper, in every project', () => {
    const cwd = repository();
    write(cwd, {
      'src/list/list.testing.ts': 'export const listed = 1;\n',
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
      `${BESIDE} app/room/Room.motion.browser.test.tsx`,
      `${STORIES} src/other/Other.stories.tsx`,
    ]);
  });

  it('runs the tooling tests a changed script affects or sits beside, not the app’s, with no entry imports check', () => {
    const cwd = repository();
    write(cwd, {
      'scripts/tool.real.test.ts': 'export {};\n',
      'scripts/tool.sh': 'true\n',
      'scripts/tooling.test.ts': 'export {};\n',
    });
    commit(cwd, 'a tool');
    hook(cwd, { hook_event_name: 'SessionStart', session_id: 'session-1' });
    write(cwd, { 'scripts/tool.sh': 'false\n', 'vitest-fails': '-c vitest.tooling' });

    const { context } = hook(cwd, { stop_hook_active: false, session_id: 'session-1' });

    const files = 'scripts/tool.real.test.ts scripts/tool.sh';
    expect(runs(cwd, 'npm-runs')).toStrictEqual(['lint']);
    expect(runs(cwd, 'vitest-runs')).toStrictEqual([
      `${TOOLING_UNIT} ${files}`,
      `${TOOLING_REAL} ${files}`,
    ]);
    expect(context).toBe(
      `The tooling unit tests the changes affect fail. Run them again with \`npx vitest ${TOOLING_UNIT_SHOWN} ${files}\`:\nFAIL adds up\n\n` +
        `The tooling real tests the changes affect fail. Run them again with \`npx vitest ${TOOLING_REAL} ${files}\`:\nFAIL adds up\n\n${SINCE_LAST_STOP}`,
    );
  });

  it('runs oxCrap with its own config on its own changed code, with the tooling unit tests’ coverage', () => {
    const cwd = repository();
    write(cwd, {
      'scripts/oxcrap/check.ts': 'export {};\n',
      'scripts/oxcrap/check.test.ts': 'export {};\n',
      'scripts/oxcrap/features/steps.ts': 'export {};\n',
      'scripts/tool.ts': 'export {};\n',
      'oxcrap-fails': '',
    });

    const { context } = hook(cwd, { stop_hook_active: false });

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
      "oxCrap didn't score scripts/oxcrap/check.ts, since a test run that fails writes no coverage report.",
    );
    expect(runs(cwd, 'oxcrap-runs')).toStrictEqual([]);
  });

  it('runs both sides’ tests when the app and tooling have changed', () => {
    const cwd = repository();
    write(cwd, {
      'src/grade.ts': 'export const grade = 1;\n',
      'scripts/tool.ts': 'export {};\n',
    });

    hook(cwd, { stop_hook_active: false });

    expect(runs(cwd, 'npm-runs')).toStrictEqual(['lint', 'check:entry-imports']);
    expect(runs(cwd, 'vitest-runs')).toStrictEqual([
      `${UNIT} src/grade.ts`,
      `${REAL} src/grade.ts`,
      `${TOOLING_UNIT} scripts/tool.ts`,
      `${TOOLING_REAL} scripts/tool.ts`,
    ]);
  });

  it('runs only the tests beside a changed file outside the source folders, such as package.json or a config', () => {
    const cwd = repository();
    write(cwd, {
      'package.json': JSON.stringify({ scripts, name: 'changed' }),
      'vitest.config.ts': 'export {};\n',
      'vitest.config.real.test.ts': 'export {};\n',
      'vitest.config.browser.test.ts': 'export {};\n',
      '.oxlintrc.json': '{}\n',
      'oxlintrc.real.test.ts': 'export {};\n',
      '.storybook/main.ts': 'export {};\n',
    });
    commit(cwd, 'configs');
    hook(cwd, { hook_event_name: 'SessionStart', session_id: 'session-1' });
    const stop = { stop_hook_active: false, session_id: 'session-1' };

    write(cwd, {
      'package.json': JSON.stringify({ scripts, name: 'changed again' }),
      '.storybook/main.ts': 'export const changed = 1;\n',
    });
    expect(hook(cwd, stop)).toMatchObject({ status: 0, stdout: '' });
    expect(runs(cwd, 'npm-runs')).toStrictEqual(['lint', 'check:entry-imports']);
    expect(runs(cwd, 'vitest-runs')).toStrictEqual([]);

    // Named to `vitest run`: given vitest.config.real.test.ts, `vitest related` runs every test.
    write(cwd, { 'vitest.config.ts': 'export const changed = 1;\n', '.oxlintrc.json': '{ }\n' });
    hook(cwd, stop);
    expect(runs(cwd, 'vitest-runs')).toStrictEqual([
      `${BESIDE} oxlintrc.real.test.ts vitest.config.browser.test.ts vitest.config.real.test.ts`,
      `${NAMED_TOOLING} oxlintrc.real.test.ts vitest.config.real.test.ts`,
    ]);
    expect(runs(cwd, 'oxcrap-runs')).toStrictEqual([]);
  });

  it('runs the entry imports check when the app has changed, even while the tests fail', () => {
    const cwd = repository();
    write(cwd, {
      'app/page.tsx': 'export default function Page() {}\n',
      'vitest-fails': '--project unit',
      'entry-imports-fails': '',
    });

    expect(hook(cwd, { stop_hook_active: false }).context).toContain(
      '`npm run check:entry-imports` fails:\napp/page.tsx imports zod statically',
    );
  });

  it.each(['instrumentation-client.ts', 'next.config.ts', 'tsconfig.json'])(
    'counts a change to %s as an app change, running the entry imports check',
    (file) => {
      const cwd = repository();
      write(cwd, { [file]: 'export {};\n', 'entry-imports-fails': '' });

      const { context } = hook(cwd, { stop_hook_active: false });

      expect(context).toContain('`npm run check:entry-imports` fails');
      expect(runs(cwd, 'vitest-runs')).toStrictEqual([]);
      expect(runs(cwd, 'oxcrap-runs')).toStrictEqual([]);
    },
  );

  it('puts lint failures first, then the tests’, then the entry imports check’s', () => {
    const cwd = repository();
    write(cwd, {
      'src/grade.ts': 'export const grade = 1;\n',
      'vitest-fails': '--project unit',
      'entry-imports-fails': '',
    });

    const { context } = hook(cwd, { stop_hook_active: false }, { LINT_FAILS: '1' });

    expect(context).toBe(
      '`npm run lint` fails. Fix it first:\nlint: 1 problem\n\n' +
        `The unit tests the changes affect fail. Run them again with \`npx vitest ${UNIT_SHOWN} src/grade.ts\`:\nFAIL adds up\n\n` +
        "oxCrap didn't score src/grade.ts, since a test run that fails writes no coverage report.\n\n" +
        '`npm run check:entry-imports` fails:\napp/page.tsx imports zod statically\n\n' +
        'The hook checked only what changed since the branch left main; the definition of done runs every check.\n' +
        'This is advice; the definition of done fails on each of these.',
    );
  });

  it('says nothing when a session starts outside a repository', () => {
    const cwd = mkdtempSync(join(tmpdir(), 'splitsmart-stop-hook-test-'));
    onTestFinished(() => rmSync(cwd, { recursive: true }));

    const start = hook(cwd, { hook_event_name: 'SessionStart', session_id: 'session-1' });

    expect(start).toMatchObject({ status: 0, stdout: '', stderr: '' });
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
});
