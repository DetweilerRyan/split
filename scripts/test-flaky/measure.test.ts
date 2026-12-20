import { describe, expect, it } from 'vitest';

import { type MadeRun, type MeasureDeps, measure, plan } from './measure.ts';
import type { TryReport } from './summary.ts';

describe('plan', () => {
  it('makes the quiet runs first, then the loaded ones', () => {
    expect(plan({ quiet: 2, loaded: 1 }, ['here'])).toEqual([
      { source: 'here', loaded: false, number: 1, of: 2 },
      { source: 'here', loaded: false, number: 2, of: 2 },
      { source: 'here', loaded: true, number: 1, of: 1 },
    ]);
  });

  it('takes turns between this checkout and origin/main, and at which goes first', () => {
    const order = plan({ quiet: 1, loaded: 2 }, ['here', 'main']);
    expect(order.map(({ source, loaded, number }) => [source, loaded, number])).toEqual([
      ['here', false, 1],
      ['main', false, 1],
      ['here', true, 1],
      ['main', true, 1],
      ['main', true, 2],
      ['here', true, 2],
    ]);
  });
});

const passing: TryReport = {
  results: [{ project: 'motion (webkit)', test: 'slides', failed: false, messages: [] }],
  errors: [],
};
const nothingRan: TryReport = { results: [], errors: ['No test files found'] };

/**
 * Fake programs that note what happens, in order. The test file's runs give `reports` in turn, each
 * as a run's only try, and those on `main` give none when the test is `missingOnMain`. The
 * load ends during a run when `loadEndsEarly`, and someone interrupts during `interruptedDuring`.
 */
function fakes({
  reports = [],
  missingOnMain = false,
  loadEndsEarly = false,
  interruptedDuring,
}: {
  readonly reports?: readonly TryReport[];
  readonly missingOnMain?: boolean;
  readonly loadEndsEarly?: boolean;
  readonly interruptedDuring?: 'settling' | 'running';
}) {
  const events: string[] = [];
  const made: MadeRun[] = [];
  let running = 0;
  let interrupted = false;
  let time = 0;
  function throwIfInterrupted() {
    if (interrupted) throw new Error('interrupted');
  }
  const deps: MeasureDeps = {
    startLoad() {
      events.push('load starts');
      return {
        hasEnded: () => loadEndsEarly,
        output: () => 'no space left',
        async stop() {
          await Promise.resolve();
          events.push('load stops');
        },
      };
    },
    async loadSettles() {
      await Promise.resolve();
      events.push('load settles');
      interrupted = interruptedDuring === 'settling';
      throwIfInterrupted();
    },
    async runTests(source) {
      await Promise.resolve();
      events.push(`tests run ${source}`);
      interrupted = interruptedDuring === 'running';
      time += 2500;
      running += 1;
      if (missingOnMain && source === 'main') return undefined;
      return [reports[running - 1] ?? passing];
    },
    throwIfInterrupted,
    loadAverage: () => 41.5,
    now: () => time,
    onRun: (run) => made.push(run),
  };
  return { deps, events, made };
}

describe('measure', () => {
  it('runs the quiet runs with no load, and starts and stops a load around each loaded one', async () => {
    const { deps, events, made } = fakes({});
    await measure(plan({ quiet: 1, loaded: 2 }, ['here']), deps);
    expect(events).toEqual([
      'tests run here',
      'load starts',
      'load settles',
      'tests run here',
      'load stops',
      'load starts',
      'load settles',
      'tests run here',
      'load stops',
    ]);
    expect(made[2]).toEqual({
      source: 'here',
      loaded: true,
      number: 2,
      of: 2,
      tries: [passing],
      loadAverage: 41.5,
      seconds: 2.5,
    });
  });

  it("refuses a run whose load stopped before it did, since it wasn't under load", async () => {
    const { deps, events, made } = fakes({ loadEndsEarly: true });
    await expect(measure(plan({ quiet: 0, loaded: 2 }, ['here']), deps)).rejects.toThrow(
      new Error("stress-ng stopped before the run did, so the run doesn't count:\nno space left"),
    );
    expect(events).toEqual(['load starts', 'load settles', 'tests run here', 'load stops']);
    expect(made).toEqual([]);
  });

  it('stops at the first run when it runs no test, saying why', async () => {
    const { deps, events } = fakes({ reports: [nothingRan] });
    await expect(measure(plan({ quiet: 5, loaded: 0 }, ['here']), deps)).rejects.toThrow(
      new Error('The run ran no test:\nNo test files found'),
    );
    expect(events).toEqual(['tests run here']);
  });

  it('keeps a later run that runs no test, as a browser that fails to start gives', async () => {
    const { deps, made } = fakes({ reports: [passing, nothingRan] });
    await measure(plan({ quiet: 3, loaded: 0 }, ['here']), deps);
    expect(made.map(({ tries }) => tries)).toEqual([[passing], [nothingRan], [passing]]);
  });

  it('makes no more runs of origin/main once it has no such test, and keeps none', async () => {
    const { deps, events, made } = fakes({ missingOnMain: true });
    await measure(plan({ quiet: 2, loaded: 1 }, ['here', 'main']), deps);
    expect(events).toEqual([
      'tests run here',
      'tests run main',
      'tests run here',
      'load starts',
      'load settles',
      'tests run here',
      'load stops',
    ]);
    expect(made.map(({ source, loaded }) => [source, loaded])).toEqual([
      ['here', false],
      ['here', false],
      ['here', true],
    ]);
  });

  it.each([
    ['settling', ['load starts', 'load settles', 'load stops']],
    ['running', ['load starts', 'load settles', 'tests run here', 'load stops']],
  ] as const)(
    'when interrupted while %s, stops the load and keeps no half-made run',
    async (interruptedDuring, expected) => {
      const { deps, events, made } = fakes({ interruptedDuring });
      await expect(measure(plan({ quiet: 0, loaded: 2 }, ['here']), deps)).rejects.toThrow(
        new Error('interrupted'),
      );
      expect(events).toEqual(expected);
      expect(made).toEqual([]);
    },
  );
});
