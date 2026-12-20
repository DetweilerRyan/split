import { describe, expect, it } from 'vitest';

import { type RanModule, type RanResult, reportOf } from './reporter.ts';

type Unusual = {
  /** The tests that passed only on a retry. */
  readonly retried?: readonly string[];
  /** Why each `describe` whose hook failed did. */
  readonly suites?: Readonly<Record<string, string>>;
};

function ranIn(
  project: string,
  tests: Readonly<Record<string, RanResult>>,
  errors: readonly { readonly message: string }[] = [],
  { retried = [], suites = {} }: Unusual = {},
): RanModule {
  return {
    project: { name: project },
    errors: () => errors,
    children: {
      allTests: () =>
        Object.entries(tests).map(([fullName, result]) => ({
          fullName,
          options: { mode: result.state === 'skipped' ? 'skip' : 'run' },
          result: () => result,
          diagnostic: () => ({ flaky: retried.includes(fullName) }),
        })),
      allSuites: () =>
        Object.entries(suites).map(([fullName, message]) => ({
          fullName,
          errors: () => [{ message }],
        })),
    },
  };
}

describe('reportOf', () => {
  it('keeps each project apart, with why each test failed, and leaves out a skipped test', () => {
    expect(
      reportOf(
        [
          ranIn('motion (chromium)', {
            'Toast > slides': { state: 'failed', errors: [{ message: 'expected 1 to be 2' }] },
            'Toast > fades': { state: 'passed' },
          }),
          ranIn('motion (webkit)', {
            'Toast > slides': { state: 'passed' },
            'Toast > fades': { state: 'skipped' },
          }),
        ],
        [],
      ),
    ).toEqual({
      results: [
        {
          project: 'motion (chromium)',
          test: 'Toast > slides',
          failed: true,
          messages: ['expected 1 to be 2'],
        },
        { project: 'motion (chromium)', test: 'Toast > fades', failed: false, messages: [] },
        { project: 'motion (webkit)', test: 'Toast > slides', failed: false, messages: [] },
      ],
      errors: [],
    });
  });

  it('counts a test that passed only on a retry as one that failed', () => {
    const tests = { slides: { state: 'passed', errors: [{ message: 'too late' }] } };
    expect(reportOf([ranIn('motion (webkit)', tests, [], { retried: ['slides'] })], [])).toEqual({
      results: [
        {
          project: 'motion (webkit)',
          test: 'slides',
          failed: true,
          messages: ['It passed only on a retry.', 'too late'],
        },
      ],
      errors: [],
    });
  });

  it("reports a describe's failed hook beside the tests that ran", () => {
    const tests = { 'Toast > slides': { state: 'passed' } };
    const suites = { Toast: 'afterAll broke' };
    expect(reportOf([ranIn('motion (webkit)', tests, [], { suites })], []).results).toEqual([
      { project: 'motion (webkit)', test: 'Toast > slides', failed: false, messages: [] },
      {
        project: 'motion (webkit)',
        test: '(outside any test)',
        failed: true,
        messages: ['Toast: afterAll broke'],
      },
    ]);
  });

  it("reports a file that didn't import under its project, and an unhandled error under the run", () => {
    expect(
      reportOf(
        [ranIn('motion (webkit)', {}, [{ message: 'Failed to import' }])],
        [{ message: 'Browser closed' }],
      ),
    ).toEqual({
      results: [
        {
          project: 'motion (webkit)',
          test: '(outside any test)',
          failed: true,
          messages: ['Failed to import'],
        },
      ],
      errors: ['Browser closed'],
    });
  });
});
