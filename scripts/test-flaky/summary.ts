// What test-flaky.ts prints once its runs are done: how often each test failed, in each project and
// under each condition, and what a count of no failures leaves open.

import { z } from 'zod';

/** The test a failure outside any test counts as, such as a file that fails to import. */
export const OUTSIDE_ANY_TEST = '(outside any test)';

/** The row that counts the tries in which anything in the project failed. */
const ANY_TEST = '(any test)';

const testResultSchema = z
  .object({
    /** Such as `motion (webkit)`. */
    project: z.string(),
    test: z.string(),
    failed: z.boolean(),
    /** Why it failed, or none when it passed. */
    messages: z.array(z.string()).readonly(),
  })
  .readonly();

/** What one test did in one try. */
export type TestResult = z.infer<typeof testResultSchema>;

const tryReportSchema = z
  .object({
    results: z.array(testResultSchema).readonly(),
    /** The errors of the try as a whole, which belong to no project. */
    errors: z.array(z.string()).readonly(),
  })
  .readonly();

/** What one try did: one run of the test file, or of the named test in it. */
export type TryReport = z.infer<typeof tryReportSchema>;

const selectedTestSchema = z.object({ project: z.string(), test: z.string() }).readonly();

/** A test a try set out to run, whether or not it did: a hook that failed before it skips it. */
export type SelectedTest = z.infer<typeof selectedTestSchema>;

/**
 * Reads a line reporter.ts writes: a try's report, the path of each test file it ran, and the tests
 * it set out to run.
 */
export const reportLineSchema = z.object({
  files: z.array(z.string()).readonly(),
  selected: z.array(selectedTestSchema).readonly(),
  report: tryReportSchema,
});

/** The runs made under one condition, such as `loaded`, each as its tries. */
export type Group = { readonly name: string; readonly runs: readonly (readonly TryReport[])[] };

/** How many tries failed, of those that count. */
export type Tally = { readonly failed: number; readonly ran: number };

/** Whether anything in a try failed. */
export function hasFailure({ results, errors }: TryReport): boolean {
  return errors.length > 0 || results.some(({ failed }) => failed);
}

/**
 * How many of `tries` the test failed in, of those it ran in. A test that was skipped, or whose
 * project didn't start, isn't counted as one that passed.
 */
export function tally(tries: readonly TryReport[], project: string, test: string): Tally {
  const inProject = tries
    .map(({ results }) => results.filter((result) => result.project === project))
    .filter((results) => results.length > 0);
  // Neither of these is a test that runs, so each is out of every try of the project.
  const always = test === ANY_TEST || test === OUTSIDE_ANY_TEST;
  const counted = always
    ? inProject
    : inProject.filter((results) => results.some((result) => result.test === test));
  const failed = counted.filter((results) =>
    results.some((result) => result.failed && (test === ANY_TEST || result.test === test)),
  );
  return { failed: failed.length, ran: counted.length };
}

/**
 * How many of one test's `tries` failed in `project`, of those that ran it there or failed as a
 * whole. Whatever failed in a try of one test is that test's failure, such as an error it threw
 * outside itself, or a Vitest that died.
 */
function tallyTries(tries: readonly TryReport[], project: string): Tally {
  const counted = tries.filter(
    ({ results, errors }) => errors.length > 0 || results.some((each) => each.project === project),
  );
  const failed = counted.filter(
    ({ results, errors }) =>
      errors.length > 0 || results.some((each) => each.project === project && each.failed),
  );
  return { failed: failed.length, ran: counted.length };
}

/** How many of `tries` had an error of their own, which belongs to no project. */
function tallyWhole(tries: readonly TryReport[]): Tally {
  return { failed: tries.filter(({ errors }) => errors.length > 0).length, ran: tries.length };
}

/**
 * The highest failure rate that still gives no failure in `count` tries one time in 20, so the rates
 * above it are ruled out with 95% confidence, when each try fails or passes whatever the others did.
 */
export function highestRateLeftOpen(count: number): number {
  return 1 - 0.05 ** (1 / count);
}

function percent(share: number): string {
  return `${Math.round(share * 100)}%`;
}

/** A share of tries, which are many enough for a whole percentage to round a rare failure away. */
function finePercent(share: number): string {
  return `${(share * 100).toFixed(1)}%`;
}

/** A cell's counts, of tries and of the runs they were made in. */
type Counts = { readonly tries: Tally; readonly runs: Tally };

