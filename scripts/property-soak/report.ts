// What a soak logs about each property it finishes, and the plugin that logs it. How to use the
// soak is in README.md beside this file; why it works as it does is in README.meta.md.
// Node runs this as TypeScript by stripping the types, so use only syntax that erases: no enums,
// namespaces or parameter properties.

import type fc from 'fast-check';

import { SOAK_VARIABLES, type Soak } from './variables.ts';

/**
 * What a soak says about a finished property, or nothing. On a failure fast-check reports the
 * counterexample itself; this adds how to finish shrinking when the time limit cut it short.
 */
export function soakReport(soak: Soak, details: fc.RunDetails<unknown>): string | undefined {
  if (soak.kind !== 'budget') {
    return undefined;
  }
  const configured = details.runConfiguration.numRuns;
  if (configured !== undefined && Number.isFinite(configured)) {
    return `Not soaked: this property sets its own numRuns (${String(configured)}), which overrides the soak.`;
  }
  if (!details.failed) {
    return `Soak passed: ${String(details.numRuns)} inputs in ${String(soak.seconds)} s.`;
  }
  if (!details.interrupted) {
    return undefined;
  }
  if (details.counterexamplePath === null) {
    return 'No input passed within the budget: every input was skipped, or one ran longer than the budget.';
  }
  return `The time limit cut shrinking short. To finish it, run this test alone again, with Vitest's -t and --testTimeout=0, setting ${SOAK_VARIABLES.seed}=${String(details.seed)} ${SOAK_VARIABLES.path}=${details.counterexamplePath} and no ${SOAK_VARIABLES.seconds}.`;
}

/** A plugin that logs `soakReport` for each property a soak finishes. It never throws. */
export function reportPlugin(soak: Soak, log: (line: string) => void): fc.Plugin<unknown> {
  return () => ({
    onAllRunsComplete: (details) => {
      const line = soakReport(soak, details);
      if (line !== undefined) {
        log(line);
      }
    },
  });
}
