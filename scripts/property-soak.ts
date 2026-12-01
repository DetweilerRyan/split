// Soaks fast-check property tests for a time budget, or replays a failure, from environment
// variables, so a soak edits no test file. property-soak.setup.ts applies `soakSettings` and
// `soakPlugins` through fast-check's global configuration when a variable is set. How to use it is
// in property-soak.md beside this file; why it works as it does is in property-soak.meta.md. Read
// the sidecar only when changing or questioning it.
// Node runs this as TypeScript by stripping the types, so use only syntax that erases: no enums,
// namespaces or parameter properties.
import fc from 'fast-check';

/**
 * What the environment asks for: a time budget in seconds, with a seed if one is given; a seed
 * alone; or a replay of a failure from its seed, by its path or by the count of runs it took.
 * `run` is the failing run's index: the first number of its counterexample path.
 */
export type Soak =
  | { readonly kind: 'budget'; readonly seconds: number; readonly seed: number | undefined }
  | { readonly kind: 'seed'; readonly seed: number }
  | { readonly kind: 'runs'; readonly seed: number; readonly runs: number }
  | { readonly kind: 'path'; readonly seed: number; readonly run: number };

/** The variables `readSoak` reads, by name. */
export const SOAK_VARIABLES = {
  seconds: 'PROPERTY_SOAK_SECONDS',
  seed: 'PROPERTY_SEED',
  runs: 'PROPERTY_RUNS',
  path: 'PROPERTY_PATH',
} as const;

type Env = Readonly<Record<string, string | undefined>>;

const INTEGER = /^-?\d+$/;
const PATH = /^(\d+)(?::\d+)*$/;

function readValue(env: Env, name: string): string | undefined {
  const value = env[name];
  return value === '' ? undefined : value;
}

function readInteger(env: Env, name: string): number | undefined {
  const value = readValue(env, name);
  if (value === undefined) {
    return undefined;
  }
  if (!INTEGER.test(value)) {
    throw new Error(`${name} must be a whole number, not "${value}".`);
  }
  return Number(value);
}

function readPositive(env: Env, name: string): number | undefined {
  const value = readInteger(env, name);
  if (value !== undefined && value <= 0) {
    throw new Error(`${name} must be more than 0, not ${String(value)}.`);
  }
  return value;
}

/** The failing run's index: the first number of a counterexample path such as `48435:3:1`. */
function readPathRun(env: Env): number | undefined {
  const value = readValue(env, SOAK_VARIABLES.path);
  if (value === undefined) {
    return undefined;
  }
  const first = PATH.exec(value)?.[1];
  if (first === undefined) {
    throw new Error(
      `${SOAK_VARIABLES.path} must be the path from a failure report, such as "48435:3:1", not "${value}".`,
    );
  }
  return Number(first);
}

function requireSeed(seed: number | undefined, name: string): number {
  if (seed === undefined) {
    throw new Error(`${name} replays a failure only with the ${SOAK_VARIABLES.seed} it came from.`);
  }
  return seed;
}

function refuseBudget(seconds: number | undefined, name: string): void {
  if (seconds !== undefined) {
    throw new Error(`${name} replays a failure, so leave out ${SOAK_VARIABLES.seconds}.`);
  }
}

/**
 * Reads the soak variables. Returns `undefined` when none is set, so a normal run is untouched.
 * Throws when one is malformed; when a path or count of runs is given without the seed it belongs
 * to, or with a time budget, which it would contradict; or when both a path and a count are given.
 */
export function readSoak(env: Env): Soak | undefined {
  const seconds = readPositive(env, SOAK_VARIABLES.seconds);
  const seed = readInteger(env, SOAK_VARIABLES.seed);
  const runs = readPositive(env, SOAK_VARIABLES.runs);
  const run = readPathRun(env);
  if (run !== undefined && runs !== undefined) {
    throw new Error(
      `${SOAK_VARIABLES.path} and ${SOAK_VARIABLES.runs} each replay a failure, so give one: ${SOAK_VARIABLES.path} is faster.`,
    );
  }
  if (run !== undefined) {
    refuseBudget(seconds, SOAK_VARIABLES.path);
    return { kind: 'path', seed: requireSeed(seed, SOAK_VARIABLES.path), run };
  }
  if (runs !== undefined) {
    refuseBudget(seconds, SOAK_VARIABLES.runs);
    return { kind: 'runs', seed: requireSeed(seed, SOAK_VARIABLES.runs), runs };
  }
  if (seconds !== undefined) {
    return { kind: 'budget', seconds, seed };
  }
  return seed === undefined ? undefined : { kind: 'seed', seed };
}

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

/**
 * A plugin that passes each run before the failing one without running the predicate, so a replay
 * reaches the failure at once. fast-check still generates each earlier input, which depends only
 * on the seed and the run's index. It counts predicate runs, not generated inputs, so that
 * `examples` and inputs `fc.pre` skips count, as they do in a path's index. The failing run and
 * its shrinks run as usual. It logs when the property passes, since a replay that misses the
 * failure would otherwise pass silently.
 */
function skipTo(run: number, log: (line: string) => void): fc.Plugin<unknown> {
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

/** A plugin that logs `soakReport` for each property a soak finishes. */
function reportTo(soak: Soak, log: (line: string) => void): fc.Plugin<unknown> {
  return () => ({
    onAllRunsComplete: (details) => {
      const line = soakReport(soak, details);
      if (line !== undefined) {
        log(line);
      }
    },
  });
}

/**
 * The plugins a soak installs globally: for a time budget, fast-check's time limit, and one that
 * logs `soakReport`; for a replay by path, one that skips to the failing run, and logs when the
 * property passed instead. None throws, so
 * `fc.assert` reports a failure as it always does, and `fc.check` still returns its details.
 */
export function soakPlugins(
  soak: Soak,
  log: (line: string) => void,
): readonly fc.Plugin<unknown>[] {
  switch (soak.kind) {
    case 'budget':
      return [fc.interruptAfterTimeLimit(soak.seconds * 1000), reportTo(soak, log)];
    case 'path':
      return [skipTo(soak.run, log)];
    case 'seed':
    case 'runs':
      return [];
    default: {
      const unhandled: never = soak;
      return unhandled;
    }
  }
}
