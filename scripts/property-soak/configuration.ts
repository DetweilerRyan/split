// The global settings and plugins property-soak.setup.ts applies for a `Soak`. How to use the
// soak is in README.md beside this file; why it works as it does is in README.meta.md.
// Node runs this as TypeScript by stripping the types, so use only syntax that erases: no enums,
// namespaces or parameter properties.

import fc from 'fast-check';

import { skipToPlugin } from './replay.ts';
import { reportPlugin } from './report.ts';
import type { Soak } from './variables.ts';

/**
 * The global settings a soak runs with: the seed when one is given, and no limit on runs for a
 * time budget, the count to replay, or just enough runs to reach a path's failing run. A property
 * that sets its own `numRuns` or `seed` keeps it, since fast-check's per-assertion parameters
 * override these.
 */
export function soakSettings(soak: Soak): fc.GlobalParameters {
  switch (soak.kind) {
    case 'budget':
      return soak.seed === undefined
        ? { numRuns: Number.POSITIVE_INFINITY }
        : { seed: soak.seed, numRuns: Number.POSITIVE_INFINITY };
    case 'seed':
      return { seed: soak.seed };
    case 'runs':
      return { seed: soak.seed, numRuns: soak.runs };
    case 'path':
      return { seed: soak.seed, numRuns: soak.run + 1 };
    default: {
      const unhandled: never = soak;
      return unhandled;
    }
  }
}

/**
 * The plugins a soak installs globally: for a time budget, fast-check's time limit and the report
 * plugin; for a replay by path, the plugin that skips to the failing run. None throws, so
 * `fc.assert` reports a failure as it always does, and `fc.check` still returns its details.
 */
export function soakPlugins(
  soak: Soak,
  log: (line: string) => void,
): readonly fc.Plugin<unknown>[] {
  switch (soak.kind) {
    case 'budget':
      return [fc.interruptAfterTimeLimit(soak.seconds * 1000), reportPlugin(soak, log)];
    case 'path':
      return [skipToPlugin(soak.run, log)];
    case 'seed':
    case 'runs':
      return [];
    default: {
      const unhandled: never = soak;
      return unhandled;
    }
  }
}
