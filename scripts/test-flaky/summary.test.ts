import { describe, expect, it } from 'vitest';

import {
  OUTSIDE_ANY_TEST,
  type RunReport,
  hasFailure,
  highestRateLeftOpen,
  summarize,
  tally,
} from './summary.ts';

const chromium = 'motion (chromium)';
const webkit = 'motion (webkit)';

function passed(project: string, test: string) {
  return { project, test, failed: false, messages: [] };
}

function failed(project: string, test: string) {
  return { project, test, failed: true, messages: ['late'] };
}

function run(...results: RunReport['results']): RunReport {
  return { results, errors: [] };
}

/** `count` runs, each the same as `report`. */
function times(count: number, report: RunReport): readonly RunReport[] {
  return Array.from({ length: count }, () => report);
}

describe('hasFailure', () => {
  it('finds a failed test, and an error outside every test', () => {
    expect(hasFailure(run(passed(chromium, 'slides')))).toBe(false);
    expect(hasFailure(run(passed(chromium, 'slides'), failed(webkit, 'slides')))).toBe(true);
    expect(hasFailure({ results: [passed(chromium, 'slides')], errors: ['crashed'] })).toBe(true);
  });
});

describe('tally', () => {
  it('counts only the runs the test ran in, and only its own project', () => {
    const runs = [
      run(failed(chromium, 'slides'), passed(webkit, 'slides')),
      run(passed(chromium, 'slides')),
      run(passed(chromium, 'fades')),
      run(),
    ];
    expect(tally(runs, chromium, 'slides')).toEqual({ failed: 1, ran: 2 });
    expect(tally(runs, webkit, 'slides')).toEqual({ failed: 0, ran: 1 });
  });

  it('counts a failure outside any test out of every run of its project', () => {
    const runs = [run(failed(chromium, OUTSIDE_ANY_TEST)), run(passed(chromium, 'slides')), run()];
    expect(tally(runs, chromium, OUTSIDE_ANY_TEST)).toEqual({ failed: 1, ran: 2 });
  });
});

describe('highestRateLeftOpen', () => {
  // The one-sided 95% upper limits of 0 failures in n runs, as published Clopper-Pearson tables give.
  it.each([
    [1, 0.95],
    [5, 0.4507],
    [10, 0.2589],
    [30, 0.095],
  ])('after %i runs with no failure is %f', (runs, rate) => {
    expect(highestRateLeftOpen(runs)).toBeCloseTo(rate, 3);
  });
});

describe('summarize', () => {
  it('gives each project a row, each test that failed another, and says what no failure leaves open', () => {
    const passing = run(passed(chromium, 'slides'), passed(webkit, 'slides'));
    const failing = run(failed(chromium, 'slides'), passed(webkit, 'slides'));
    expect(
      summarize([
        { name: 'quiet', runs: times(5, passing) },
        { name: 'loaded', runs: [...times(8, passing), ...times(2, failing)] },
      ]),
    ).toEqual([
      '| Project | Test | Failed, quiet | Failed, loaded |',
      '| :-- | :-- | --: | --: |',
      '| motion (chromium) | (any test) | 0 of 5 (0%) | 2 of 10 (20%) |',
      '| motion (chromium) | slides | 0 of 5 (0%) | 2 of 10 (20%) |',
      '| motion (webkit) | (any test) | 0 of 5 (0%) | 0 of 10 (0%) |',
      '',
      "0 of 5 doesn't rule out a test that fails up to 45% of the time (95% confidence).",
      "0 of 10 doesn't rule out a test that fails up to 26% of the time (95% confidence).",
    ]);
  });

  it('counts a run once in (any test), however many of its tests failed', () => {
    const both = run(failed(chromium, 'slides'), failed(chromium, 'a | b'));
    expect(summarize([{ name: 'quiet', runs: [both] }])).toEqual([
      '| Project | Test | Failed, quiet |',
      '| :-- | :-- | --: |',
      '| motion (chromium) | (any test) | 1 of 1 (100%) |',
      String.raw`| motion (chromium) | a \| b | 1 of 1 (100%) |`,
      '| motion (chromium) | slides | 1 of 1 (100%) |',
      '',
    ]);
  });

  it("shows a run's own errors, and a project that didn't start, apart from a pass", () => {
    const crashed = { results: [], errors: ['no browser'] };
    expect(
      summarize([
        { name: 'quiet', runs: [run(passed(chromium, 'slides'))] },
        { name: 'loaded', runs: [crashed] },
      ]),
    ).toEqual([
      '| Project | Test | Failed, quiet | Failed, loaded |',
      '| :-- | :-- | --: | --: |',
      '| motion (chromium) | (any test) | 0 of 1 (0%) | not run |',
      '| (the whole run) | (outside any test) | 0 of 1 (0%) | 1 of 1 (100%) |',
      '',
      "0 of 1 doesn't rule out a test that fails up to 95% of the time (95% confidence).",
    ]);
  });
});
