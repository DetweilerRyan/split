// The Vitest reporter test-flaky.ts gives each run: it writes what ran, by project, as JSON to the
// file $TEST_FLAKY_REPORT names. Vitest's own JSON report leaves the project out, so it can't tell
// Chromium's result from WebKit's.

import { writeFileSync } from 'node:fs';

import type { Reporter } from 'vitest/node';

import { OUTSIDE_ANY_TEST, type RunReport, type TestResult } from './summary.ts';

/** The variable that names the file the report is written to. */
export const REPORT_VARIABLE = 'TEST_FLAKY_REPORT';

/** What the reporter reads of a test's result. */
export type RanResult = {
  readonly state: string;
  readonly errors?: readonly { readonly message: string }[] | undefined;
};

/** What the reporter reads of a test file's run in one project. */
export type RanModule = {
  readonly project: { readonly name: string };
  readonly errors: () => readonly { readonly message: string }[];
  readonly children: {
    readonly allTests: () => Iterable<{
      readonly fullName: string;
      readonly result: () => RanResult;
    }>;
  };
};

function messagesOf(errors: readonly { readonly message: string }[]): readonly string[] {
  return errors.map(({ message }) => message);
}

/** The results of the tests that ran: a skipped one has none. */
function resultsOf(module: RanModule): readonly TestResult[] {
  const project = module.project.name;
  const tests = [...module.children.allTests()].flatMap((test): readonly TestResult[] => {
    const { state, errors = [] } = test.result();
    if (state === 'passed') return [{ project, test: test.fullName, failed: false, messages: [] }];
    if (state !== 'failed') return [];
    return [{ project, test: test.fullName, failed: true, messages: messagesOf(errors) }];
  });
  // Such as a failed import, or a hook around the whole file.
  const outside = messagesOf(module.errors());
  if (outside.length === 0) return tests;
  return [...tests, { project, test: OUTSIDE_ANY_TEST, failed: true, messages: outside }];
}

/** A run's report, from its test files and the errors Vitest caught outside all of them. */
export function reportOf(
  modules: readonly RanModule[],
  unhandled: readonly { readonly message: string }[],
): RunReport {
  return { results: modules.flatMap(resultsOf), errors: messagesOf(unhandled) };
}

/** The reporter, which Vitest makes from this module's default export. */
export default function reporter(): Reporter {
  return {
    onTestRunEnd(modules, unhandled) {
      const file = process.env[REPORT_VARIABLE];
      if (file === undefined) throw new Error(`"${REPORT_VARIABLE}" names no file to report to.`);
      writeFileSync(file, JSON.stringify(reportOf(modules, unhandled)));
    },
  };
}
