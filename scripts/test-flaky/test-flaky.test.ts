import { describe, expect, it } from 'vitest';

import { describeRun, parseOptions, summaryOf } from './test-flaky.ts';

const file = 'app/Card.motion.browser.test.tsx';

describe('parseOptions', () => {
  it('makes 5 quiet and 10 loaded runs, in every project that takes the file, unless told otherwise', () => {
    expect(parseOptions([file])).toEqual({
      file,
      quiet: 5,
      loaded: 10,
      projects: [],
      compareMain: false,
    });
  });

  it('reads each option', () => {
    const args = ['--quiet', '0', '--loaded=3', '--project', 'motion (webkit)', '--compare-main'];
    expect(parseOptions([...args, '--project=motion (chromium)', file])).toEqual({
      file,
      quiet: 0,
      loaded: 3,
      projects: ['motion (webkit)', 'motion (chromium)'],
      compareMain: true,
    });
  });

  it.each([
    [[], 'Give one test file.'],
    [[file, file], 'Give one test file.'],
    [['app/Card.tsx'], `"app/Card.tsx" isn't a test file.`],
    [[file, '--loaded', 'ten'], '--loaded takes a whole number, not "ten".'],
    [[file, '--quiet=-1'], '--quiet takes a whole number, not "-1".'],
    [[file, '--quiet=0', '--loaded=0'], '--quiet 0 and --loaded 0 leave no runs to make.'],
  ])('refuses %j', (args, message) => {
    expect(() => parseOptions(args)).toThrow(new Error(message));
  });
});

const failing = {
  source: 'main',
  loaded: true,
  number: 2,
  of: 3,
  loadAverage: 41.26,
  seconds: 56.7,
  report: {
    results: [
      { project: 'motion (chromium)', test: 'Card > fades', failed: false, messages: [] },
      {
        project: 'motion (webkit)',
        test: 'Card > slides',
        failed: true,
        messages: ['expected 1 to be 2\nreceived 1\n    at Card.tsx:3:1\n    at run.ts:1:1'],
      },
    ],
    errors: ['Browser closed'],
  },
} as const;

describe('describeRun', () => {
  it('says how the run went, then each failure and its message, without the stack', () => {
    expect(describeRun(failing)).toEqual([
      'loaded, origin/main, 2 of 3: failed, 57 s, load average 41.3',
      '  motion (webkit) › Card > slides\n  expected 1 to be 2\n  received 1',
      '  Browser closed',
    ]);
  });

  it('says a run that failed nothing passed', () => {
    const report = { results: [], errors: [] };
    expect(describeRun({ ...failing, source: 'here', loaded: false, report })).toEqual([
      'quiet, 2 of 3: passed, 57 s, load average 41.3',
    ]);
  });
});

describe('summaryOf', () => {
  it('gives each condition a column of its own', () => {
    const passing = {
      ...failing,
      report: { results: failing.report.results.slice(0, 1), errors: [] },
    };
    expect(
      summaryOf([{ ...passing, source: 'here' }, passing, { ...passing, source: 'here' }]).slice(
        0,
        3,
      ),
    ).toEqual([
      '| Project | Test | Failed, loaded | Failed, loaded, origin/main |',
      '| :-- | :-- | --: | --: |',
      '| motion (chromium) | (any test) | 0 of 2 (0%) | 0 of 1 (0%) |',
    ]);
  });
});
