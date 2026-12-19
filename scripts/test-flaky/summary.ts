// What test-flaky.ts prints once its runs are done: how often each test failed, in each project and
// under each condition, and what a count of no failures leaves open.

import { z } from 'zod';

/** The test a failure outside any test counts as, such as a file that fails to import. */
export const OUTSIDE_ANY_TEST = '(outside any test)';

/** The row that counts the runs in which anything in the project failed. */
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

/** What one test did in one run. */
export type TestResult = z.infer<typeof testResultSchema>;

const runReportSchema = z
  .object({
    results: z.array(testResultSchema).readonly(),
    /** The errors of the run as a whole, which belong to no project. */
    errors: z.array(z.string()).readonly(),
  })
  .readonly();

/** What one run of the test file did. */
export type RunReport = z.infer<typeof runReportSchema>;

/** Reads what reporter.ts writes: a run's report, and the path of each test file it ran. */
export const reportFileSchema = z.object({
  files: z.array(z.string()).readonly(),
  report: runReportSchema,
});

/** The runs made under one condition, such as `loaded`. */
export type Group = { readonly name: string; readonly runs: readonly RunReport[] };

/** How many runs failed, of those that count. */
export type Tally = { readonly failed: number; readonly ran: number };

/** Whether anything in a run failed. */
export function hasFailure({ results, errors }: RunReport): boolean {
  return errors.length > 0 || results.some(({ failed }) => failed);
}

/**
 * How many of `runs` the test failed in, of those it ran in. A test that was skipped, or whose
 * project didn't start, isn't counted as one that passed.
 */
export function tally(runs: readonly RunReport[], project: string, test: string): Tally {
  const inProject = runs
    .map(({ results }) => results.filter((result) => result.project === project))
    .filter((results) => results.length > 0);
  // Neither of these is a test that runs, so each is out of every run of the project.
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
 * The highest failure rate that still gives no failure in `runs` runs one time in 20, so the rates
 * above it are ruled out with 95% confidence.
 */
export function highestRateLeftOpen(runs: number): number {
  return 1 - 0.05 ** (1 / runs);
}

function percent(share: number): string {
  return `${Math.round(share * 100)}%`;
}

function cell({ failed, ran }: Tally): string {
  return ran === 0 ? 'not run' : `${failed} of ${ran} (${percent(failed / ran)})`;
}

function row(cells: readonly string[]): string {
  return `| ${cells.map((text) => text.replaceAll('|', String.raw`\|`)).join(' | ')} |`;
}

function inOrder(names: readonly string[]): readonly string[] {
  return [...new Set(names)].toSorted();
}

/**
 * The summary's lines: a Markdown table with a row for each project and one for each test that
 * failed in it, then what the counts of no failures don't rule out.
 */
export function summarize(groups: readonly Group[]): readonly string[] {
  const results = groups.flatMap(({ runs }) => runs.flatMap((run) => run.results));
  const rows = inOrder(results.map(({ project }) => project)).flatMap((project) => {
    const failed = results.filter((result) => result.project === project && result.failed);
    return [ANY_TEST, ...inOrder(failed.map(({ test }) => test))].map((test) => ({
      project,
      test,
      tallies: groups.map(({ runs }) => tally(runs, project, test)),
    }));
  });
  const whole = groups.map(({ runs }) => ({
    failed: runs.filter(({ errors }) => errors.length > 0).length,
    ran: runs.length,
  }));
  const all = whole.some(({ failed }) => failed > 0)
    ? [...rows, { project: '(the whole run)', test: OUTSIDE_ANY_TEST, tallies: whole }]
    : rows;
  const clean = all.flatMap(({ tallies }) =>
    tallies.filter(({ failed, ran }) => failed === 0 && ran > 0).map(({ ran }) => ran),
  );
  return [
    row(['Project', 'Test', ...groups.map(({ name }) => `Failed, ${name}`)]),
    row([':--', ':--', ...groups.map(() => '--:')]),
    ...all.map(({ project, test, tallies }) => row([project, test, ...tallies.map(cell)])),
    '',
    ...[...new Set(clean)]
      .toSorted((a, b) => a - b)
      .map(
        (runs) =>
          `0 of ${runs} doesn't rule out a test that fails up to ${percent(highestRateLeftOpen(runs))} of the time (95% confidence).`,
      ),
  ];
}
