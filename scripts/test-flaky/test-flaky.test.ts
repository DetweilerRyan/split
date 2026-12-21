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

  it('makes 10 tries of a named test in each run, unless told otherwise', () => {
    const name = 'Card > slides';
    expect(parseOptions([file, '--test', name]).test).toEqual({ name, tries: 10 });
    expect(parseOptions([file, `--test=${name}`, '--tries=3']).test).toEqual({ name, tries: 3 });
  });

  it.each([
    [[], 'Give one test file.'],
    [[file, file], 'Give one test file.'],
    [['app/Card.tsx'], `"app/Card.tsx" isn't a test file.`],
    [[file, '--loaded', 'ten'], '--loaded takes a whole number, not "ten".'],
    [[file, '--quiet=-1'], '--quiet takes a whole number, not "-1".'],
    [[file, '--quiet=0', '--loaded=0'], '--quiet 0 and --loaded 0 leave no runs to make.'],
    [[file, '--tries=3'], '--tries needs the --test to make them of.'],
    [[file, '--test='], '--test takes the name of a test.'],
    [[file, '--test=slides', '--tries=few'], '--tries takes a whole number, not "few".'],
    [[file, '--test=slides', '--tries=0'], '--tries 0 leaves no tries to make.'],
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
  tries: [
    {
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
  ],
} as const;

describe('describeRun', () => {
  it('says how the run went, then each failure and its message, without the stack', () => {
    expect(describeRun(failing, false)).toEqual([
      'loaded, origin/main, 2 of 3: failed, 57 s, load average 41.3',
      '  motion (webkit) › Card > slides\n  expected 1 to be 2\n  received 1',
      '  Browser closed',
    ]);
  });

  it("says how many of a named test's tries failed, and which each failure is from", () => {
    const [both] = failing.tries;
    const passed = { results: both.results.slice(0, 1), errors: [] };
    const tries = [passed, both, { results: [], errors: ['Page closed'] }, passed];
    expect(describeRun({ ...failing, tries }, true)).toEqual([
      'loaded, origin/main, 2 of 3: 2 of 4 tries failed, 57 s, load average 41.3',
      '  try 2: motion (webkit) › Card > slides\n  expected 1 to be 2\n  received 1',
      '  try 2: Browser closed',
      '  try 3: Page closed',
    ]);
  });

  it('says a run that failed nothing passed', () => {
    const tries = [{ results: [], errors: [] }];
    expect(describeRun({ ...failing, source: 'here', loaded: false, tries }, false)).toEqual([
      'quiet, 2 of 3: passed, 57 s, load average 41.3',
    ]);
  });
});

describe('summaryOf', () => {
  it('gives each condition a column of its own', () => {
    const passing = {
      ...failing,
      tries: [{ results: failing.tries[0].results.slice(0, 1), errors: [] }],
    };
    expect(
      summaryOf(
        [{ ...passing, source: 'here' }, passing, { ...passing, source: 'here' }],
        undefined,
      ).slice(0, 3),
    ).toEqual([
      '| Project | Test | Failed, loaded | Failed, loaded, origin/main |',
      '| :-- | :-- | --: | --: |',
      '| motion (chromium) | (any test) | 0 of 2 (0%) | 0 of 1 (0%) |',
    ]);
  });

  it('gives a named test one row a project, under the whole name each checkout ran it by', () => {
    function ranAs(test: string, failed: boolean) {
      return {
        results: [{ project: 'motion (chromium)', test, failed, messages: [] }],
        errors: [],
      };
    }
    const here = {
      ...failing,
      source: 'here' as const,
      tries: [ranAs('Card > inner > opens', false)],
    };
    const main = { ...failing, tries: [ranAs('Card > opens', true)] };
    expect(summaryOf([here, main], 'opens')).toEqual([
      'This checkout ran "opens" as "Card > inner > opens".',
      'origin/main ran "opens" as "Card > opens".',
      '',
      '| Project | Test | Tries failed, loaded | Tries failed, loaded, origin/main |',
      '| :-- | :-- | --: | --: |',
      '| motion (chromium) | opens | 0 of 1 (0.0%) | 1 of 1 (100.0%), in 1 of 1 runs |',
      '',
      "0 of 1 tries doesn't rule out a test that fails up to 95.0% of the time (95% confidence), " +
        "if each try fails or passes on its own. If a run's tries fail together, 0 of 1 runs " +
        "doesn't rule out one that fails in up to 95% of runs.",
    ]);
  });
});
