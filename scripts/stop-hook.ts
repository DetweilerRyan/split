#!/usr/bin/env node
// The Claude Code Stop hook in .claude/settings.json. When a session stops with changes in the app
// (APP below), it runs lint, the tests (which write the coverage report), the CRAP check and the
// entry imports check; with changes in tooling (TOOLING below), lint, the tooling tests and
// oxCrap's own CRAP check. It gives Claude what fails as advice:
// `hookSpecificOutput.additionalContext`, which lets the session carry on and act on it. It never
// blocks, and always exits 0. CI runs the same checks and fails on them. Its README is
// stop-hook.readme.md beside it.
//
// Usage: node scripts/stop-hook.ts, with the hook's JSON input on stdin.
// Node runs this as TypeScript by stripping the types, so use only syntax that erases: no enums,
// namespaces or parameter properties.

import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';

import { requireStarted } from './spawned.ts';

// What counts as a change, and what each kind runs. A path in both runs both.
/**
 * The app's code, its test setup, and the files the entry imports check reads: lint, `npm test`,
 * `npm run oxcrap:app` and `npm run check:entry-imports`.
 */
const APP = [
  'src',
  'app',
  'instrumentation-client.ts',
  'next.config.ts',
  'tsconfig.json',
  'vitest.config.ts',
  'vitest.config.browser.test.ts',
  '.storybook',
  '.oxcraprc.json',
  'package.json',
] as const;
/**
 * Tooling and its tests: lint, `npm run test:tooling` and `npm run oxcrap:tooling`, which scores
 * oxCrap's own code.
 */
const TOOLING = [
  'scripts',
  'vitest.tooling.config.ts',
  'vitest.tooling-real.config.ts',
  '.oxlintrc.json',
  '.rev-dep.config.jsonc',
  'rev-dep.config.real.test.ts',
  'vitest.config.real.test.ts',
  'stryker.config.json',
  'package.json',
  'e2e/thisMachine.ts',
  'e2e/thisMachine.test.ts',
] as const;
const WATCHED = [...new Set([...APP, ...TOOLING])];
/** How long a session's fingerprint is kept after its last stop. */
const KEEP_MS = 7 * 24 * 60 * 60 * 1000;

function run(
  command: string,
  args: readonly string[],
  cwd: string,
  env: Readonly<Record<string, string>> = {},
) {
  // On Windows, npm is npm.cmd, which Node runs only through a shell.
  const shell = process.platform === 'win32' && command === 'npm';
  const result = spawnSync(shell ? `${command} ${args.join(' ')}` : command, shell ? [] : args, {
    cwd,
    shell,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    env: { ...process.env, FORCE_COLOR: '0', NO_COLOR: '1', ...env },
  });
  requireStarted(command, result.error);
  return { status: result.status, output: `${result.stdout}${result.stderr}`.trim() };
}

function tail(text: string, lines: number) {
  return text.split('\n').slice(-lines).join('\n');
}

/**
 * A hash of the work in WATCHED: the commit, every change git sees there since it, and the
 * contents of new files. It changes with any edit, however it was made: an Edit, a Bash command
 * or a commit.
 */
function fingerprint(root: string) {
  const hash = createHash('sha256');
  hash.update(run('git', ['rev-parse', 'HEAD'], root).output);
  hash.update(
    run('git', ['diff', 'HEAD', '--no-ext-diff', '--binary', '--', ...WATCHED], root).output,
  );
  const untracked = run(
    'git',
    ['ls-files', '--others', '--exclude-standard', '-z', '--', ...WATCHED],
    root,
  );
  for (const file of untracked.output.split('\0').filter(Boolean).sort()) {
    hash.update(`\0${file}\0`).update(readFileSync(join(root, file)));
  }
  return hash.digest('hex');
}

/**
 * The file holding a session's fingerprint from its last stop, inside the repository's git folder
 * (a worktree's own), so it's never committed and each worktree keeps its own. Old ones are pruned.
 */
function stateFile(root: string, session: string) {
  const folder = resolve(
    root,
    run('git', ['rev-parse', '--git-path', 'claude-stop-hook'], root).output,
  );
  mkdirSync(folder, { recursive: true });
  for (const name of readdirSync(folder)) {
    const path = join(folder, name);
    // The time now, in milliseconds since 1970 as `mtimeMs` is. Not `Temporal.Now`: the hook runs
    // on whatever `node` the host has, which may be older than the Node 26 that has `Temporal`.
    const now = performance.timeOrigin + performance.now();
    if (now - statSync(path).mtimeMs > KEEP_MS) rmSync(path, { force: true });
  }
  return join(folder, session.replace(/[^\w-]/g, '_'));
}

/**
 * What the app's tests and CRAP check say, or nothing when both pass. It runs `npm test` without
 * the motion tests and WebKit first, as the owner asked on #409, which vitest.config.ts leaves out
 * when SPLITSMART_QUICK_TESTS is 1. The motion tests' coverage is then missing, so a score can only
 * come out higher; WebKit's runs write none. So when oxCrap reports anything, it runs `npm test`
 * again in full, and reports what oxCrap says of that run instead: no CRAP advice rests on the
 * partial report.
 */
