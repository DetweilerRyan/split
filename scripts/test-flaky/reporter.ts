// The Vitest reporter test-flaky.ts gives each run: it adds a line of JSON to the file
// $TEST_FLAKY_REPORT names each time Vitest has run its files, once for each try, with the files that
// ran, the tests it set out to run and what they did, by project. Vitest's own JSON report leaves the project out, so it
// can't tell Chromium's result from WebKit's.

import { appendFileSync } from 'node:fs';

import type { Reporter } from 'vitest/node';

import { OUTSIDE_ANY_TEST, type SelectedTest, type TestResult, type TryReport } from './summary.ts';

/** The variable that names the file the reports are added to. */
export const REPORT_VARIABLE = 'TEST_FLAKY_REPORT';

/** What the reporter reads of a test's result. */
export type RanResult = {
  readonly state: string;
  readonly errors?: readonly { readonly message: string }[] | undefined;
};

/** What the reporter reads of a test file, or of a `describe` in one. */
type RanGroup = { readonly errors: () => readonly { readonly message: string }[] };

/** What the reporter reads of a test file's run in one project. */
export type RanModule = RanGroup & {
  readonly project: { readonly name: string };
  readonly children: {
    readonly allTests: () => Iterable<{
      readonly fullName: string;
      /** `skip` or `todo` when a name pattern or the file leaves it out. */
      readonly options: { readonly mode: string };
      readonly result: () => RanResult;
      /** Says whether it passed only on a retry. */
      readonly diagnostic: () => { readonly flaky: boolean } | undefined;
    }>;
    readonly allSuites: () => Iterable<RanGroup & { readonly fullName: string }>;
  };
};

function messagesOf(errors: readonly { readonly message: string }[]): readonly string[] {
  return errors.map(({ message }) => message);
}

/**
 * The results of the tests that ran: a skipped one has none. One that passed only on a retry failed,
 * since a retry hides the very thing being measured.
 */
function resultsOf(module: RanModule): readonly TestResult[] {
  const project = module.project.name;
  const tests = [...module.children.allTests()].flatMap((test): readonly TestResult[] => {
    const { state, errors = [] } = test.result();
    if (test.diagnostic()?.flaky === true) {
      const messages = ['It passed only on a retry.', ...messagesOf(errors)];
      return [{ project, test: test.fullName, failed: true, messages }];
    }
    if (state === 'passed') return [{ project, test: test.fullName, failed: false, messages: [] }];
    if (state !== 'failed') return [];
    return [{ project, test: test.fullName, failed: true, messages: messagesOf(errors) }];
  });
  // Such as a failed import, or a hook around the whole file or one `describe` in it.
  const outside = [
    ...messagesOf(module.errors()),
    ...[...module.children.allSuites()].flatMap((suite) =>
      messagesOf(suite.errors()).map((message) => `${suite.fullName}: ${message}`),
    ),
  ];
  if (outside.length === 0) return tests;
  return [...tests, { project, test: OUTSIDE_ANY_TEST, failed: true, messages: outside }];
}

/**
 * The tests of `module` Vitest set out to run, whatever came of them. A test that a failed
 * `beforeAll` or its own `skip()` stopped is one, and one a name pattern or `.skip` left out isn't.
 */
export function selectedTests(module: RanModule): readonly SelectedTest[] {
  const project = module.project.name;
  return [...module.children.allTests()]
    .filter(({ options }) => options.mode !== 'skip' && options.mode !== 'todo')
    .map(({ fullName }) => ({ project, test: fullName }));
}

/** A try's report, from its test files and the errors Vitest caught outside all of them. */
export function reportOf(
  modules: readonly RanModule[],
  unhandled: readonly { readonly message: string }[],
): TryReport {
  return { results: modules.flatMap(resultsOf), errors: messagesOf(unhandled) };
}

/** The reporter, which Vitest makes from this module's default export. */
export default function reporter(): Reporter {
  return {
    onTestRunEnd(modules, unhandled) {
      const file = process.env[REPORT_VARIABLE];
      if (file === undefined) throw new Error(`"${REPORT_VARIABLE}" names no file to report to.`);
      const files = modules.map(({ moduleId }) => moduleId);
      const selected = modules.flatMap(selectedTests);
      const line = { files, selected, report: reportOf(modules, unhandled) };
      appendFileSync(file, `${JSON.stringify(line)}\n`);
    },
  };
}
