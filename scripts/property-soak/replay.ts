// The plugin that replays a failure by its path, skipping to the failing input. How to use the
// soak is in README.md beside this file; why it works as it does is in README.meta.md.
// Node runs this as TypeScript by stripping the types, so use only syntax that erases: no enums,
// namespaces or parameter properties.

import type fc from 'fast-check';

import { SOAK_VARIABLES } from './variables.ts';

/**
 * A plugin that passes each run before the failing one without running the predicate, so a replay
 * reaches the failure at once. fast-check still generates each earlier input, which depends only
 * on the seed and the run's index. It counts predicate runs, not generated inputs, so that
 * `examples` and inputs `fc.pre` skips count, as they do in a path's index. The failing run and
 * its shrinks run as usual. It logs when the property passes, since a replay that misses the
 * failure would otherwise pass silently. It never throws.
 */
export function skipToPlugin(run: number, log: (line: string) => void): fc.Plugin<unknown> {
  return () => {
    let runs = 0;
    return {
      decorateRun: (nestedRun) => (value) => {
        runs += 1;
        return runs <= run ? null : nestedRun(value);
      },
      onAllRunsComplete: (details) => {
        if (!details.failed) {
          log(replayMissed(run, details.numRuns));
        }
      },
    };
  };
}

/** What a replay by path says when the property passed instead of failing. */
function replayMissed(run: number, numRuns: number): string {
  return `Not replayed: this property passed ${String(numRuns)} inputs without failing at input ${String(run)} of ${SOAK_VARIABLES.path}. Check that -t names the test that failed, and that the test sets no numRuns of its own. Otherwise replay with ${SOAK_VARIABLES.runs}.`;
}
