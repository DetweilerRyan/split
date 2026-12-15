import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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

// Fakes of the npm scripts the hook runs. `lint` fails when LINT_FAILS is set, `test` when a file
// named tests-fail exists, `test:tooling` when tooling-fails exists or SPLITSMART_QUICK_TESTS is 1, `check:entry-imports` when
// entry-imports-fails exists, and `oxcrap:app` and `oxcrap:tooling` print crap-output and exit with
// crap-status. `test` adds a line to test-runs saying whether it ran quick, without the motion
// tests and WebKit, or in full, and `oxcrap:app` prints crap-without-motion and exits 1 when the
// last run was quick. `test` also fails when motion-fails exists and it ran in full.
const scripts = {
  lint: 'node -e "if (process.env.LINT_FAILS) { console.log(\'lint: 1 problem\'); process.exit(1) }"',
  test: 'node fake-test.mjs',
  'test:tooling':
    "node -e \"const fs = require('fs'); if (fs.existsSync('tooling-fails') || process.env.SPLITSMART_QUICK_TESTS === '1') { console.log('FAIL the tool'); process.exit(1) }\"",
  'oxcrap:app': 'node fake-crap.mjs',
  'oxcrap:tooling': 'node fake-crap.mjs',
  'check:entry-imports':
    "node -e \"const fs = require('fs'); if (fs.existsSync('entry-imports-fails')) { console.log('app/page.tsx imports zod statically'); process.exit(1) }\"",
} as const;
const fakeTest = `import { appendFileSync, existsSync } from 'node:fs';
const motion = process.env.SPLITSMART_QUICK_TESTS === '1' ? 'quick' : 'full';
appendFileSync('test-runs', motion + '\\n');
if (existsSync('tests-fail')) {
  console.log('FAIL adds up');
  process.exit(1);
}
if (existsSync('motion-fails') && motion === 'full') {
  console.log('FAIL slides the rows below');
  process.exit(1);
}
`;
const fakeCrap = `import { existsSync, readFileSync } from 'node:fs';
const read = (file, otherwise) => (existsSync(file) ? readFileSync(file, 'utf8') : otherwise);
if (existsSync('crap-without-motion') && read('test-runs', '').endsWith('quick\\n')) {
  console.log(read('crap-without-motion', ''));
  process.exit(1);
}
console.log(read('crap-output', 'No CRAP findings.'));
process.exit(Number(read('crap-status', '0')));
`;

function write(cwd: string, files: Readonly<Record<string, string>>) {
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(cwd, path)), { recursive: true });
    writeFileSync(join(cwd, path), content);
  }
}

function git(cwd: string, ...args: readonly string[]) {
  const result = spawnSync('git', args, { cwd, encoding: 'utf8' });
  if (result.status !== 0) throw new Error(result.stderr);
}

/** A git repository on `main` with the fake npm scripts, checked out on a branch `work`. */
function repository() {
  const cwd = mkdtempSync(join(tmpdir(), 'splitsmart-stop-hook-test-'));
  onTestFinished(() => rmSync(cwd, { recursive: true }));
  write(cwd, {
    'package.json': JSON.stringify({ scripts }),
    'fake-crap.mjs': fakeCrap,
    'fake-test.mjs': fakeTest,
    '.gitignore':
      'tests-fail\ntooling-fails\nentry-imports-fails\ncrap-output\ncrap-status\ncrap-without-motion\ntest-runs\nmotion-fails\n',
    'src/keep.ts': 'export const keep = 1;\n',
  });
  git(cwd, 'init', '--quiet', '--initial-branch=main');
  git(cwd, 'add', '.');
  git(cwd, '-c', 'user.name=Test', '-c', 'user.email=test@example.com', 'commit', '-qm', 'base');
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
    output,
    context: output?.additionalContext,
  };
}

