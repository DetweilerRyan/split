import { describe, expect, it } from 'vitest';

import {
  OUTSIDE_ANY_TEST,
  type TryReport,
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

function run(...results: TryReport['results']): TryReport {
  return { results, errors: [] };
}

/** `count` runs of the whole file, each the same as `report`. */
function times(count: number, report: TryReport): readonly (readonly TryReport[])[] {
  return Array.from({ length: count }, () => [report]);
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
      summarize(
        [
          { name: 'quiet', runs: times(5, passing) },
          { name: 'loaded', runs: [...times(8, passing), ...times(2, failing)] },
        ],
        false,
      ),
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
    expect(summarize([{ name: 'quiet', runs: [[both]] }], false)).toEqual([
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
      summarize(
        [
          { name: 'quiet', runs: [[run(passed(chromium, 'slides'))]] },
          { name: 'loaded', runs: [[crashed]] },
        ],
        false,
      ),
    ).toEqual([
      '| Project | Test | Failed, quiet | Failed, loaded |',
      '| :-- | :-- | --: | --: |',
      '| motion (chromium) | (any test) | 0 of 1 (0%) | not run |',
      '| (the whole run) | (outside any test) | 0 of 1 (0%) | 1 of 1 (100%) |',
      '',
      "0 of 1 doesn't rule out a test that fails up to 95% of the time (95% confidence).",
    ]);
  });

  describe('of one test', () => {
    const passing = run(passed(chromium, 'slides'));
    const failing = run(failed(chromium, 'slides'));

    it('counts its failed tries, and the runs they fell in', () => {
      const tries = Array.from({ length: 97 }, () => passing);
      const runs = [tries, [failing, failing, passing], [passing], [failing]];
      expect(summarize([{ name: 'loaded', runs }], true)).toEqual([
        '| Project | Test | Tries failed, loaded |',
        '| :-- | :-- | --: |',
        '| motion (chromium) | (any test) | 3 of 102 (2.9%), in 2 of 4 runs |',
        '| motion (chromium) | slides | 3 of 102 (2.9%), in 2 of 4 runs |',
        '',
      ]);
    });

    it("gives a test that never failed a row, and what that leaves open if a run's tries aren't independent", () => {
      const runs = Array.from({ length: 10 }, () => [passing, passing, passing]);
      expect(summarize([{ name: 'loaded', runs }], true)).toEqual([
        '| Project | Test | Tries failed, loaded |',
        '| :-- | :-- | --: |',
        '| motion (chromium) | (any test) | 0 of 30 (0.0%) |',
        '| motion (chromium) | slides | 0 of 30 (0.0%) |',
        '',
        "0 of 30 tries doesn't rule out a test that fails up to 9.5% of the time (95% confidence), " +
          "if each try fails or passes on its own. If a run's tries fail together, 0 of 10 runs " +
          "doesn't rule out one that fails in up to 26% of runs.",
      ]);
    });

    it('leaves nothing open in a column with a failure, in another project as in the run', () => {
      const both = run(passed(chromium, 'slides'), passed(webkit, 'slides'));
      const runs = [
        Array.from({ length: 19 }, () => both),
        [run(passed(chromium, 'slides'), failed(webkit, 'slides'))],
      ];
      const crashed = { results: [], errors: ['Vitest ended with status null after 1 of 2 tries'] };
      expect(
        summarize(
          [
            { name: 'quiet', runs },
            { name: 'loaded', runs: [[run(passed(chromium, 'slides')), crashed]] },
          ],
          true,
        ),
      ).toEqual([
        '| Project | Test | Tries failed, quiet | Tries failed, loaded |',
        '| :-- | :-- | --: | --: |',
        '| motion (chromium) | (any test) | 0 of 20 (0.0%) | 1 of 2 (50.0%), in 1 of 1 runs |',
        '| motion (chromium) | slides | 0 of 20 (0.0%) | 1 of 2 (50.0%), in 1 of 1 runs |',
        '| motion (webkit) | (any test) | 1 of 20 (5.0%), in 1 of 2 runs | 1 of 1 (100.0%), in 1 of 1 runs |',
        '| motion (webkit) | slides | 1 of 20 (5.0%), in 1 of 2 runs | 1 of 1 (100.0%), in 1 of 1 runs |',
        '| (the whole run) | (outside any test) | 0 of 20 (0.0%) | 1 of 2 (50.0%), in 1 of 1 runs |',
        '',
      ]);
    });
  });
});