function appCrap(root: string): string | undefined {
  // The second run sets the variable empty, so one the hook inherited can't shorten it too.
  for (const skip of ['1', '']) {
    const tests = run('npm', ['test', '--silent'], root, { SPLITSMART_QUICK_TESTS: skip });
    if (tests.status !== 0) {
      return `\`npm test\` fails, so it wrote no coverage report and no CRAP score was calculated. Fix the tests first:\n${tail(tests.output, 60)}`;
    }
    const crap = run('npm', ['run', 'oxcrap:app', '--silent'], root);
    if (crap.status === 0) return undefined;
    if (skip === '') return `\`npm run oxcrap:app\` reports:\n${tail(crap.output, 80)}`;
  }
  return undefined;
}

/** The fields of the hook's JSON input that `advice` reads. */
type HookInput = {
  readonly cwd?: string;
  readonly stop_hook_active?: boolean;
  readonly session_id?: string;
};

/** The hook's JSON input, keeping each field `advice` reads only when it has the type it should. */
function parseInput(json: unknown): HookInput {
  if (typeof json !== 'object' || json === null) return {};
  const cwd = 'cwd' in json ? json.cwd : undefined;
  const active = 'stop_hook_active' in json ? json.stop_hook_active : undefined;
  const session = 'session_id' in json ? json.session_id : undefined;
  return {
    ...(typeof cwd === 'string' ? { cwd } : {}),
    ...(typeof active === 'boolean' ? { stop_hook_active: active } : {}),
    ...(typeof session === 'string' ? { session_id: session } : {}),
  };
}

/** The advice for Claude, or nothing when there's nothing to say. */
function advice(input: HookInput) {
  // Advise once: when Claude is already continuing because of a stop hook, let it stop.
  if (input.stop_hook_active === true) return undefined;
  const top = run('git', ['rev-parse', '--show-toplevel'], input.cwd ?? process.cwd());
  if (top.status !== 0) return undefined;
  const root = top.output;
  const base = ['origin/main', 'main'].find(
    (ref) => run('git', ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`], root).status === 0,
  );
  if (base === undefined) return `The Stop hook couldn't find origin/main or main to compare with.`;
  const mergeBase = run('git', ['merge-base', base, 'HEAD'], root).output;
  function changedIn(paths: readonly string[]) {
    return (
      run('git', ['diff', '--quiet', mergeBase, '--', ...paths], root).status !== 0 ||
      run('git', ['ls-files', '--others', '--exclude-standard', '--', ...paths], root).output !== ''
    );
  }
  const app = changedIn(APP);
  const tooling = changedIn(TOOLING);
  if (!app && !tooling) return undefined;

  // Stay quiet when nothing in WATCHED changed since this session's last stop. It's saved before
  // the checks run, so whatever they report is reported once, not on every stop after.
  // An empty session id names no session, so it keeps no state.
  if (input.session_id !== undefined && input.session_id !== '') {
    const state = stateFile(root, input.session_id);
    const now = fingerprint(root);
    if (existsSync(state) && readFileSync(state, 'utf8') === now) return undefined;
    mkdirSync(dirname(state), { recursive: true });
    writeFileSync(state, now);
  }

  const sections: string[] = [];
  const lint = run('npm', ['run', 'lint', '--silent'], root);
  if (lint.status !== 0)
    sections.push(`\`npm run lint\` fails. Fix it first:\n${tail(lint.output, 40)}`);
  if (app) {
    const crap = appCrap(root);
    if (crap !== undefined) sections.push(crap);
    const entryImports = run('npm', ['run', 'check:entry-imports', '--silent'], root);
    if (entryImports.status !== 0) {
      sections.push(`\`npm run check:entry-imports\` fails:\n${tail(entryImports.output, 40)}`);
    }
  }
  if (tooling) {
    // Empty, so one the hook inherited can't shorten vitest.config.ts's projects, which the
    // tooling's tests load.
    const tools = run('npm', ['run', 'test:tooling', '--silent'], root, {
      SPLITSMART_QUICK_TESTS: '',
    });
    if (tools.status !== 0) {
      sections.push(
        `\`npm run test:tooling\` fails, so no CRAP score was calculated for oxCrap. Fix the tests first:\n${tail(tools.output, 60)}`,
      );
    } else {
      const crap = run('npm', ['run', 'oxcrap:tooling', '--silent'], root);
      if (crap.status !== 0) {
        sections.push(`\`npm run oxcrap:tooling\` reports:\n${tail(crap.output, 80)}`);
      }
    }
  }
  if (sections.length === 0) return undefined;
  // oxCrap already says where to get help, so this only says what kind of message it is.
  return `${sections.join('\n\n')}\n\nThis is advice; the definition of done fails on each of these.`;
}

/** The advice for the hook's input on stdin, or why the hook couldn't run. */
function adviceForStdin(): string | undefined {
  try {
    const stdin = readFileSync(0, 'utf8').trim();
    return advice(stdin !== '' ? parseInput(JSON.parse(stdin)) : {});
  } catch (error) {
    return `The Stop hook couldn't run: ${error instanceof Error ? error.message : String(error)}`;
  }
}

const message = adviceForStdin();
if (message !== undefined) {
  console.log(
    JSON.stringify({ hookSpecificOutput: { hookEventName: 'Stop', additionalContext: message } }),
  );
}
