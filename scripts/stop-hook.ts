#!/usr/bin/env node
// The Claude Code Stop hook in .claude/settings.json, which also runs it when a session starts.
// When a session stops, it works out which files changed since the session's last stop, and runs
// only what they need: lint, the entry imports check, the tests they affect or sit beside, and
// oxCrap on the changed files it scores, with those tests' coverage. It gives Claude what fails as
// advice: `hookSpecificOutput.additionalContext`, which lets the session
// carry on and act on it. When a session starts, it only records the working copy to compare the
// first stop with. It never blocks, and always exits 0. The definition of done runs every check in
// full and fails on them. Its README is stop-hook.readme.md beside it.
//
// Usage: node scripts/stop-hook.ts, with the hook's JSON input on stdin.
// Node runs this as TypeScript by stripping the types, so use only syntax that erases: no enums,
// namespaces or parameter properties.

import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, posix, relative, resolve } from 'node:path';

import { requireStarted } from './spawned.ts';

// What counts as a change, and what each kind runs. A path in both runs both.
/**
 * The app's code, its test setup, and the files the entry imports check reads: lint, the app's
 * tests that the change affects or that sit beside it, oxCrap on the changed files it scores, and
 * `npm run check:entry-imports`.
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
  'package.json',
] as const;
/**
 * Tooling and its tests: lint, the tooling tests that the change affects or that sit beside it, and
 * oxCrap on its own changed files.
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
/**
 * The folders whose imports Vitest follows: `vitest related` is given a changed file only from
 * these. A changed file anywhere else, such as `package.json` or a Vitest config, runs only the
 * tests beside it, by name: naming one to `vitest related` would run every test there is.
 */
const APP_SOURCE = ['src', 'app'] as const;
const TOOLING_SOURCE = ['scripts', 'e2e'] as const;
const SOURCE = [...APP_SOURCE, ...TOOLING_SOURCE] as const;
const TEST = /\.test\.tsx?$/;
const BROWSER_TEST = /\.browser\.test\.tsx?$/;
/** Whether a file runs in a browser, named to Vitest: a browser test or a story. */
function inBrowser(file: string) {
  return BROWSER_TEST.test(file) || file.endsWith('.stories.tsx');
}
/** How long a session's record is kept after its last stop. */
const KEEP_MS = 7 * 24 * 60 * 60 * 1000;

/** `argument` as a shell takes it, and as the advice shows it: in double quotes unless it's plain. */
function quoted(argument: string) {
  return /^[\w./:=@-]+$/.test(argument) ? argument : `"${argument}"`;
}

function run(
  command: string,
  args: readonly string[],
  cwd: string,
  env: Readonly<Record<string, string>> = {},
) {
  // On Windows, npm is npm.cmd, which Node runs only through a shell.
  const shell = process.platform === 'win32' && command === 'npm';
  const result = spawnSync(
    shell ? [command, ...args].map(quoted).join(' ') : command,
    shell ? [] : args,
    {
      cwd,
      shell,
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      env: { ...process.env, FORCE_COLOR: '0', NO_COLOR: '1', ...env },
    },
  );
  requireStarted(command, result.error);
  return {
    status: result.status,
    stdout: result.stdout,
    output: `${result.stdout}${result.stderr}`.trim(),
  };
}

function tail(text: string, lines: number) {
  return text.split('\n').slice(-lines).join('\n');
}

/** Whether a file is one of `paths` or inside one. */
function within(paths: readonly string[]) {
  return (file: string) => paths.some((path) => file === path || file.startsWith(`${path}/`));
}

/**
 * The folder holding each session's record, inside the repository's git folder (a worktree's own),
 * so it's never committed and each worktree keeps its own. Old records are pruned.
 */
