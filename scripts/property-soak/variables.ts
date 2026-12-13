// Reads the property soak's environment variables into a `Soak`. How to use the soak is in
// README.md beside this file; why it works as it does is in README.meta.md. Read the sidecar only
// when changing or questioning it.
// Node runs this as TypeScript by stripping the types, so use only syntax that erases: no enums,
// namespaces or parameter properties.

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
    throw new Error(`${name} must be more than 0, not "${String(value)}".`);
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
