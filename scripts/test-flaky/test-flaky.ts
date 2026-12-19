#!/usr/bin/env node
// Measures how often a test file fails, on a quiet machine and beside stress-ng's load, and prints
// the counts by test and project. docs/engineering/testing/motion-testing.md says when to use it.
//
// Usage: npm run test:flaky -- <test file> [--quiet N] [--loaded N] [--project <name>]... [--compare-main]
//   --quiet N       Runs with no load. 5 unless given.
//   --loaded N      Runs beside the load, which need stress-ng. 10 unless given.
//   --project       A Vitest project to run the file in. Every project that takes the file unless
//                   given, so both browsers for a browser or motion test.
//   --compare-main  Also runs the file as origin/main was last fetched, in turn with this checkout's,
//                   from a temporary worktree that uses this checkout's node_modules.
//
// It exits 0 when no run failed, 1 when one did, 2 when it couldn't measure, and 128 plus the
// signal's number when interrupted. It ends only the processes it started, by PID. SIGKILL ends
// stress-ng too, but leaves the run it was making to finish, and --compare-main's worktree under
// .claude/worktrees/.
// Node runs this as TypeScript by stripping the types, so use only syntax that erases.

import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { constants, loadavg, tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import { requireStarted } from '../spawned.ts';
import { type MadeRun, measure, plan } from './measure.ts';
import { type Running, start, startLoad, whyNoLoad } from './processes.ts';
import { REPORT_VARIABLE } from './reporter.ts';
import { type RunReport, hasFailure, runReportSchema, summarize } from './summary.ts';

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

/** Runs git in `cwd`, and gives what it printed. Throws when it fails. */
function git(cwd: string, ...args: readonly string[]): string {
  const { status, stdout, stderr, error } = spawnSync('git', args, { cwd, encoding: 'utf8' });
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
      `--reporter=${fileURLToPath(new URL('./reporter.ts', import.meta.url))}`,
      ...projects.map((project) => `--project=${project}`),
    ],
    { ...process.env, [REPORT_VARIABLE]: reportFile },
    folders.tested,
  );
}

/** What a run that has ended reported, or what it printed when it reported no failure of a test. */
function readReport(reportFile: string, status: number | null, output: string): RunReport {
  const report = existsSync(reportFile)
    ? runReportSchema.parse(JSON.parse(readFileSync(reportFile, 'utf8')))
    : { results: [], errors: [] };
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
      'In the sandbox, install it with `sh scripts/prepare-sandbox.sh`. In the dev container, run ' +
      '"Dev Containers: Rebuild Container". Or measure without load, with `--loaded 0`.',
  );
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
        const status = await vitest.ended;
        signal.removeEventListener('abort', stop);
        return readReport(reportFile, status, vitest.output());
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
    return runs.some(({ report }) => hasFailure(report)) ? 1 : 0;
  } catch (error) {
    const name = SIGNALS.find((each) => each === signal.reason);
    if (name !== undefined) {
      console.error(`Interrupted by ${name}.`);
      return 128 + constants.signals[name];
    }
    console.error(error instanceof Error ? error.message : String(error));
    return 2;
  } finally {
    if (runs.length > 0) console.log(`\n${summaryOf(runs).join('\n')}`);
    rmSync(scratch, { recursive: true, force: true });
    if (existsSync(mainFolder)) git(root, 'worktree', 'remove', '--force', mainFolder);
  }
}

// Run when called as a program; a test only imports what it checks.
if (import.meta.main) process.exitCode = await main(process.argv.slice(2), process.cwd());