function recordsFolder(root: string) {
  const folder = resolve(
    root,
    run('git', ['rev-parse', '--git-path', 'claude-stop-hook'], root).output,
  );
  mkdirSync(folder, { recursive: true });
  // Only records, which `recordOf` names with no dot. Another hook running at once may delete one
  // between the listing and its `stat`, so a missing one is skipped.
  for (const name of readdirSync(folder).filter((entry) => /^[\w-]+$/.test(entry))) {
    const path = join(folder, name);
    // The time now, in milliseconds since 1970 as `mtimeMs` is. Not `Temporal.Now`: the hook runs
    // on whatever `node` the host has, which may be older than the Node 26 that has `Temporal`.
    const now = performance.timeOrigin + performance.now();
    const modified = statSync(path, { throwIfNoEntry: false })?.mtimeMs;
    if (modified !== undefined && now - modified > KEEP_MS) rmSync(path, { force: true });
  }
  return folder;
}

/**
 * The file in `folder` holding the tree of a session's working copy at its last stop, or at its
 * start. An empty session id names no session, so it keeps no record.
 */
function recordOf(folder: string, session: string | undefined) {
  if (session === undefined || session === '') return undefined;
  return join(folder, session.replace(/[^\w-]/g, '_'));
}

/**
 * A new, empty folder of the hook's own, in the system's temporary folder, so two hooks running at
 * once, even on two machines sharing the checkout, never share one.
 */
function ownFolder() {
  return mkdtempSync(join(tmpdir(), 'splitsmart-stop-hook-'));
}

/**
 * The id of a git tree of the working copy as it is now: every file git doesn't ignore, staged or
 * not, new files included. Two trees differ by exactly the files that changed between them, however
 * each was changed: an Edit, a Bash command, a commit or a checkout. It's built in an index of its
 * own, so the repository's index and stash are never touched.
 */
function workingTree(root: string) {
  const folder = ownFolder();
  const index = join(folder, 'index');
  const env = { GIT_INDEX_FILE: index };
  try {
    // Starts from the commit, so a tracked file that .gitignore names stays in the tree. In a
    // repository with no commit yet this fails, and the tree is then built from nothing.
    run('git', ['read-tree', 'HEAD'], root, env);
    const added = run('git', ['add', '--all'], root, env);
    if (added.status !== 0) throw new Error(`git add failed: ${added.output}`);
    const tree = run('git', ['write-tree'], root, env);
    if (tree.status !== 0) throw new Error(`git write-tree failed: ${tree.output}`);
    return tree.stdout.trim();
  } finally {
    rmSync(folder, { force: true, recursive: true });
  }
}

/** What a stop compares the working copy with, and how the advice names it. */
type Baseline = { readonly tree: string; readonly since: string };

/**
 * The session's recorded tree, or without one the merge base with `origin/main`, or `main`. A
 * record git no longer has, such as one an older hook wrote, counts as none.
 */
