import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { soakPlugins, soakSettings } from './configuration.ts';
import { readSoak } from './variables.ts';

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
