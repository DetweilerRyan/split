// The runs test-flaky.ts makes: which, in what order, and each one's load started and stopped.

import type { RunReport } from './summary.ts';

/** Where a run's code comes from: this checkout, or `origin/main`. */
export type Source = 'here' | 'main';

/** A run to make, the `number`th `of` those under its condition. */
export type PlannedRun = {
  readonly source: Source;
  readonly loaded: boolean;
  readonly number: number;
  readonly of: number;
};

/** A run that was made. */
export type MadeRun = PlannedRun & {
  readonly report: RunReport;
  /** The machine's load average over the last minute, as the run ended. */
  readonly loadAverage: number;
  readonly seconds: number;
};

/**
 * The runs to make: the quiet ones, then the loaded ones. The sources take turns, and turns at going
 * first, so a machine that gets busier or quieter over time changes them alike.
 */
export function plan(
  counts: { readonly quiet: number; readonly loaded: number },
  sources: readonly Source[],
): readonly PlannedRun[] {
  return [false, true].flatMap((loaded) => {
    const of = loaded ? counts.loaded : counts.quiet;
    return Array.from({ length: of }, (_, index) =>
      (index % 2 === 0 ? sources : sources.toReversed()).map((source) => ({
        source,
        loaded,
        number: index + 1,
        of,
      })),
    ).flat();
  });
}

/** The load a loaded run has beside it. */
export type Load = {
  readonly hasEnded: () => boolean;
  readonly output: () => string;
  readonly stop: () => Promise<void>;
};

export type MeasureDeps = {
  readonly startLoad: () => Load;
  /** Waits until the load has reached its full weight. Rejects when interrupted. */
  readonly loadSettles: () => Promise<void>;
  /** Runs the test file once. When interrupted, ends the run and settles. */
  readonly runTests: (source: Source) => Promise<RunReport>;
  /** Throws once someone has interrupted the program. */
  readonly throwIfInterrupted: () => void;
  readonly loadAverage: () => number;
  /** The time in milliseconds, from any start. */
  readonly now: () => number;
  /** Called with each run as it's made. */
  readonly onRun: (run: MadeRun) => void;
};

/**
 * Makes the planned runs, one at a time. However it ends, a run's load has stopped first. Rejects
 * when interrupted, when the load stops during a run, and when the first run runs no test.
 */
export async function measure(runs: readonly PlannedRun[], deps: MeasureDeps): Promise<void> {
  let ranTests = false;
  for (const run of runs) {
    deps.throwIfInterrupted();
    const load = run.loaded ? deps.startLoad() : undefined;
    try {
      if (load !== undefined) await deps.loadSettles();
      const started = deps.now();
      const report = await deps.runTests(run.source);
      const seconds = (deps.now() - started) / 1000;
      deps.throwIfInterrupted();
      if (load?.hasEnded() === true) {
        throw new Error(
          `stress-ng stopped before the run did, so the run doesn't count:\n${load.output()}`,
        );
      }
      ranTests ||= report.results.length > 0;
      if (!ranTests) throw new Error(`The run ran no test:\n${report.errors.join('\n')}`);
      deps.onRun({ ...run, report, loadAverage: deps.loadAverage(), seconds });
    } finally {
      await load?.stop();
    }
  }
}
