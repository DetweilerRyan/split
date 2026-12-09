// Runs the check on Next's module graph and RoomApp's source, and says what to print and how to
// exit.
// Node runs this as TypeScript by stripping the types, so use only syntax that erases: no enums,
// namespaces or parameter properties.
import { readGraph } from './graph.ts';
import { readLoaders } from './parse.ts';
import { type Loaders, problems } from './problems.ts';
import { LOADERS } from './rules.ts';
import { walk } from './walk.ts';

/** What a run prints, line by line, on each stream, and the exit code. */
export type Outcome = {
  readonly status: 0 | 1;
  readonly stdout: readonly string[];
  readonly stderr: readonly string[];
};

/** What the check reads. */
export type Input = {
  /** What `next analyze export` wrote: JSON Lines. */
  readonly graph: string;
  /** The text of app/RoomApp.tsx, or `null` when there's none. */
  readonly loaders: string | null;
  /** The roots besides `[project]` and `[externals]` that hold only packages, without brackets. */
  readonly packageRoots?: readonly string[];
};

/**
 * Checks `input`: 0 and a summary when it passes; 1 and an error per problem when it doesn't, or
 * one error when the graph's form is unknown or RoomApp doesn't parse.
 */
export function run({ graph, loaders, packageRoots = [] }: Input): Outcome {
  let found: ReturnType<typeof walk>;
  let roomApp: Loaders;
  try {
    found = walk(readGraph(graph, new Set(packageRoots)));
    roomApp = loaders === null ? { count: 0, unguarded: [] } : readLoaders(LOADERS, loaders);
  } catch (error) {
    return {
      status: 1,
      stdout: [],
      stderr: [error instanceof Error ? error.message : String(error)],
    };
  }
  const errors = problems(found, roomApp);
  if (errors.length > 0) return { status: 1, stdout: [], stderr: errors };
  return {
    status: 0,
    stdout: [
      `The browser loads ${found.modules} modules before the Temporal polyfill, and the rules ` +
        `allow each. ${LOADERS}'s ${roomApp.count} loaders await it.`,
    ],
    stderr: [],
  };
}
