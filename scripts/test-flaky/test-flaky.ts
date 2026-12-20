#!/usr/bin/env node
// Measures how often a test file fails, on a quiet machine and beside stress-ng's load, and prints
// the counts by test and project. docs/engineering/testing/motion-testing.md says when to use it.
//
// Usage: npm run test:flaky -- <test file> [--quiet N] [--loaded N] [--project <name>]... [--compare-main]
//   --quiet N       Runs with no load. 5 unless given.
//   --loaded N      Runs beside the load, which need stress-ng, so the sandbox. 10 unless given. 0 runs
//                   anywhere.
//   --project       A Vitest project to run the file in. Every project that takes the file unless
//                   given, so both browsers for a browser or motion test.
//   --compare-main  Also runs the file as origin/main was last fetched, in turn with this checkout's,
//                   from a temporary worktree that uses this checkout's node_modules.
//
// It can't measure a test under scripts/, which the root vitest.config.ts leaves out, or a file whose
// path another test file's holds, such as X.test.ts beside X.test.tsx. It stops when its first run
// runs no test, whether no project takes the file or the browser crashed.
//
// It exits 0 when no run failed, 1 when one did, 2 when it couldn't measure or clean up, and 128 plus
// the signal's number when interrupted. It ends only the processes it started, by PID.
//
// SIGKILL, which it can't handle, ends stress-ng too, but leaves:
// - the run it was making, for a few seconds after any lock it ran under is free;
// - /tmp/test-flaky-*, and --compare-main's worktree under .claude/worktrees/.
// SIGKILL to npm doesn't reach it at all, so it goes on measuring: send signals it can handle. The npm
// script starts it with `exec`, since npm passes a signal only to the shell it starts.
// Node runs this as TypeScript by stripping the types, so use only syntax that erases.