function baseline(root: string, record: string | undefined): Baseline | undefined {
  const recorded =
    record !== undefined && existsSync(record) ? readFileSync(record, 'utf8').trim() : '';
  if (
    /^[0-9a-f]+$/.test(recorded) &&
    run('git', ['cat-file', '-e', `${recorded}^{tree}`], root).status === 0
  ) {
    return { tree: recorded, since: "this session's last stop, or its start" };
  }
  const main = ['origin/main', 'main'].find(
    (ref) => run('git', ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`], root).status === 0,
  );
  if (main === undefined) return undefined;
  return {
    tree: run('git', ['merge-base', main, 'HEAD'], root).stdout.trim(),
    since: 'the branch left main',
  };
}

/**
 * The tests and stories beside `file`: those in its folder named for the same module, the name up
 * to its first dot. So `Card.tsx`, `Card.testing.ts` and `Card.stories.tsx` each give
 * `Card.browser.test.tsx`, and `.oxlintrc.json` gives `oxlintrc.real.test.ts`. A test that runs its
 * module as a program doesn't import it, so only its name ties the two.
 */
function beside(root: string, file: string): readonly string[] {
  const folder = posix.dirname(file);
  const named = `${posix.basename(file).replace(/^\./, '').replace(/\..*$/, '')}.`;
  if (!existsSync(join(root, folder))) return [];
  return readdirSync(join(root, folder))
    .filter((name) => name.startsWith(named) && (TEST.test(name) || inBrowser(name)))
    .map((name) => posix.join(folder, name));
}

/** Turns a Vitest run's coverage off. The advice shows it in every app run, so a run Claude starts again never replaces `coverage/`, the report `npm run oxcrap` reads. */
const OFF = '--coverage.enabled=false';

/**
 * A Vitest run: what the advice calls its tests, its arguments as the advice shows them, and the
 * files it's given. One given no files isn't run.
 */
type VitestRun = {
  readonly tests: string;
  readonly args: readonly string[];
  readonly files: readonly string[];
};

/**
 * Runs `test`, and says what fails of it, or nothing when it passes or has no files. Given a
 * `report` folder, it turns coverage on and writes the coverage report there, as `extra` arguments
 * the advice doesn't show.
 */
function vitest(
  root: string,
  test: VitestRun,
  report?: string,
  extra: readonly string[] = [],
): string | undefined {
  if (test.files.length === 0) return undefined;
  const shown = [...test.args, ...test.files];
  const args =
    report === undefined
      ? shown
      : [
          ...test.args.filter((arg) => arg !== OFF),
          `--coverage.reportsDirectory=${report}`,
          ...extra,
          ...test.files,
        ];
  // Through npm, as `npm test` runs it, so the tests find the programs in node_modules/.bin.
  const result = run('npm', ['exec', '--no', '--', 'vitest', ...args], root);
  if (result.status === 0) return undefined;
  const again = `npx vitest ${shown.map(quoted).join(' ')}`;
  const output = result.output.replace(/^JSON report written to .*$/m, '').trim();
  return `${test.tests} fail. Run them again with \`${again}\`:\n${tail(output, 60)}`;
}

/** The test files a Vitest JSON report says it ran, from `root`, or none without a report. */
function testsIn(root: string, path: string): readonly string[] {
  if (!existsSync(path)) return [];
  const report: unknown = JSON.parse(readFileSync(path, 'utf8'));
  if (typeof report !== 'object' || report === null || !('testResults' in report)) return [];
  const results: unknown = report.testResults;
  if (!Array.isArray(results)) return [];
  return results.flatMap((result: unknown) =>
    typeof result === 'object' &&
    result !== null &&
    'name' in result &&
    typeof result.name === 'string'
      ? [relative(root, result.name).replaceAll('\\', '/')]
      : [],
  );
}

/** Whether a file is in a folder whose name starts with a dot, which oxCrap never searches. */
function inDotFolder(file: string) {
  return file
    .split('/')
    .slice(0, -1)
    .some((folder) => folder.startsWith('.'));
}

/**
 * Whether oxCrap scores `file` in the app: .oxcraprc.json's `files` and `ignorePatterns` say the
 * same. oxCrap scores every file it's named, so the hook names only these.
 */
function scoredInApp(file: string) {
  return (
    within(APP_SOURCE)(file) &&
    /\.tsx?$/.test(file) &&
    !/\.(test|spec|stories|testing)\./.test(posix.basename(file)) &&
    !inDotFolder(file)
  );
}

/** Whether oxCrap scores `file` in itself: scripts/oxcrap/.oxcraprc.json's `files` and `ignorePatterns` say the same. */
function scoredInOxCrap(file: string) {
  return (
    within(['scripts/oxcrap'])(file) &&
    !within(['scripts/oxcrap/features'])(file) &&
    file.endsWith('.ts') &&
    !/\.(test|spec)\./.test(posix.basename(file)) &&
    !inDotFolder(file)
  );
}

/**
 * What oxCrap says of `files`, the changed files it scores, with the coverage report in `report`
 * and the config `config` names, or nothing when it finds nothing. `full` is the command that
 * scores them with every test's coverage.
 */
function crap(
  root: string,
  config: readonly string[],
  report: string,
  files: readonly string[],
  full: string,
): readonly string[] {
  const path = join(report, 'coverage-final.json');
  // A file no test of this stop ran shows 0% coverage, which says nothing of the tests that do
  // run it, such as a browser test elsewhere that renders it: oxCrap doesn't score it.
  const ran = loadedIn(root, path);
  const loaded = files.filter(ran);
  const notLoaded = files.filter((file) => !ran(file));
  const sections =
    notLoaded.length > 0
      ? [
          `No test this stop ran loads ${notLoaded.map(quoted).join(', ')}; \`${full}\` scores ${notLoaded.length > 1 ? 'them' : 'it'}.`,
        ]
      : [];
  if (loaded.length === 0) return sections;
  const args = ['scripts/oxcrap/oxcrap.ts', ...config, '--coverage', path];
  const result = run(process.execPath, [...args, ...loaded], root);
  if (result.status === 0) return sections;
  return [
    `oxCrap reports on the changed files, with the coverage of only the tests the hook ran; \`${full}\` scores them with every test's:\n${tail(result.output, 80)}`,
    ...sections,
  ];
}

/** A path as a coverage report keys it, the same however the path was written. */
function reportKey(path: string) {
  const key = path.replaceAll('\\', '/');
  return process.platform === 'win32' ? key.toLowerCase() : key;
}

/**
 * Whether a test of the run that wrote the coverage report at `path` ran any line of a file, from
 * `root`. Without a report, none did.
 */
function loadedIn(root: string, path: string): (file: string) => boolean {
  const report: unknown = existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : {};
  const ran = new Set<string>();
  if (typeof report === 'object' && report !== null) {
    const entries: readonly (readonly [string, unknown])[] = Object.entries(report);
    for (const [key, entry] of entries) {
      const counts: unknown =
        typeof entry === 'object' && entry !== null && 's' in entry ? entry.s : undefined;
      if (
        typeof counts === 'object' &&
        counts !== null &&
        Object.values(counts).some((count) => typeof count === 'number' && count > 0)
      ) {
        ran.add(reportKey(key));
      }
    }
  }
  return (file) => ran.has(reportKey(realpathSync(join(root, file))));
}

/** Why oxCrap didn't score the changed files in `files`, or nothing when it did or had none. */
function unscored(files: readonly string[], passed: boolean): readonly string[] {
  if (files.length === 0 || passed) return [];
  return [
    `oxCrap didn't score ${files.map(quoted).join(', ')}, since a test run that fails writes no coverage report.`,
  ];
}

/** Whether a file is a test helper, `<module>.testing.ts(x)`, in the app. */
function isHelper(file: string) {
  return within(APP_SOURCE)(file) && /\.testing\.tsx?$/.test(file);
}

/** A module's path without its extension, as an import names it. */
function moduleOf(path: string) {
  return path.replace(/\.[cm]?[jt]sx?$/, '');
}

/** The module `specifier` names, imported from `importer`, from the root, or nothing for a package. */
function moduleImported(importer: string, specifier: string) {
  if (specifier.startsWith('@/')) return moduleOf(posix.join('src', specifier.slice(2)));
  if (specifier.startsWith('.')) return moduleOf(posix.join(posix.dirname(importer), specifier));
  return undefined;
}

/** What each import, export-from and dynamic import in a file names. */
const IMPORTS = /\b(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g;

/**
 * The app's tests, stories and test helpers that import one of `helpers`, and those that import
 * such a helper in turn, leaving out those in `found`. `vitest related` follows imports only in the
 * Node projects, so without this a helper's browser and motion tests wouldn't run. Only tests,
 * stories and helpers may import a helper, as dependency-direction.md's lint makes sure.
 */
function importersOf(
  root: string,
  helpers: readonly string[],
  found: ReadonlySet<string>,
): readonly string[] {
  if (helpers.length === 0) return [];
  const modules = new Set(helpers.map(moduleOf));
  const names = [...new Set(helpers.map((helper) => posix.basename(moduleOf(helper))))];
  const searched = run(
    'git',
    [
      'grep',
      '--untracked',
      '-l',
      '-z',
      '-F',
      ...names.flatMap((name) => ['-e', name]),
      '--',
      ...APP_SOURCE,
    ],
    root,
  );
  const importers = searched.stdout
    .split('\0')
    .filter((file) => file !== '' && !found.has(file))
    .filter((file) => TEST.test(file) || file.endsWith('.stories.tsx') || isHelper(file))
    .filter((file) =>
      [...readFileSync(join(root, file), 'utf8').matchAll(IMPORTS)].some((match) => {
        const imported = match[1] === undefined ? undefined : moduleImported(file, match[1]);
        return imported !== undefined && modules.has(imported);
      }),
    );
  const all = new Set([...found, ...importers]);
  return [...importers, ...importersOf(root, importers.filter(isHelper), all)];
}

/**
 * What fails of the tests the changed files in `watched` need, each failing run as a section, then
 * what oxCrap says of the changed files it scores, with the coverage of those tests. Coverage
 * reports go in `work`.
 */
function testsAndCrap(root: string, watched: readonly string[], work: string): readonly string[] {
  const existing = watched.filter((file) => existsSync(join(root, file)));
  // The files to check: each changed file that still exists, the tests and stories beside every
  // changed one, motion tests included, as the owner decided on #464, and those that import a
  // changed test helper.
  const files = [
    ...new Set([
      ...existing,
      ...watched.flatMap((file) => beside(root, file)),
      ...importersOf(root, existing.filter(isHelper), new Set()),
    ]),
  ].toSorted();
  // Run by name: `vitest related` doesn't narrow a browser project, so a browser test or a story
  // is named to `vitest run`. So is a test outside the source folders, since `vitest related` runs
  // every test when given a file named like a Vitest config, as vitest.config.real.test.ts is.
  const named = files.filter(
    (file) => inBrowser(file) || (TEST.test(file) && !within(SOURCE)(file)),
  );
  // The rest of the source folders' files go to `vitest related`, which runs each test named, and
  // each test that imports a module named.
  const followed = files.filter((file) => within(SOURCE)(file) && !inBrowser(file));
  const appFollowed = followed.filter(within(APP_SOURCE));
  const toolingFollowed = followed.filter(within(TOOLING_SOURCE));
  // vitest.config.ts leaves scripts/ out, so nothing there runs in its projects.
  const appNamed = named.filter((file) => !within(TOOLING_SOURCE)(file));
  const stories = appNamed.filter((file) => file.endsWith('.stories.tsx'));
  const besideApp = appNamed.filter((file) => !file.endsWith('.stories.tsx'));
  const appScored = existing.filter(scoredInApp);
  const toolingScored = existing.filter(scoredInOxCrap);
  const quiet = '--passWithNoTests';
  const sections: string[] = [];
  /** Runs `test`, keeping what fails of it, and says whether it passed. */
  function passes(test: VitestRun, report?: string, extra: readonly string[] = []) {
    const failed = vitest(root, test, report, extra);
    if (failed !== undefined) sections.push(failed);
    return failed === undefined;
  }

  // The app. Coverage comes from the unit, browser and motion projects in Chromium, as `npm test`
  // writes it, never from `real` tests or stories.
  const unitReport = join(work, 'unit');
  const unitList = join(work, 'unit.json');
  const unitPassed = passes(
    {
      tests: 'The unit tests the changes affect',
      args: ['related', '--run', '--project', 'unit', OFF, quiet],
      files: appFollowed,
    },
    unitReport,
    ['--reporter=default', '--reporter=json', `--outputFile.json=${unitList}`],
  );
  passes({
    tests: 'The real tests the changes affect',
    args: ['related', '--run', '--project', 'real', OFF, quiet],
    files: appFollowed,
  });
  // One report holds the unit tests' coverage and the browser tests', so when both ran, this run
  // runs the unit tests again: two reports don't merge into what one run writes.
  const again = unitPassed && appScored.length > 0 && besideApp.length > 0;
  const browserReport = join(work, 'browser');
  const browserPassed = passes(
    {
      tests: 'The tests beside the changes',
      args: [
        'run',
        '--project',
        'unit',
        '--project',
        'browser (chromium)',
        '--project',
        'motion (chromium)',
        OFF,
        quiet,
      ],
      files: besideApp.length > 0 ? [...besideApp, ...(again ? testsIn(root, unitList) : [])] : [],
    },
    browserReport,
  );
  passes({
    tests: 'The stories beside the changes',
    args: ['run', '--project', 'storybook', OFF, quiet],
    files: stories,
  });

  // Tooling. oxCrap's own coverage comes from the tooling unit tests only.
  const toolingReport = join(work, 'tooling');
  const toolingPassed = passes(
    {
      tests: 'The tooling unit tests the changes affect',
      args: ['related', '--run', '-c', 'vitest.tooling.config.ts', OFF, quiet],
      files: toolingFollowed,
    },
    toolingReport,
  );
  passes({
    tests: 'The tooling real tests the changes affect',
    args: ['related', '--run', '-c', 'vitest.tooling-real.config.ts', quiet],
    files: toolingFollowed,
  });
  passes({
    tests: 'The tooling real tests beside the changes',
    args: ['run', '-c', 'vitest.tooling-real.config.ts', quiet],
    files: named.filter((file) => !within(SOURCE)(file) && !inBrowser(file)),
  });

  const appPassed = unitPassed && browserPassed;
  sections.push(...unscored(appScored, appPassed), ...unscored(toolingScored, toolingPassed));
  if (appPassed && appScored.length > 0) {
    const report = besideApp.length > 0 ? browserReport : unitReport;
    sections.push(...crap(root, [], report, appScored, 'npm test && npm run oxcrap:app'));
  }
  if (toolingPassed && toolingScored.length > 0) {
    const config = ['-c', 'scripts/oxcrap/.oxcraprc.json'];
    sections.push(
      ...crap(
        root,
        config,
        toolingReport,
        toolingScored,
        'npm run test:tooling && npm run oxcrap:tooling',
      ),
    );
  }
  return sections;
}

/** The fields of the hook's JSON input that the hook reads. */
type HookInput = {
  readonly event: 'SessionStart' | 'Stop';
  readonly cwd?: string;
  readonly stop_hook_active?: boolean;
  readonly session_id?: string;
};

/**
 * The hook's JSON input, keeping each field the hook reads only when it has the type it should.
 * Any event but SessionStart is a stop, as input written by hand with no event is.
 */
function parseInput(json: unknown): HookInput {
  if (typeof json !== 'object' || json === null) return { event: 'Stop' };
  const event = 'hook_event_name' in json ? json.hook_event_name : undefined;
  const cwd = 'cwd' in json ? json.cwd : undefined;
  const active = 'stop_hook_active' in json ? json.stop_hook_active : undefined;
  const session = 'session_id' in json ? json.session_id : undefined;
  return {
    event: event === 'SessionStart' ? 'SessionStart' : 'Stop',
    ...(typeof cwd === 'string' ? { cwd } : {}),
    ...(typeof active === 'boolean' ? { stop_hook_active: active } : {}),
    ...(typeof session === 'string' ? { session_id: session } : {}),
  };
}

/** The repository `input` is in, or nothing outside one. */
function repositoryOf(input: HookInput) {
  const top = run('git', ['rev-parse', '--show-toplevel'], input.cwd ?? process.cwd());
  return top.status === 0 ? top.output : undefined;
}

/**
 * Records the working copy as a session starts, for its first stop to compare with. Claude Code
 * also starts a session on a resume, a compaction and a `/clear`, so a session that has a record
 * keeps it: what it changed before then is still to check.
 */
function recordStart(input: HookInput) {
  const root = repositoryOf(input);
  if (root === undefined) return;
  const folder = recordsFolder(root);
  const record = recordOf(folder, input.session_id);
  if (record !== undefined && !existsSync(record)) writeFileSync(record, workingTree(root));
}

/** The advice for Claude, or nothing when there's nothing to say. */
function advice(input: HookInput) {
  // Advise once: when Claude is already continuing because of a stop hook, let it stop.
  if (input.stop_hook_active === true) return undefined;
  const root = repositoryOf(input);
  if (root === undefined) return undefined;
  const folder = recordsFolder(root);
  const record = recordOf(folder, input.session_id);
  const before = baseline(root, record);
  const tree = workingTree(root);
  // Recorded before the checks run, so whatever they report is reported once, not on every stop
  // after. Written at every stop, so a session still stopping keeps its record.
  if (record !== undefined) writeFileSync(record, tree);
  if (before === undefined) {
    return `The Stop hook couldn't find origin/main or main to compare with.`;
  }
  const diff = run('git', ['diff', '--name-only', '--no-renames', '-z', before.tree, tree], root);
  if (diff.status !== 0) throw new Error(`git diff failed: ${diff.output}`);
  const watched = diff.stdout.split('\0').filter(within([...APP, ...TOOLING]));
  if (watched.length === 0) return undefined;

  const sections: string[] = [];
  const lint = run('npm', ['run', 'lint', '--silent'], root);
  if (lint.status !== 0)
    sections.push(`\`npm run lint\` fails. Fix it first:\n${tail(lint.output, 40)}`);
  // The coverage reports of this stop's tests, deleted once oxCrap has read them.
  const work = ownFolder();
  try {
    sections.push(...testsAndCrap(root, watched, work));
  } finally {
    rmSync(work, { force: true, recursive: true });
  }
  if (watched.some(within(APP))) {
    const entryImports = run('npm', ['run', 'check:entry-imports', '--silent'], root);
    if (entryImports.status !== 0) {
      sections.push(`\`npm run check:entry-imports\` fails:\n${tail(entryImports.output, 40)}`);
    }
  }
  if (sections.length === 0) return undefined;
  return `${sections.join('\n\n')}\n\nThe hook checked only what changed since ${before.since}; the definition of done runs every check.\nThis is advice; the definition of done fails on each of these.`;
}

/** Why the hook couldn't run, from what it threw. */
function failure(error: unknown) {
  return `The Stop hook couldn't run: ${error instanceof Error ? error.message : String(error)}`;
}

/** What to tell Claude for the hook's input on stdin: the advice, why the hook couldn't run, or nothing. */
function adviceForStdin(): string | undefined {
  let json: unknown;
  try {
    const stdin = readFileSync(0, 'utf8').trim();
    json = stdin !== '' ? JSON.parse(stdin) : {};
  } catch (error) {
    // Not to Claude: input the hook can't read may be a SessionStart's, whose output would go into
    // the session's context as it starts.
    console.error(failure(error));
    return undefined;
  }
  try {
    const input = parseInput(json);
    if (input.event === 'Stop') return advice(input);
    try {
      recordStart(input);
    } catch (error) {
      // Not to Claude: a starting session has done nothing yet to advise on, and its first stop
      // falls back to the merge base.
      console.error(failure(error));
    }
    return undefined;
  } catch (error) {
    return failure(error);
  }
}

const message = adviceForStdin();
if (message !== undefined) {
  console.log(
    JSON.stringify({ hookSpecificOutput: { hookEventName: 'Stop', additionalContext: message } }),
  );
}
