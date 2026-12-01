import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { soakPlugins, soakSettings } from './configuration.ts';

const budget = { kind: 'budget', seconds: 2, seed: undefined } as const;

const failing: fc.IProperty<unknown> = fc.property(fc.integer({ min: 0, max: 10 }), (n) => {
  expect(n).toBeLessThan(5);
});
const passing: fc.IProperty<unknown> = fc.property(fc.integer(), () => {});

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
