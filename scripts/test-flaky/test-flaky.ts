#!/usr/bin/env node
// Measures how often a test file, or one test in it, fails, on a quiet machine and beside stress-ng's
// load, and prints the counts by test and project. docs/engineering/testing/motion-testing.md says
// when to use it.
//
// Usage: npm run test:flaky -- <test file> [--test <name> [--tries N]] [--quiet N] [--loaded N]
//                              [--project <name>]... [--compare-main]
//   --test <name>   Measures this test alone, and counts its tries. The name is its whole title, with as
//                   many of the titles it's inside as tell it from the file's other tests, as the
//                   output prints them: "opens", or "Card > opens".
//   --tries N       Tries of it in each run. 10 unless given.
//   --quiet N       Runs with no load. 5 unless given.
//   --loaded N      Runs beside the load, which need stress-ng, so the sandbox. 10 unless given. 0 runs
//                   anywhere.
//   --project       A Vitest project to run the file in. Every project that takes the file unless
//                   given, so both browsers for a browser or motion test.
//   --compare-main  Also runs the file as origin/main was last fetched, in turn with this checkout's,
//                   from a temporary worktree that uses this checkout's node_modules.
//
// A named test's tries share less than two tests in a file do. Each has a new document, with its own
// modules, timers and scroll. A run's tries share its load, its Vitest, and in a browser test, often
// the page around the document and its context: localStorage and the like, where the pointer is, and
// what a browser command set. So a try can fail by what the last one left there, if the test doesn't
// clear it. And a slow moment can fail several in a row. The summary says how many runs the failed
// tries fell in, and what no failure rules out if the tries of a run aren't independent.
//
// It can't measure a test under scripts/, which the root vitest.config.ts leaves out, or a file whose
// path another test file's holds, such as X.test.ts beside X.test.tsx. It stops when its first run
// runs no test, whether no project takes the file, it has no such test, every try failed before
// Vitest could find its tests or the browser crashed. A test a failed hook skipped is still found.
// It also stops when the name fits several tests that run in a project. Whatever fails in a try of a
// named test is the test's failure, as a try that ran no test is, so the summary counts it on the
// test's row, one a project under the name given. Above it, it says the whole name each checkout ran
// the test by. With --compare-main, when origin/main has no such test, it says so and measures this
// checkout's alone.
//
// It exits 0 when no run failed, 1 when one did, 2 when it couldn't measure or clean up, and 128 plus
// the signal's number when interrupted. It ends only the processes it started, by PID.
//
// SIGKILL, which it can't handle, ends stress-ng too, but leaves:
// - the run it was making, or its try of a named test, until it ends, after any lock it ran under is
//   free;
// - /tmp/test-flaky-*, and --compare-main's worktree under .claude/worktrees/.
// SIGKILL to npm doesn't reach it at all, so it goes on measuring: send signals it can handle. The npm
// script starts it with `exec`, since npm passes a signal only to the shell it starts. A signal it
// handles ends Vitest, but Vitest doesn't stop its workers, as with the `vitest` command: a test in a
// Node project can go on until it ends or times out. A browser ends with Vitest.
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
import { type MadeRun, type Source, measure, plan } from './measure.ts';
import { type Running, start, startLoad, whyNoLoad } from './processes.ts';
import { REPORT_VARIABLE } from './reporter.ts';
import {
  OUTSIDE_ANY_TEST,
  type TryReport,
  hasFailure,
  reportLineSchema,
  type SelectedTest,
  summarize,
} from './summary.ts';
import { namePattern } from './test-name.ts';

/** How long stress-ng gets to start its workers before a run starts. */
const LOAD_SETTLES_MS = 5000;

/** The signals that interrupt the program, such as Ctrl-C's SIGINT. */
const SIGNALS = ['SIGINT', 'SIGTERM', 'SIGHUP'] as const;

/** The one test to measure, and how many tries of it each run makes. */
type NamedTest = { readonly name: string; readonly tries: number };

/** What the command line asks for. */
export type Options = {
  readonly file: string;
  /** Absent to measure the whole file. */
  readonly test?: NamedTest;
  readonly quiet: number;
  readonly loaded: number;
  readonly projects: readonly string[];
  readonly compareMain: boolean;
};

