import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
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
// must not run.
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
// A fake of Vitest, as node_modules/.bin/vitest, where `npm exec` finds it. It adds its arguments
// to vitest-runs, and fails when they contain the text of a file named vitest-fails.
const fakeVitest = `#!/usr/bin/env node
const { appendFileSync, existsSync, readFileSync } = require('node:fs');
const run = process.argv.slice(2).join(' ');
appendFileSync('vitest-runs', run + '\\n');
if (existsSync('vitest-fails') && run.includes(readFileSync('vitest-fails', 'utf8'))) {
  console.log('FAIL adds up');
  process.exit(1);
}
`;
/** How the hook starts each Vitest run, before the files it names. */
const UNIT =
  'related --run --project unit --project real --coverage.enabled=false --passWithNoTests';
const NAMED =
  'run --project unit --project real --project browser (chromium) --project storybook --coverage.enabled=false --passWithNoTests';
const NAMED_TOOLING = 'run -c vitest.tooling-real.config.ts --passWithNoTests';
const TOOLING_UNIT =
  'related --run -c vitest.tooling.config.ts --coverage.enabled=false --passWithNoTests';
const TOOLING_REAL = 'related --run -c vitest.tooling-real.config.ts --passWithNoTests';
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
    '.gitignore': 'node_modules\nentry-imports-fails\nvitest-fails\nvitest-runs\nnpm-runs\n',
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
function runs(cwd: string, file: 'vitest-runs' | 'npm-runs') {
  const path = join(cwd, file);
  if (!existsSync(path)) return [];
  const lines = readFileSync(path, 'utf8').trimEnd().split('\n');
  rmSync(path);
  return lines;
}