/** Counts one row of a group's runs, where `count` counts the row's tries. */
function countsOf(
  runs: readonly (readonly TryReport[])[],
  count: (tries: readonly TryReport[]) => Tally,
): Counts {
  const each = runs.map(count).filter(({ ran }) => ran > 0);
  return {
    tries: count(runs.flat()),
    runs: { failed: each.filter(({ failed }) => failed > 0).length, ran: each.length },
  };
}

function cell({ tries, runs }: Counts, ofOneTest: boolean): string {
  const { failed, ran } = tries;
  if (ran === 0) return 'not run';
  if (!ofOneTest) return `${failed} of ${ran} (${percent(failed / ran)})`;
  const where = failed === 0 ? '' : `, in ${runs.failed} of ${runs.ran} runs`;
  return `${failed} of ${ran} (${finePercent(failed / ran)})${where}`;
}

/** What no failure in so many tries leaves open. */
function leftOpen({ tries, runs }: Counts, ofOneTest: boolean): string {
  const rateOfRuns = percent(highestRateLeftOpen(runs.ran));
  if (!ofOneTest) {
    return `0 of ${runs.ran} doesn't rule out a test that fails up to ${rateOfRuns} of the time (95% confidence).`;
  }
  return (
    `0 of ${tries.ran} tries doesn't rule out a test that fails up to ` +
    `${finePercent(highestRateLeftOpen(tries.ran))} of the time (95% confidence), if each try fails or ` +
    `passes on its own. If a run's tries fail together, 0 of ${runs.ran} runs doesn't rule out one that ` +
    `fails in up to ${rateOfRuns} of runs.`
  );
}

function row(cells: readonly string[]): string {
  return `| ${cells.map((text) => text.replaceAll('|', String.raw`\|`)).join(' | ')} |`;
}

function inOrder(names: readonly string[]): readonly string[] {
  return [...new Set(names)].toSorted();
}

/**
 * The summary's lines: a Markdown table with a row for each project and one for each test that
 * failed in it, then what the counts of no failures don't rule out. When the runs were of `named`
 * test, it counts tries, and gives each project one row by that name, which counts every failed try,
 * though each checkout may give the test a longer name of its own. It then says what no failure
 * rules out only for a column with no failure at all.
 */
export function summarize(groups: readonly Group[], named: string | undefined): readonly string[] {
  const ofOneTest = named !== undefined;
  const results = groups.flatMap(({ runs }) => runs.flat().flatMap((each) => each.results));
  function countsFor(project: string, test: string) {
    function count(tries: readonly TryReport[]) {
      if (ofOneTest && test !== OUTSIDE_ANY_TEST) return tallyTries(tries, project);
      return tally(tries, project, test);
    }
    return groups.map(({ runs }) => countsOf(runs, count));
  }
  const rows = inOrder(results.map(({ project }) => project)).flatMap((project) => {
    const inProject = results.filter((result) => result.project === project);
    const tests = ofOneTest
      ? [
          named,
          ...(inProject.some(({ test }) => test === OUTSIDE_ANY_TEST) ? [OUTSIDE_ANY_TEST] : []),
        ]
      : [ANY_TEST, ...inOrder(inProject.filter(({ failed }) => failed).map(({ test }) => test))];
    return tests.map((test) => ({ project, test, counts: countsFor(project, test) }));
  });
  const whole = groups.map(({ runs }) => countsOf(runs, tallyWhole));
  const all = whole.some(({ tries }) => tries.failed > 0)
    ? [...rows, { project: '(the whole run)', test: OUTSIDE_ANY_TEST, counts: whole }]
    : rows;
  const failedIn = groups.map((_, index) =>
    all.some(({ counts }) => counts[index] !== undefined && counts[index].tries.failed > 0),
  );
  const clean = all
    .flatMap(({ counts }) => counts.filter((_, index) => !ofOneTest || failedIn[index] !== true))
    .filter(({ tries }) => tries.failed === 0 && tries.ran > 0)
    .toSorted((a, b) => a.tries.ran - b.tries.ran);
  const heading = ofOneTest ? 'Tries failed' : 'Failed';
  return [
    row(['Project', 'Test', ...groups.map(({ name }) => `${heading}, ${name}`)]),
    row([':--', ':--', ...groups.map(() => '--:')]),
    ...all.map(({ project, test, counts }) =>
      row([project, test, ...counts.map((each) => cell(each, ofOneTest))]),
    ),
    '',
    ...new Set(clean.map((each) => leftOpen(each, ofOneTest))),
  ];
}