function count(name: string, text: string): number {
  if (!/^\d+$/.test(text)) throw new Error(`--${name} takes a whole number, not "${text}".`);
  return Number(text);
}

function namedTest(name: string | undefined, tries: string | undefined): NamedTest | undefined {
  if (name === undefined) {
    if (tries !== undefined) throw new Error('--tries needs the --test to make them of.');
    return undefined;
  }
  if (name === '') throw new Error('--test takes the name of a test.');
  const named = { name, tries: count('tries', tries ?? '10') };
  if (named.tries === 0) throw new Error('--tries 0 leaves no tries to make.');
  return named;
}

/** Reads the command line, or throws an error that says what's wrong with it. */
export function parseOptions(args: readonly string[]): Options {
  const { values, positionals } = parseArgs({
    args: [...args],
    allowPositionals: true,
    options: {
      quiet: { type: 'string', default: '5' },
      loaded: { type: 'string', default: '10' },
      test: { type: 'string' },
      tries: { type: 'string' },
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
  const test = namedTest(values.test, values.tries);
  return {
    file,
    ...(test === undefined ? {} : { test }),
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

/** How a run of the whole file, or of `ofOneTest`, went. */
function outcome(tries: readonly TryReport[], ofOneTest: boolean): string {
  const failed = tries.filter(hasFailure).length;
  if (ofOneTest) return `${failed} of ${tries.length} tries failed`;
  return failed > 0 ? 'failed' : 'passed';
}

/** The lines that say how a run went: each failure with its message, indented. */
export function describeRun(run: MadeRun, ofOneTest: boolean): readonly string[] {
  const failures = run.tries.flatMap(({ results, errors }, index) => {
    const where = ofOneTest ? `try ${index + 1}: ` : '';
    const failed = results
      .filter((result) => result.failed)
      .map(({ project, test, messages }) => [`${project} › ${test}`, ...messages].join('\n'));
    return [...failed, ...errors].map((text) => `${where}${text}`);
  });
  return [
    `${condition(run)}, ${run.number} of ${run.of}: ${outcome(run.tries, ofOneTest)}, ` +
      `${Math.round(run.seconds)} s, load average ${run.loadAverage.toFixed(1)}`,
    ...failures.map((text) => withoutStack(text).replaceAll(/^/gm, '  ')),
  ];
}

/** The whole name each checkout ran `named` test by, which can differ between them. */
function wholeNames(runs: readonly MadeRun[], named: string): readonly string[] {
  return [...Map.groupBy(runs, ({ source }) => source)].flatMap(([source, made]) => {
    const tests = made
      .flatMap(({ tries }) => tries.flatMap(({ results }) => results))
      .map(({ test }) => test)
      .filter((test) => test !== OUTSIDE_ANY_TEST);
    const checkout = source === 'here' ? 'This checkout' : 'origin/main';
    return [...new Set(tests)].map((test) => `${checkout} ran "${named}" as "${test}".`);
  });
}

/**
 * The summary of the runs made, a column for each condition. A `named` test's has the whole name
 * each checkout ran it by above.
 */
export function summaryOf(runs: readonly MadeRun[], named: string | undefined): readonly string[] {
  const table = summarize(
    [...Map.groupBy(runs, condition)].map(([name, made]) => ({
      name,
      runs: made.map(({ tries }) => tries),
    })),
    named,
  );
  if (named === undefined) return table;
  return [...wholeNames(runs, named), '', ...table];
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

/** The path of a module beside this one. */
function beside(module: string): string {
  return fileURLToPath(new URL(module, import.meta.url));
}

/** Starts one run of the test file, or of the tries of the named test, which reports to `reportFile`. */
function startTests(options: Options, folders: Folders, reportFile: string): Running {
  const { file, test, projects } = options;
  const args = [
    'run',
    file,
    '--coverage.enabled=false',
    // Beside ours, so the output says why a run ended when no test failed.
    '--reporter=default',
    `--reporter=${beside('./reporter.ts')}`,
    ...projects.map((project) => `--project=${project}`),
  ];
  const env: NodeJS.ProcessEnv = {
    ...withoutRepository(process.env),
    [REPORT_VARIABLE]: reportFile,
  };
  if (test === undefined) {
    return start(join(folders.root, 'node_modules/.bin/vitest'), args, env, folders.tested);
  }
  const tries = [beside('./tries.ts'), String(test.tries), ...args];
  // What the `vitest` command sets before it reads the config, whose plugins read them.
  const unlessSet = { NODE_ENV: 'test' } as const;
  const asVitest = { ...unlessSet, ...env, TEST: 'true', VITEST: 'true' } as const;
  const named = `--testNamePattern=${namePattern(test.name)}`;
  return start(process.execPath, [...tries, named], asVitest, folders.tested);
}

/** What a try reported, and the tests it set out to run. */
type ReadTry = { readonly report: TryReport; readonly selected: readonly SelectedTest[] };

/**
 * What each try of a run of `testFile` reported to `reportFile`. Throws when Vitest ran another file
 * too, since it takes a file as any part of a path, and its own `--exclude` doesn't reach a
 * project's files.
 */
function readTries(testFile: string, reportFile: string): readonly ReadTry[] {
  if (!existsSync(reportFile)) return [];
  const lines = readFileSync(reportFile, 'utf8').trimEnd().split('\n');
  const read = lines.map((line) => reportLineSchema.parse(JSON.parse(line)));
  const other = read
    .flatMap(({ files }) => files)
    .find((ran) => realpathSync(ran) !== realpathSync(testFile));
  if (other !== undefined) {
    throw new Error(`Vitest can't run "${testFile}" alone: it also ran "${other}".`);
  }
  // Vitest reports a run with no files when no project takes the one it was given.
  return read.filter(({ files }) => files.length > 0);
}

/** Whether a try ran no test, and says nothing of why. */
function ranNothing({ results, errors }: TryReport): boolean {
  return results.length === 0 && errors.length === 0;
}

/**
 * The tries of a run that has ended, with an error for each that can't count as a pass: one that ran
 * nothing, the one it ended in before it had made all `expected`, and the last one when it failed
 * with no failure to show for it. What the run printed goes only with those last two, and with a
 * whole file's one try, so it shows once.
 */
function accountFor(
  tries: readonly TryReport[],
  expected: number,
  status: number | null,
  { output, ofOneTest }: { readonly output: string; readonly ofOneTest: boolean },
): readonly TryReport[] {
  const ended = `Vitest ended with status ${status}`;
  const printed = `:\n${output.trim()}`;
  const unexplained = `${ended}, reporting no failed test${printed}`;
  const untested = ofOneTest ? 'The try ran no test.' : unexplained;
  const said = tries.map((each) => (ranNothing(each) ? { ...each, errors: [untested] } : each));
  if (tries.length < expected) {
    const when =
      expected === 1 ? ', reporting no failed test' : ` after ${tries.length} of ${expected} tries`;
    return [...said, { results: [], errors: [`${ended}${when}${printed}`] }];
  }
  if (status === 0 || tries.some(hasFailure)) return said;
  const last = tries.length - 1;
  return said.map((each, index) => (index === last ? { ...each, errors: [unexplained] } : each));
}

/**
 * Throws when `name` fits several tests that a try set out to run in a project, since they'd share
 * its document, and be several tests' counts.
 */
function requireOneTest(name: string, tries: readonly ReadTry[]): void {
  for (const { selected } of tries) {
    for (const [project, ran] of Map.groupBy(selected, (each) => each.project)) {
      if (ran.length === 1) continue;
      const names = ran.map(({ test }) => `  ${test}`).join('\n');
      throw new Error(
        `"${name}" names ${ran.length} tests in ${project}. Give one's whole name:\n${names}`,
      );
    }
  }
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

/** The messages of what failed outside any test in `tries`, each once. */
function outsideAnyTest(tries: readonly TryReport[]): readonly string[] {
  const messages = tries.flatMap(({ results, errors }) => [
    ...results.filter(({ test }) => test === OUTSIDE_ANY_TEST).flatMap((each) => each.messages),
    ...errors,
  ]);
  return [...new Set(messages.map(withoutStack))];
}

/**
 * Says that origin/main has no such test, or throws when this checkout hasn't. Vitest leaves a test
 * out the same way when another in the file has `.only`.
 */
function withoutTest(source: Source, file: string, { name }: NamedTest): undefined {
  const none = `runs no test named "${name}" in "${file}"`;
  const only = 'A `.only` on another test in the file would leave it out too.';
  if (source === 'here') throw new Error(`This checkout ${none}. ${only}`);
  console.log(`origin/main ${none}, so only this checkout's is measured. ${only}`);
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

/**
 * Makes one run, and gives its tries, or `undefined` when origin/main has no such test. When
 * interrupted, ends the run and rejects.
 */
async function runTests(
  options: Options,
  source: Source,
  folders: Folders,
  reportFile: string,
  signal: Readonly<AbortSignal>,
  ranTest: { readonly has: (source: Source) => boolean; readonly add: (source: Source) => void },
): Promise<readonly TryReport[] | undefined> {
  const { file, test } = options;
  const testFile = join(folders.tested, file);
  // A whole file is known to be there, but origin/main may not have a named test's.
  if (test !== undefined && !existsSync(testFile)) return withoutTest(source, file, test);
  rmSync(reportFile, { force: true });
  const vitest = startTests(options, folders, reportFile);
  function stop() {
    void vitest.stop();
  }
  signal.addEventListener('abort', stop);
  const status = await vitest.ended;
  signal.removeEventListener('abort', stop);
  // An interrupted run won't count, and can have left half a report.
  signal.throwIfAborted();
  const read = readTries(testFile, reportFile);
  const tries = read.map(({ report }) => report);
  const output = vitest.output();
  if (test === undefined) return accountFor(tries, 1, status, { output, ofOneTest: false });
  requireOneTest(test.name, read);
  // A test a failed hook skipped is still one the name fits, whose tries failed.
  if (read.some(({ selected }) => selected.length > 0)) {
    ranTest.add(source);
  } else if (tries.length > 0 && !ranTest.has(source)) {
    const failures = outsideAnyTest(tries);
    if (failures.length === 0) return withoutTest(source, file, test);
    // Such as a failed import, which leaves Vitest no tests to find the name among.
    const checkout = source === 'here' ? 'This checkout' : 'origin/main';
    throw new Error(
      `${checkout} can't tell whether "${file}" has a test named "${test.name}", since its tries ` +
        `failed before any test was set to run:\n${failures.join('\n')}`,
    );
  }
  return accountFor(tries, test.tries, status, { output, ofOneTest: true });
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
  // The test given by name, when one was.
  let named: string | undefined;
  // The sources a named test has run in, which the first run of each must show.
  const ranTest = new Set<Source>();
  let status: number;
  const scratch = mkdtempSync(join(tmpdir(), 'test-flaky-'));
  // Inside this checkout, so the packages it imports are this checkout's.
  const mainFolder = join(root, '.claude/worktrees', `test-flaky-main-${process.pid}`);
  try {
    const given = parseOptions(args);
    const options = { ...given, file: relative(root, resolve(root, given.file)) };
    named = options.test?.name;
    requireRunnable(options, root);
    if (options.compareMain) {
      git(root, 'worktree', 'add', '--quiet', '--detach', mainFolder, 'origin/main');
      if (named === undefined) requireTestFile(options, mainFolder);
      console.log(`origin/main is ${git(mainFolder, 'log', '-1', '--format=%h %s')}`);
    }
    await measure(plan(options, options.compareMain ? ['here', 'main'] : ['here']), {
      startLoad: () => startLoad(process.env, scratch),
      loadSettles: () => wait(LOAD_SETTLES_MS, undefined, { signal }),
      runTests: (source) =>
        runTests(
          options,
          source,
          { root, tested: source === 'main' ? mainFolder : root },
          join(scratch, 'reports.jsonl'),
          signal,
          ranTest,
        ),
      throwIfInterrupted() {
        signal.throwIfAborted();
      },
      loadAverage: () => loadavg()[0] ?? Number.NaN,
      now: () => performance.now(),
      onRun(run) {
        runs.push(run);
        console.log(describeRun(run, named !== undefined).join('\n'));
      },
    });
    status = runs.some(({ tries }) => tries.some(hasFailure)) ? 1 : 0;
  } catch (error) {
    const name = SIGNALS.find((each) => each === signal.reason);
    console.error(name === undefined ? messageOf(error) : `Interrupted by ${name}.`);
    status = name === undefined ? 2 : 128 + constants.signals[name];
  }
  if (runs.length > 0) console.log(`\n${summaryOf(runs, named).join('\n')}`);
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