describe('stop-hook', () => {
  it('gives Claude what fails as additional context, saying what it checked, and exits 0', () => {
    const cwd = repository();
    write(cwd, { 'src/grade.ts': 'export const grade = 1;\n', 'vitest-fails': '--project unit' });

    const result = hook(cwd, { stop_hook_active: false });

    expect(result.status).toBe(0);
    expect(result.output?.hookEventName).toBe('Stop');
    expect(result.context).toBe(
      `The unit tests the changes affect fail. Run them again with \`npx vitest ${UNIT} src/grade.ts\`:\nFAIL adds up\n\n` +
        'The hook checked only what changed since the branch left main; the definition of done runs every check.\n' +
        'This is advice; the definition of done fails on each of these.',
    );
  });

  it('runs lint, the unit tests a changed module affects, and the entry imports check, and never the full tests or oxCrap', () => {
    const cwd = repository();
    write(cwd, { 'src/grade.ts': 'export const grade = 1;\n' });

    expect(hook(cwd, { stop_hook_active: false })).toMatchObject({ status: 0, stdout: '' });
    expect(runs(cwd, 'npm-runs')).toStrictEqual(['lint', 'check:entry-imports']);
    expect(runs(cwd, 'vitest-runs')).toStrictEqual([`${UNIT} src/grade.ts`]);
  });

  it('checks only the files changed since the session’s last stop', () => {
    const cwd = repository();
    const stop = { stop_hook_active: false, session_id: 'session-1' };
    write(cwd, { 'src/grade.ts': 'export const grade = 1;\n' });
    hook(cwd, stop);
    expect(runs(cwd, 'vitest-runs')).toStrictEqual([`${UNIT} src/grade.ts`]);

    write(cwd, { 'src/rate.ts': 'export const rate = 1;\n', 'vitest-fails': 'src/rate.ts' });

    expect(hook(cwd, stop).context).toBe(
      `The unit tests the changes affect fail. Run them again with \`npx vitest ${UNIT} src/rate.ts\`:\nFAIL adds up\n\n${SINCE_LAST_STOP}`,
    );
    expect(runs(cwd, 'vitest-runs')).toStrictEqual([`${UNIT} src/rate.ts`]);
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
    expect(runs(cwd, 'vitest-runs')).toStrictEqual([`${UNIT} src/rate.ts`]);
  });

  it('keeps the record a session already has when it starts again, as on a resume', () => {
    const cwd = repository();
    const start = { hook_event_name: 'SessionStart', session_id: 'session-1' };
    hook(cwd, start);
    write(cwd, { 'src/grade.ts': 'export const grade = 1;\n' });

    hook(cwd, start);

    hook(cwd, { stop_hook_active: false, session_id: 'session-1' });
    expect(runs(cwd, 'vitest-runs')).toStrictEqual([`${UNIT} src/grade.ts`]);
  });

  it('checks everything changed since the merge base with main when the session has no record', () => {
    const cwd = repository();
    write(cwd, { 'src/grade.ts': 'export const grade = 1;\n' });
    commit(cwd, 'earlier work on the branch');
    write(cwd, { 'src/rate.ts': 'export const rate = 1;\n' });

    hook(cwd, { stop_hook_active: false, session_id: 'session-1' });

    expect(runs(cwd, 'vitest-runs')).toStrictEqual([`${UNIT} src/grade.ts src/rate.ts`]);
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
    expect(runs(cwd, 'vitest-runs')).toStrictEqual([`${UNIT} src/grade.ts`]);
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
    expect(runs(cwd, 'vitest-runs')).toStrictEqual([`${UNIT} src/rate.ts`]);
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
    expect(runs(cwd, 'vitest-runs')).toStrictEqual([`${UNIT} src/new.ts`]);

    // A commit of what the last stop saw changes no file.
    commit(cwd, 'add');
    hook(cwd, stop);
    expect(runs(cwd, 'vitest-runs')).toStrictEqual([]);

    git(cwd, 'rm', '--quiet', 'src/keep.ts');
    write(cwd, { 'src/rate.ts': 'export const rate = 1;\n' });
    commit(cwd, 'replace');
    hook(cwd, stop);
    // The deleted file counts as a change, and isn't named to Vitest, which has nothing to find.
    expect(runs(cwd, 'vitest-runs')).toStrictEqual([`${UNIT} src/rate.ts`]);

    rmSync(join(cwd, 'src/rate.ts'));
    hook(cwd, stop);
    expect(runs(cwd, 'npm-runs').slice(-2)).toStrictEqual(['lint', 'check:entry-imports']);
    expect(runs(cwd, 'vitest-runs')).toStrictEqual([]);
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
    expect(runs(cwd, 'vitest-runs')).toStrictEqual([`${UNIT} src/staged.ts src/unstaged.ts`]);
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
  });

  it('runs the tests and stories beside a changed module, naming each browser test and story to Vitest', () => {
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

    write(cwd, { 'app/card/Card.tsx': 'export const changed = 1;\n' });
    hook(cwd, stop);

    expect(runs(cwd, 'vitest-runs')).toStrictEqual([
      `${UNIT} app/card/Card.property.test.ts app/card/Card.test.ts app/card/Card.tsx`,
      `${NAMED} app/card/Card.browser.test.tsx app/card/Card.stories.tsx`,
    ]);

    // A module's test helper is beside the same tests, by its name up to the first dot.
    write(cwd, { 'app/card/Card.testing.ts': 'export const changed = 1;\n' });
    hook(cwd, stop);
    expect(runs(cwd, 'vitest-runs')).toStrictEqual([
      `${UNIT} app/card/Card.property.test.ts app/card/Card.test.ts app/card/Card.testing.ts`,
      `${NAMED} app/card/Card.browser.test.tsx app/card/Card.stories.tsx`,
    ]);
  });

  it('runs a changed browser test or story itself, in Chromium, and never a motion test', () => {
    const cwd = repository();
    write(cwd, {
      'app/card/Card.browser.test.tsx': 'export {};\n',
      'app/card/Card.motion.browser.test.tsx': 'export {};\n',
      'src/list/List.stories.tsx': 'export {};\n',
      'vitest-fails': 'run --project',
    });

    const { context } = hook(cwd, { stop_hook_active: false });

    const files = 'app/card/Card.browser.test.tsx src/list/List.stories.tsx';
    expect(runs(cwd, 'vitest-runs')).toStrictEqual([`${NAMED} ${files}`]);
    expect(context).toContain(
      `The tests and stories beside the changes fail. Run them again with \`npx vitest run --project unit --project real --project "browser (chromium)" --project storybook --coverage.enabled=false --passWithNoTests ${files}\`:\nFAIL adds up`,
    );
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
      `The tooling unit tests the changes affect fail. Run them again with \`npx vitest ${TOOLING_UNIT} ${files}\`:\nFAIL adds up\n\n` +
        `The tooling real tests the changes affect fail. Run them again with \`npx vitest ${TOOLING_REAL} ${files}\`:\nFAIL adds up\n\n${SINCE_LAST_STOP}`,
    );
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
      `${NAMED} oxlintrc.real.test.ts vitest.config.browser.test.ts vitest.config.real.test.ts`,
      `${NAMED_TOOLING} oxlintrc.real.test.ts vitest.config.real.test.ts`,
    ]);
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
        `The unit tests the changes affect fail. Run them again with \`npx vitest ${UNIT} src/grade.ts\`:\nFAIL adds up\n\n` +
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
