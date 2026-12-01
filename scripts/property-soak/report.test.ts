import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { soakReport } from './report.ts';

const budget = { kind: 'budget', seconds: 2, seed: undefined } as const;

const failing: fc.IProperty<unknown> = fc.property(fc.integer({ min: 0, max: 10 }), (n) => {
  expect(n).toBeLessThan(5);
});
const passing: fc.IProperty<unknown> = fc.property(fc.integer(), () => {});

describe('soakReport', () => {
  it('says how many inputs passed in the budget', () => {
    const details = fc.check(passing, {
      numRuns: Number.POSITIVE_INFINITY,
      plugins: [fc.interruptAfterTimeLimit(50)],
    });

    expect(soakReport(budget, details)).toBe(
      `Soak passed: ${String(details.numRuns)} inputs in 2 s.`,
    );
  });

  it('says a property that sets its own numRuns was not soaked', () => {
    expect(soakReport(budget, fc.check(passing, { numRuns: 25 }))).toBe(
      'Not soaked: this property sets its own numRuns (25), which overrides the soak.',
    );
  });

  it("adds nothing to fast-check's report of a failure it shrank to the end", () => {
    expect(
      soakReport(budget, fc.check(failing, { numRuns: Number.POSITIVE_INFINITY })),
    ).toBeUndefined();
  });

  it('says how to finish shrinking, by path, when the time limit cut it short', () => {
    const checked = fc.check(failing, { numRuns: Number.POSITIVE_INFINITY, seed: 1 });
    const details: fc.RunDetails<unknown> = { ...checked, interrupted: true };

    expect(soakReport(budget, details)).toBe(
      `The time limit cut shrinking short. To finish it, run this test alone again, with Vitest's -t and --testTimeout=0, setting PROPERTY_SEED=1 PROPERTY_PATH=${String(checked.counterexamplePath)} and no PROPERTY_SOAK_SECONDS.`,
    );
  });

  it('says when no input passed within the budget, which leaves nothing to replay', () => {
    const skipping: fc.IProperty<unknown> = fc.property(fc.integer(), () => {
      fc.pre(false);
    });
    const details = fc.check(skipping, {
      numRuns: Number.POSITIVE_INFINITY,
      plugins: [fc.interruptAfterTimeLimit(50)],
    });

    expect(soakReport(budget, details)).toBe(
      'No input passed within the budget: every input was skipped, or one ran longer than the budget.',
    );
  });

  it.each([
    { kind: 'seed', seed: 1 },
    { kind: 'runs', seed: 1, runs: 5 },
    { kind: 'path', seed: 1, run: 4 },
  ] as const)('says nothing for a $kind replay, which fast-check reports itself', (soak) => {
    expect(soakReport(soak, fc.check(passing))).toBeUndefined();
  });
});
