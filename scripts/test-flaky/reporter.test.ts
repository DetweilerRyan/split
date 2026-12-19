import { describe, expect, it } from 'vitest';

import { type RanModule, type RanResult, reportOf } from './reporter.ts';

function ranIn(
  project: string,
  tests: Readonly<Record<string, RanResult>>,
  errors: readonly { readonly message: string }[] = [],
): RanModule {
  return {
    project: { name: project },
    errors: () => errors,
    children: {
      allTests: () =>
        Object.entries(tests).map(([fullName, result]) => ({ fullName, result: () => result })),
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