import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { constants, loadavg, tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import { withoutRepository } from '../repository-variables.ts';
import { requireStarted } from '../spawned.ts';
import { type MadeRun, measure, plan } from './measure.ts';
import { type Running, start, startLoad, whyNoLoad } from './processes.ts';
import { REPORT_VARIABLE } from './reporter.ts';
import { type RunReport, hasFailure, reportFileSchema, summarize } from './summary.ts';

/** How long stress-ng gets to start its workers before a run starts. */
const LOAD_SETTLES_MS = 5000;

/** The signals that interrupt the program, such as Ctrl-C's SIGINT. */
const SIGNALS = ['SIGINT', 'SIGTERM', 'SIGHUP'] as const;

/** What the command line asks for. */
export type Options = {
  readonly file: string;
  readonly quiet: number;
  readonly loaded: number;
  readonly projects: readonly string[];
  readonly compareMain: boolean;
};

function count(name: string, text: string): number {
  if (!/^\d+$/.test(text)) throw new Error(`--${name} takes a whole number, not "${text}".`);
  return Number(text);
}

/** Reads the command line, or throws an error that says what's wrong with it. */
export function parseOptions(args: readonly string[]): Options {
  const { values, positionals } = parseArgs({
    args: [...args],
    allowPositionals: true,
    options: {
      quiet: { type: 'string', default: '5' },
      loaded: { type: 'string', default: '10' },
      project: { type: 'string', multiple: true, default: [] },
      'compare-main': { type: 'boolean', default: false },
    },
  });
  const [file, ...rest] = positionals;
  if (file === undefined || rest.length > 0) throw new Error('Give one test file.');
  if (!/\.test\.tsx?$/.test(file)) throw new Error(`"${file}" isn't a test file.`);
  const quiet = count('quiet', values.quiet);
  const loaded = count('loaded', values.loaded);
  if (quiet + loaded === 0) throw new Error('--quiet 0 and --loaded 0 leave no runs to make.');
  return {
    file,
    quiet,
    loaded,
    projects: values.project,
    compareMain: values['compare-main'],
  };
}

/** A run's name in a condition's column, such as `loaded, origin/main`. */
function condition({ source, loaded }: Pick<MadeRun, 'source' | 'loaded'>): string {
  return `${loaded ? 'loaded' : 'quiet'}${source === 'main' ? ', origin/main' : ''}`;
}

/** A message without the stack under it. */
function withoutStack(message: string): string {
  return message.replace(/\n\s+at [\s\S]*$/, '');
}

/** The lines that say how a run went: each failure with its message, indented. */
export function describeRun(run: MadeRun): readonly string[] {
  const failures = run.report.results
    .filter(({ failed }) => failed)
    .map(({ project, test, messages }) => [`${project} › ${test}`, ...messages].join('\n'));
  return [
    `${condition(run)}, ${run.number} of ${run.of}: ${hasFailure(run.report) ? 'failed' : 'passed'}, ` +
      `${Math.round(run.seconds)} s, load average ${run.loadAverage.toFixed(1)}`,
    ...[...failures, ...run.report.errors].map((text) =>
      withoutStack(text).replaceAll(/^/gm, '  '),
    ),
  ];
}

/** The summary of the runs made, a column for each condition. */
export function summaryOf(runs: readonly MadeRun[]): readonly string[] {
  return summarize(
    [...Map.groupBy(runs, condition)].map(([name, made]) => ({
      name,
      runs: made.map(({ report }) => report),
    })),
  );
}

/** Runs git in the repository `cwd` is in, and gives what it printed. Throws when it fails. */
function git(cwd: string, ...args: readonly string[]): string {
  const env = withoutRepository(process.env);
  const { status, stdout, stderr, error } = spawnSync('git', args, { cwd, env, encoding: 'utf8' });
  requireStarted('git', error);
  if (status !== 0) throw new Error(`"git ${args.join(' ')}" failed: ${stderr.trim()}`);
  return stdout.trim();
}

/** Where a run happens: the checkout whose Vitest it uses, and the one whose code it tests. */
type Folders = { readonly root: string; readonly tested: string };

/** Starts one run of the test file, which reports to `reportFile`. */
function startTests({ file, projects }: Options, folders: Folders, reportFile: string): Running {
  return start(
    join(folders.root, 'node_modules/.bin/vitest'),
    [
      'run',
      file,
      '--coverage.enabled=false',
      // Beside ours, so the output says why a run ended when no test failed.
      '--reporter=default',
      `--reporter=${fileURLToPath(new URL('./reporter.ts', import.meta.url))}`,
      ...projects.map((project) => `--project=${project}`),
    ],
    { ...withoutRepository(process.env), [REPORT_VARIABLE]: reportFile },
    folders.tested,
  );
}

/**
 * What a run of `testFile` that has ended reported, or what it printed when it reported no failure of
 * a test. Throws when Vitest ran another file too, since it takes a file as any part of a path, and
 * its own `--exclude` doesn't reach a project's files.
 */
function readReport(
  testFile: string,
  reportFile: string,
  status: number | null,
  output: string,
): RunReport {
  const { files, report } = existsSync(reportFile)
    ? reportFileSchema.parse(JSON.parse(readFileSync(reportFile, 'utf8')))
    : { files: [], report: { results: [], errors: [] } };
  const other = files.find((ran) => realpathSync(ran) !== realpathSync(testFile));
  if (other !== undefined) {
    throw new Error(`Vitest can't run "${testFile}" alone: it also ran "${other}".`);
  }
  if (hasFailure(report) || (status === 0 && report.results.length > 0)) return report;
  const ending = `Vitest ended with status ${status}, reporting no failed test:`;
  return { ...report, errors: [`${ending}\n${output.trim()}`] };
}

function requireTestFile({ file }: Options, folder: string): void {
  if (!existsSync(join(folder, file))) throw new Error(`"${file}" doesn't exist in ${folder}.`);
}

/** Throws unless the runs `options` asks for can be made in `root`. */
function requireRunnable(options: Options, root: string): void {
  requireTestFile(options, root);
  const problem = options.loaded > 0 ? whyNoLoad(process.env) : undefined;
  if (problem === undefined) return;
  throw new Error(
    `Loaded runs need stress-ng, which didn't run: ${problem}\n` +
      'In the sandbox, install it with `sh scripts/prepare-sandbox.sh`. Anywhere else, ' +
      'measure without load, with `--loaded 0`.',
  );
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Removes the folders the program made. Gives why each that's still there couldn't be removed. */
function cleanUp(root: string, scratch: string, mainFolder: string): readonly string[] {
  const removals = [
    { folder: scratch, remove: () => rmSync(scratch, { recursive: true, force: true }) },
    { folder: mainFolder, remove: () => git(root, 'worktree', 'remove', '--force', mainFolder) },
  ];
  return removals.flatMap(({ folder, remove }) => {
    try {
      if (existsSync(folder)) remove();
      return [];
    } catch (error) {
      return [`Couldn't remove "${folder}": ${messageOf(error)}`];
    }
  });
}

/** Measures what `args` asks for in `root`, and gives the exit status. */
async function main(args: readonly string[], root: string): Promise<number> {
  const interruption = new AbortController();
  const { signal } = interruption;
  for (const name of SIGNALS) {
    process.on(name, () => {
      interruption.abort(name);
    });
  }
  const runs: MadeRun[] = [];
  let status: number;
  const scratch = mkdtempSync(join(tmpdir(), 'test-flaky-'));
  // Inside this checkout, so the packages it imports are this checkout's.
  const mainFolder = join(root, '.claude/worktrees', `test-flaky-main-${process.pid}`);
  try {
    const given = parseOptions(args);
    const options = { ...given, file: relative(root, resolve(root, given.file)) };
    requireRunnable(options, root);
    if (options.compareMain) {
      git(root, 'worktree', 'add', '--quiet', '--detach', mainFolder, 'origin/main');
      requireTestFile(options, mainFolder);
      console.log(`origin/main is ${git(mainFolder, 'log', '-1', '--format=%h %s')}`);
    }
    await measure(plan(options, options.compareMain ? ['here', 'main'] : ['here']), {
      startLoad: () => startLoad(process.env, scratch),
      loadSettles: () => wait(LOAD_SETTLES_MS, undefined, { signal }),
      async runTests(source) {
        const reportFile = join(scratch, 'report.json');
        rmSync(reportFile, { force: true });
        const tested = source === 'main' ? mainFolder : root;
        const vitest = startTests(options, { root, tested }, reportFile);
        function stop() {
          void vitest.stop();
        }
        signal.addEventListener('abort', stop);
        const ending = await vitest.ended;
        signal.removeEventListener('abort', stop);
        return readReport(join(tested, options.file), reportFile, ending, vitest.output());
      },
      throwIfInterrupted() {
        signal.throwIfAborted();
      },
      loadAverage: () => loadavg()[0] ?? Number.NaN,
      now: () => performance.now(),
      onRun(run) {
        runs.push(run);
        console.log(describeRun(run).join('\n'));
      },
    });
    status = runs.some(({ report }) => hasFailure(report)) ? 1 : 0;
  } catch (error) {
    const name = SIGNALS.find((each) => each === signal.reason);
    console.error(name === undefined ? messageOf(error) : `Interrupted by ${name}.`);
    status = name === undefined ? 2 : 128 + constants.signals[name];
  }
  if (runs.length > 0) console.log(`\n${summaryOf(runs).join('\n')}`);
  const left = cleanUp(root, scratch, mainFolder);
  for (const problem of left) console.error(problem);
  return left.length > 0 ? 2 : status;
}

// Run when called as a program; a test only imports what it checks.
if (import.meta.main) {
  try {
    process.exitCode = await main(process.argv.slice(2), process.cwd());
  } catch (error) {
    // Such as no room for its temporary folder. Uncaught, it would exit 1, as a failed run does.
    console.error(messageOf(error));
    process.exitCode = 2;
  }
}