describe('stop-hook', () => {
  it('gives Claude the CRAP check’s findings as additional context, and exits 0', () => {
    const cwd = repository();
    write(cwd, {
      'src/grade.ts': 'export const grade = 1;\n',
      'crap-output': 'CRAP findings: grade is over the limits.',
      'crap-status': '1',
    });

    const result = hook(cwd, { stop_hook_active: false });

    expect(result.status).toBe(0);
    expect(result.output?.hookEventName).toBe('Stop');
    expect(result.context).toContain(
      '`npm run oxcrap:app` reports:\nCRAP findings: grade is over the limits.',
    );
    expect(result.context).toContain(
      'This is advice; the definition of done fails on each of these.',
    );
  });

  it('says nothing at a session’s next stop if src/ hasn’t changed since, and speaks again after an edit', () => {
    const cwd = repository();
    write(cwd, {
      'src/grade.ts': 'export const grade = 1;\n',
      'crap-output': 'CRAP findings: grade is over the limits.',
      'crap-status': '1',
    });
    const stop = { stop_hook_active: false, session_id: 'session-1' };

    expect(hook(cwd, stop).context).toContain('grade is over the limits.');
    expect(hook(cwd, stop)).toMatchObject({ status: 0, stdout: '' });

    write(cwd, { 'src/grade.ts': 'export const grade = 2;\n' });
    expect(hook(cwd, stop).context).toContain('grade is over the limits.');
  });

  it('notices a new file’s contents changing, and a commit, as well as edits git tracks', () => {
    const cwd = repository();
    write(cwd, {
      'src/new.ts': 'export const a = 1;\n',
      'crap-status': '1',
      'crap-output': 'Findings.',
    });
    const stop = { stop_hook_active: false, session_id: 'session-1' };
    expect(hook(cwd, stop).context).toContain('Findings.');

    write(cwd, { 'src/new.ts': 'export const a = 2;\n' });
    expect(hook(cwd, stop).context).toContain('Findings.');

    git(cwd, 'add', 'src/new.ts');
    git(cwd, '-c', 'user.name=Test', '-c', 'user.email=test@example.com', 'commit', '-qm', 'add');
    expect(hook(cwd, stop).context).toContain('Findings.');
    expect(hook(cwd, stop).stdout).toBe('');
  });

  it('keeps each session’s fingerprint apart, and checks every stop without a session id', () => {
    const cwd = repository();
    write(cwd, {
      'src/grade.ts': 'export const grade = 1;\n',
      'crap-status': '1',
      'crap-output': 'Findings.',
    });

    expect(hook(cwd, { stop_hook_active: false, session_id: 'one' }).context).toContain(
      'Findings.',
    );
    expect(hook(cwd, { stop_hook_active: false, session_id: 'two' }).context).toContain(
      'Findings.',
    );
    expect(hook(cwd, { stop_hook_active: false }).context).toContain('Findings.');
    expect(hook(cwd, { stop_hook_active: false }).context).toContain('Findings.');
  });

  it('says nothing when the checks pass', () => {
    const cwd = repository();
    write(cwd, { 'src/grade.ts': 'export const grade = 1;\n' });

    expect(hook(cwd, { stop_hook_active: false })).toMatchObject({ status: 0, stdout: '' });
  });

  it('says nothing when Claude is already continuing because of a stop hook', () => {
    const cwd = repository();
    write(cwd, { 'src/grade.ts': 'export const grade = 1;\n', 'crap-status': '1' });

    expect(hook(cwd, { stop_hook_active: true })).toMatchObject({ status: 0, stdout: '' });
  });

  it('says nothing, and runs nothing, when neither the app nor tooling has changed', () => {
    const cwd = repository();
    write(cwd, { 'README.md': 'Changed.\n', 'tests-fail': '', 'tooling-fails': '' });

    expect(hook(cwd, { stop_hook_active: false })).toMatchObject({ status: 0, stdout: '' });
  });

  it('runs the tooling tests, not the app’s, when only scripts/ has changed', () => {
    const cwd = repository();
    write(cwd, {
      'scripts/tool.ts': 'export {};\n',
      'tests-fail': '',
      'tooling-fails': '',
      'entry-imports-fails': '',
      'crap-output': 'CRAP findings: run is over the limits.',
      'crap-status': '1',
    });

    const { context } = hook(cwd, { stop_hook_active: false });

    expect(context).toContain(
      '`npm run test:tooling` fails, so no CRAP score was calculated for oxCrap. Fix the tests first:\nFAIL the tool',
    );
    expect(context).not.toContain('npm test');
    expect(context).not.toContain('npm run oxcrap:tooling');
    expect(context).not.toContain('check:entry-imports');
  });

  it('runs the tooling tests without an inherited SPLITSMART_QUICK_TESTS, which would break them', () => {
    const cwd = repository();
    write(cwd, { 'scripts/tool.ts': 'export {};\n' });

    expect(hook(cwd, { stop_hook_active: false }, { SPLITSMART_QUICK_TESTS: '1' })).toMatchObject({
      status: 0,
      stdout: '',
    });
  });

  it('counts a change to the CRAP config as an app change, running the app’s tests', () => {
    const cwd = repository();
    write(cwd, { '.oxcraprc.json': '{}\n', 'tests-fail': '', 'tooling-fails': '' });

    const { context } = hook(cwd, { stop_hook_active: false });

    expect(context).toContain('`npm test` fails');
    expect(context).not.toContain('npm run test:tooling');
  });

  it('runs both when the app and tooling have changed, and the fingerprint covers both', () => {
    const cwd = repository();
    write(cwd, {
      'src/grade.ts': 'export const grade = 1;\n',
      'scripts/tool.ts': 'export {};\n',
      'tests-fail': '',
      'tooling-fails': '',
    });
    const stop = { stop_hook_active: false, session_id: 'session-1' };

    const both = hook(cwd, stop).context;
    expect(both).toContain('`npm test` fails');
    expect(both).toContain('`npm run test:tooling` fails');
    expect(hook(cwd, stop).stdout).toBe('');

    write(cwd, { 'scripts/tool.ts': 'export const tool = 1;\n' });
    expect(hook(cwd, stop).context).toContain('`npm run test:tooling` fails');
  });

  it('scores oxCrap’s own code after the tooling tests pass, when only scripts/ has changed', () => {
    const cwd = repository();
    write(cwd, {
      'scripts/tool.ts': 'export {};\n',
      'crap-output': 'CRAP findings: run is over the limits.',
      'crap-status': '1',
    });

    const { context } = hook(cwd, { stop_hook_active: false });

    expect(context).toContain(
      '`npm run oxcrap:tooling` reports:\nCRAP findings: run is over the limits.',
    );
    expect(context).not.toContain('oxcrap:app');
  });

  it('runs the entry imports check when the app has changed, even while the tests fail', () => {
    const cwd = repository();
    write(cwd, {
      'app/page.tsx': 'export default function Page() {}\n',
      'tests-fail': '',
      'entry-imports-fails': '',
    });

    expect(hook(cwd, { stop_hook_active: false }).context).toContain(
      '`npm run check:entry-imports` fails:\napp/page.tsx imports zod statically',
    );
  });

  it.each(['instrumentation-client.ts', 'next.config.ts', 'tsconfig.json'])(
    'counts a change to %s, which the entry imports check reads, as an app change',
    (file) => {
      const cwd = repository();
      write(cwd, { [file]: 'export {};\n', 'entry-imports-fails': '', 'tooling-fails': '' });

      const { context } = hook(cwd, { stop_hook_active: false });

      expect(context).toContain('`npm run check:entry-imports` fails');
      expect(context).not.toContain('npm run test:tooling');
    },
  );

  it('puts lint failures first, and gives no CRAP score while the tests fail', () => {
    const cwd = repository();
    write(cwd, {
      'src/grade.ts': 'export const grade = 1;\n',
      'tests-fail': '',
      'crap-status': '1',
    });

    const { context } = hook(cwd, { stop_hook_active: false }, { LINT_FAILS: '1' });

    expect(context?.indexOf('`npm run lint` fails. Fix it first:\nlint: 1 problem')).toBe(0);
    expect(context).toContain(
      '`npm test` fails, so it wrote no coverage report and no CRAP score was calculated. Fix the tests first:\nFAIL adds up',
    );
    expect(context).not.toContain('npm run oxcrap:app');
  });

  it('runs the app’s tests without the motion tests or WebKit, and stops there when oxCrap finds nothing', () => {
    const cwd = repository();
    write(cwd, { 'src/grade.ts': 'export const grade = 1;\n' });

    expect(hook(cwd, { stop_hook_active: false })).toMatchObject({ status: 0, stdout: '' });
    expect(readFileSync(join(cwd, 'test-runs'), 'utf8')).toBe('quick\n');
  });

  it('runs the tests again in full before giving CRAP advice, and gives that run’s', () => {
    const cwd = repository();
    write(cwd, {
      'src/grade.ts': 'export const grade = 1;\n',
      'crap-without-motion': 'CRAP findings: slide is over the limits, with no motion coverage.',
    });

    expect(hook(cwd, { stop_hook_active: false })).toMatchObject({ status: 0, stdout: '' });
    expect(readFileSync(join(cwd, 'test-runs'), 'utf8')).toBe('quick\nfull\n');

    write(cwd, { 'crap-output': 'CRAP findings: grade is over the limits.', 'crap-status': '1' });
    const { context } = hook(cwd, { stop_hook_active: false });
    expect(context).toContain(
      '`npm run oxcrap:app` reports:\nCRAP findings: grade is over the limits.',
    );
    expect(context).not.toContain('no motion coverage');
  });

  it('says the tests fail when the partial run passes but a motion test fails in the full run, whatever it inherits', () => {
    const cwd = repository();
    write(cwd, {
      'src/grade.ts': 'export const grade = 1;\n',
      'crap-without-motion': 'CRAP findings: slide is over the limits, with no motion coverage.',
      'motion-fails': '',
    });

    // Even when the hook inherits the variable, its full run includes the motion tests and WebKit.
    const { context } = hook(cwd, { stop_hook_active: false }, { SPLITSMART_QUICK_TESTS: '1' });

    expect(readFileSync(join(cwd, 'test-runs'), 'utf8')).toBe('quick\nfull\n');
    expect(context).toContain(
      '`npm test` fails, so it wrote no coverage report and no CRAP score was calculated. Fix the tests first:\nFAIL slides the rows below',
    );
    expect(context).not.toContain('no motion coverage');
  });
});
