import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { type TestResult, tally } from './summary.ts';

const project = 'motion (chromium)';

/** What `test` did in one run: nothing when it was skipped. */
function did(test: string, outcome: 'passed' | 'failed' | 'skipped'): readonly TestResult[] {
  if (outcome === 'skipped') return [];
  return [{ project, test, failed: outcome === 'failed', messages: [] }];
}

/** How many runs the test passed, failed and was skipped in. */
const outcomes = fc.record({
  passed: fc.nat({ max: 8 }),
  failed: fc.nat({ max: 8 }),
  skipped: fc.nat({ max: 8 }),
});

/** What else a run held: another test in the project, and the same test in another project. */
const nearby = fc.record({
  otherTest: fc.constantFrom('passed', 'failed', 'skipped'),
  otherProject: fc.constantFrom('passed', 'failed', 'skipped'),
  errors: fc.array(fc.string(), { maxLength: 1 }),
});

describe('tally', () => {
  it("counts a test's own failures and runs, whatever their order and whatever else ran", () => {
    fc.assert(
      fc.property(
        outcomes.chain((counts) => {
          const each = [
            ...Array.from({ length: counts.passed }, () => 'passed' as const),
            ...Array.from({ length: counts.failed }, () => 'failed' as const),
            ...Array.from({ length: counts.skipped }, () => 'skipped' as const),
          ];
          return fc.record({
            counts: fc.constant(counts),
            order: fc.shuffledSubarray(each, { minLength: each.length }),
            beside: fc.array(nearby, { minLength: each.length, maxLength: each.length }),
          });
        }),
        ({ counts, order, beside }) => {
          const runs = beside.map(({ otherTest, otherProject, errors }, index) => ({
            results: [
              ...did('fades', otherTest),
              ...did('slides', order[index] ?? 'skipped'),
              ...did('slides', otherProject).map((result) => ({
                ...result,
                project: 'motion (webkit)',
              })),
            ],
            errors,
          }));
          expect(tally(runs, project, 'slides')).toEqual({
            failed: counts.failed,
            ran: counts.passed + counts.failed,
          });
        },
      ),
    );
  });
});
