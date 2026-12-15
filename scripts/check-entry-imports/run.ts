// Runs the check on Next's module graph and RoomApp's source, and says what to print and how to
// exit.
// Node runs this as TypeScript by stripping the types, so use only syntax that erases: no enums,
// namespaces or parameter properties.

import { readGraph } from './graph.ts';
import { type LoaderSource, readLoaders } from './parse.ts';
import { type TemporalUse, problems } from './problems.ts';
import { LOADERS } from './rules.ts';
import { readTemporalUses } from './uses.ts';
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
  /**
   * The text of the app's module at `path`, from its root with `/` separators, or `null` when
   * there's none. The check reads app/RoomApp.root.tsx, and each listed module the browser loads
   * before the polyfill.
   */
  readonly read: (path: string) => string | null;
  /** The roots besides `[project]` and `[externals]` that hold only packages, without brackets. */
  readonly packageRoots?: readonly string[];
};

/** RoomApp's source as `read` gives it, with no loaders when there's none. */
function readRoomApp(read: Input['read']): LoaderSource {
  const source = read(LOADERS);
  if (source === null) return { count: 0, unguarded: [], temporal: [], early: [] };
  return readLoaders(LOADERS, source);
}

/**
 * Each use of `Temporal` in the own code of `sources`, the listed modules the browser loads before
 * the polyfill, and in RoomApp's, which `roomApp` holds.
 */
function temporalUses(
  read: Input['read'],
  sources: readonly string[],
  roomApp: LoaderSource,
): readonly TemporalUse[] {
  const others = sources.filter((path) => path !== LOADERS);
  return [
    ...roomApp.temporal.map((line) => ({ path: LOADERS, line })),
    ...others.flatMap((path) => {
      const source = read(path);
      if (source === null)
        throw new Error(`Next's module graph has "${path}", but the check can't read it.`);
      return readTemporalUses(path, source).map((line) => ({ path, line }));
    }),
  ];
}

/**
 * Checks `input`: 0 and a summary when it passes; 1 and an error per problem when it doesn't, or
 * one error when the graph's form is unknown, or a module it reads doesn't parse.
 */
export function run({ graph, read, packageRoots = [] }: Input): Outcome {
  let found: ReturnType<typeof walk>;
  let roomApp: LoaderSource;
  let uses: readonly TemporalUse[];
  try {
    found = walk(readGraph(graph, new Set(packageRoots)));
    roomApp = readRoomApp(read);
    uses = temporalUses(read, found.sources, roomApp);
  } catch (error) {
    return {
      status: 1,
      stdout: [],
      stderr: [error instanceof Error ? error.message : String(error)],
    };
  }
  const errors = problems(found, roomApp, uses);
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
