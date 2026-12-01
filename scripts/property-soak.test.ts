import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { readSoak, soakPlugins, soakReport, soakSettings } from './property-soak.ts';

const budget = { kind: 'budget', seconds: 2, seed: undefined } as const;

const failing: fc.IProperty<unknown> = fc.property(fc.integer({ min: 0, max: 10 }), (n) => {
  expect(n).toBeLessThan(5);
});
const passing: fc.IProperty<unknown> = fc.property(fc.integer(), () => {});

describe('readSoak', () => {
  it('returns nothing when no soak variable is set, so a normal run is untouched', () => {
    expect(readSoak({})).toBeUndefined();
    expect(
      readSoak({
        PROPERTY_SOAK_SECONDS: '',
        PROPERTY_SEED: '',
        PROPERTY_RUNS: '',
        PROPERTY_PATH: '',
      }),
    ).toBeUndefined();
  });

  it('reads a time budget in seconds, and a seed to soak from', () => {
    expect(readSoak({ PROPERTY_SOAK_SECONDS: '120', PROPERTY_SEED: '-42' })).toStrictEqual({
      kind: 'budget',
      seconds: 120,
      seed: -42,
    });
  });

  it('reads a seed alone', () => {
    expect(readSoak({ PROPERTY_SEED: '-42' })).toStrictEqual({ kind: 'seed', seed: -42 });
  });

  it('reads a seed and the count of runs that reached its failure', () => {
    expect(readSoak({ PROPERTY_SEED: '-42', PROPERTY_RUNS: '359' })).toStrictEqual({
      kind: 'runs',
      seed: -42,
      runs: 359,
    });
  });

  it.each([
    ['48435:3:1', 48_435],
    ['7', 7],
    ['0:0', 0],
  ])('reads the failing run from a seed and the path "%s"', (path, run) => {
    expect(readSoak({ PROPERTY_SEED: '-42', PROPERTY_PATH: path })).toStrictEqual({
      kind: 'path',
      seed: -42,
      run,
    });
  });

  it.each(['2m', '1.5', ' 120', 'ten'])(
    'refuses a budget of "%s", which is not a whole number',
    (value) => {
      expect(() => readSoak({ PROPERTY_SOAK_SECONDS: value })).toThrow(
        `PROPERTY_SOAK_SECONDS must be a whole number, not "${value}".`,
      );
    },
  );

  it.each(['-1', '1:', ':1', '1::2', '1:-2', '1,2', ' 1'])(
    'refuses a path of "%s", which is not one from a failure report',
    (value) => {
      expect(() => readSoak({ PROPERTY_SEED: '1', PROPERTY_PATH: value })).toThrow(
        `PROPERTY_PATH must be the path from a failure report, such as "48435:3:1", not "${value}".`,
      );
    },
  );

  it.each([
    ['PROPERTY_SOAK_SECONDS', '0'],
    ['PROPERTY_SOAK_SECONDS', '-5'],
    ['PROPERTY_RUNS', '0'],
  ])('refuses %s of %s', (name, value) => {
    expect(() => readSoak({ PROPERTY_SEED: '1', [name]: value })).toThrow(
      `${name} must be more than 0, not ${value}.`,
    );
  });

  it.each(['PROPERTY_RUNS', 'PROPERTY_PATH'])('refuses %s without its seed', (name) => {
    expect(() => readSoak({ [name]: '359' })).toThrow(
      `${name} replays a failure only with the PROPERTY_SEED it came from.`,
    );
  });

  it.each(['PROPERTY_RUNS', 'PROPERTY_PATH'])('refuses %s with a time budget', (name) => {
    expect(() =>
      readSoak({ PROPERTY_SOAK_SECONDS: '120', PROPERTY_SEED: '1', [name]: '359' }),
    ).toThrow(`${name} replays a failure, so leave out PROPERTY_SOAK_SECONDS.`);
  });

  it('refuses a path with a count of runs, since each replays the failure', () => {
    expect(() =>
      readSoak({ PROPERTY_SEED: '1', PROPERTY_RUNS: '359', PROPERTY_PATH: '358:2' }),
    ).toThrow(
      'PROPERTY_PATH and PROPERTY_RUNS each replay a failure, so give one: PROPERTY_PATH is faster.',
    );
  });
});

describe('soakSettings', () => {
  it('runs with no limit but the clock under a time budget', () => {
    expect(soakSettings(budget)).toStrictEqual({ numRuns: Number.POSITIVE_INFINITY });
  });

  it('soaks from a seed under a time budget', () => {
    expect(soakSettings({ kind: 'budget', seconds: 2, seed: 9 })).toStrictEqual({
      seed: 9,
      numRuns: Number.POSITIVE_INFINITY,
    });
  });

  it('replays the seed for the count of runs that reached the failure', () => {
    expect(soakSettings({ kind: 'runs', seed: 9, runs: 359 })).toStrictEqual({
      seed: 9,
      numRuns: 359,
    });
  });

  it('replays the seed for just enough runs to reach the failing run of a path', () => {
    expect(soakSettings({ kind: 'path', seed: 9, run: 358 })).toStrictEqual({
      seed: 9,
      numRuns: 359,
    });
  });

  it('replays a seed alone with the count the test runs anyway', () => {
    expect(soakSettings({ kind: 'seed', seed: 9 })).toStrictEqual({ seed: 9 });
  });
});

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

describe('soakPlugins', () => {
  it.each([
    { kind: 'seed', seed: 1 },
    { kind: 'runs', seed: 1, runs: 5 },
  ] as const)('installs nothing for a $kind replay', (soak) => {
    expect(soakPlugins(soak, () => {})).toStrictEqual([]);
  });

  it('stops a run at the time limit and logs its count', () => {
    const lines: string[] = [];
    const plugins = soakPlugins({ kind: 'budget', seconds: 1, seed: undefined }, (line) => {
      lines.push(line);
    });

    fc.assert(passing, { numRuns: Number.POSITIVE_INFINITY, plugins: [...plugins] });

    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/^Soak passed: \d+ inputs in 1 s\.$/);
  });

  it("leaves a failure to fast-check's own report", () => {
    const plugins = soakPlugins(budget, () => {});

    expect(() => {
      fc.assert(failing, { numRuns: Number.POSITIVE_INFINITY, plugins: [...plugins] });
    }).toThrow('Counterexample: [5]');
  });

  it('logs for an async property too', async () => {
    const lines: string[] = [];
    const plugins = soakPlugins({ kind: 'budget', seconds: 1, seed: undefined }, (line) => {
      lines.push(line);
    });

    await fc.assert(
      fc.asyncProperty(fc.integer(), async () => {}),
      { numRuns: Number.POSITIVE_INFINITY, plugins: [...plugins] },
    );

    expect(lines[0]).toMatch(/^Soak passed: \d+ inputs in 1 s\.$/);
  });
});

describe('replaying by path', () => {
  // Fails on one input in 500, after some inputs `fc.pre` skips, with an example before them all,
  // so the failing run's index counts the example and the skips. It counts the predicate's runs.
  function rare() {
    let calls = 0;
    const property = fc.property(fc.integer({ min: 0, max: 1_000_000 }), (n) => {
      calls += 1;
      fc.pre(n % 7 !== 3);
      expect(n % 500).not.toBe(17);
    });
    return { property, calls: () => calls };
  }

  const settings = { seed: 5, numRuns: Number.POSITIVE_INFINITY, examples: [[1]] };

  it("reaches the failure that fast-check's own replay by path reaches, without running the inputs before it", () => {
    const original = rare();
    const soaked = fc.check(original.property, settings);
    const path = soaked.counterexamplePath ?? '';
    const run = Number(path.split(':')[0]);
    const native = fc.check(rare().property, { ...settings, path });
    const soak = readSoak({ PROPERTY_SEED: '5', PROPERTY_PATH: path });
    if (soak === undefined) throw new Error('readSoak read no replay.');
    const replay = rare();
    const lines: string[] = [];

    const replayed = fc.check(replay.property, {
      ...settings,
      ...soakSettings(soak),
      plugins: [
        ...soakPlugins(soak, (line) => {
          lines.push(line);
        }),
      ],
    });

    expect(lines).toStrictEqual([]);
    expect(soaked.numSkips).toBeGreaterThan(0);
    expect(run).toBeGreaterThan(100);
    expect(replayed.counterexample).toStrictEqual(native.counterexample);
    expect(replayed.counterexample).toStrictEqual(soaked.counterexample);
    expect(replay.calls()).toBe(original.calls() - run);
  });

  // Fails on one input in 100, a step after an await.
  function failsAtTen() {
    let calls = 0;
    const property = fc.asyncProperty(fc.integer({ min: 0, max: 1000 }), async (n) => {
      calls += 1;
      await Promise.resolve();
      expect(n % 100).not.toBe(10);
    });
    return { property, calls: () => calls };
  }

  it('skips to the failing run of an async property too', async () => {
    const original = failsAtTen();
    const soaked = await fc.check(original.property, {
      seed: 3,
      numRuns: Number.POSITIVE_INFINITY,
    });
    const path = soaked.counterexamplePath ?? '';
    const run = Number(path.split(':')[0]);
    const soak = readSoak({ PROPERTY_SEED: '3', PROPERTY_PATH: path });
    if (soak === undefined) throw new Error('readSoak read no replay.');
    const replay = failsAtTen();

    const replayed = await fc.check(replay.property, {
      ...soakSettings(soak),
      plugins: [...soakPlugins(soak, () => {})],
    });

    expect(run).toBeGreaterThan(0);
    expect(replayed.counterexample).toStrictEqual(soaked.counterexample);
    expect(replay.calls()).toBe(original.calls() - run);
  });

  it('says so when a property that sets its own numRuns ends before the failing run', () => {
    // Skips half its inputs and sets its own 50 runs, so from seed 11 it fails at input 72, after
    // 40 skips. The replay passes each input before 72, and the property's 50 runs end first.
    const halfSkipped = fc.property(fc.integer({ min: 0, max: 999 }), (n) => {
      fc.pre(n % 2 === 0);
      expect(n % 100).not.toBe(42);
    });
    const failure = fc.check(halfSkipped, { seed: 11, numRuns: 50 });
    const path = failure.counterexamplePath ?? '';
    const run = Number(path.split(':')[0]);
    const soak = readSoak({ PROPERTY_SEED: '11', PROPERTY_PATH: path });
    if (soak === undefined) throw new Error('readSoak read no replay.');
    const lines: string[] = [];

    const replayed = fc.check(halfSkipped, {
      ...soakSettings(soak),
      numRuns: 50,
      plugins: [
        ...soakPlugins(soak, (line) => {
          lines.push(line);
        }),
      ],
    });

    expect(failure.failed).toBe(true);
    expect(run).toBeGreaterThan(50);
    expect(fc.check(halfSkipped, { seed: 11, numRuns: 50, path }).failed).toBe(true);
    expect(replayed.failed).toBe(false);
    expect(lines).toStrictEqual([
      `Not replayed: this property passed 50 inputs without failing at input ${String(run)} of PROPERTY_PATH. Check that -t names the test that failed, and that the test sets no numRuns of its own. Otherwise replay with PROPERTY_RUNS.`,
    ]);
  });
});
