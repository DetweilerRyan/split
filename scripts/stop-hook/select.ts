// Which tests a stop runs, and which changed files oxCrap scores, for the files that changed. It
// returns a plan and runs nothing: what it needs to know of the files, it's given.
// Node runs this as TypeScript by stripping the types, so use only syntax that erases: no enums,
// namespaces or parameter properties.

import { posix } from 'node:path';

// What counts as a change, and what each kind runs. A path in both runs both.
/**
 * The app's code, its test setup, and its root config: lint, the app's tests that the change
 * affects or that sit beside it, and oxCrap on the changed files it scores. `tsconfig.json`,
 * `next.config.ts` and `instrumentation-client.ts` run lint and any test beside them; the entry
 * imports check, which reads them, runs only in the definition of done, as the owner decided on
 * #464.
 */
export const APP = [
  'src',
  'app',
  'convex',
  'instrumentation-client.ts',
  'next.config.ts',
  'tsconfig.json',
  'vitest.config.ts',
  'vitest.config.browser.test.ts',
  '.storybook',
  'package.json',
] as const;
/**
 * Tooling and its tests: lint, the tooling tests that the change affects or that sit beside it, and
 * oxCrap on its own changed files.
 */
export const TOOLING = [
  'scripts',
  'vitest.tooling.config.ts',
  'vitest.tooling-real.config.ts',
  '.oxlintrc.json',
  '.rev-dep.config.jsonc',
  'rev-dep.config.real.test.ts',
  'oxlintrc.real.test.ts',
  'vitest.config.real.test.ts',
  'stryker.config.json',
  'package.json',
  'e2e/thisMachine.ts',
  'e2e/thisMachine.test.ts',
] as const;
/**
 * The folders whose imports Vitest follows: `vitest related` is given a changed file only from
 * these. A changed file anywhere else, such as `package.json` or a Vitest config, runs only the
 * tests beside it, by name: naming one to `vitest related` would run every test there is.
 */
const APP_SOURCE = ['src', 'app', 'convex'] as const;
const TOOLING_SOURCE = ['scripts', 'e2e'] as const;
const SOURCE = [...APP_SOURCE, ...TOOLING_SOURCE] as const;
const TEST = /\.test\.tsx?$/;

/** Whether a file is one of `paths` or inside one. */
export function within(paths: readonly string[]): (file: string) => boolean {
  return (file: string) => paths.some((path) => file === path || file.startsWith(`${path}/`));
}

/**
 * Whether a file holds a component's stories, `<Component>.stories.tsx`. A stop never runs one:
 * story-tests.ts chooses those a branch needs.
 */
export function isStory(file: string): boolean {
  return file.endsWith('.stories.tsx');
}

/** Whether a file is a browser test, which is named to Vitest. */
function isBrowserTest(file: string) {
  return /\.browser\.test\.tsx?$/.test(file);
}

/**
 * Whether a file is a motion test, `<module>.motion.browser.test.ts(x)`. A stop never runs one:
 * motion-tests.ts chooses those a branch needs.
 */
export function isMotionTest(file: string): boolean {
  return /\.motion\.browser\.test\.tsx?$/.test(file);
}

/** Whether a file is a test helper, `<module>.testing.ts(x)`, in the app. */
export function isHelper(file: string): boolean {
  return within(APP_SOURCE)(file) && /\.testing\.tsx?$/.test(file);
}

/** Whether a file is one that may import a test helper and run at a stop: one of the app's tests or helpers. */
function mayImportHelper(file: string) {
  return within(APP_SOURCE)(file) && (TEST.test(file) || isHelper(file));
}

/** What the plan needs to know of the repository's files, each from its root with `/` separators. */
export type Lookup = {
  /** Whether the file exists. */
  readonly exists: (file: string) => boolean;
  /** The names of the files in a folder, or none when there's no such folder. */
  readonly filesIn: (folder: string) => readonly string[];
  /** The files that import the file directly. */
  readonly importersOf: (file: string) => readonly string[];
  /** Which of oxCrap's configs scores the file, or neither. */
  readonly scoredBy: (file: string) => 'app' | 'tooling' | undefined;
};

/** What a stop runs: the files each run is given, and the changed files oxCrap scores. */
export type Plan = {
  /** For `vitest related` in the `unit` and `data-service` projects, then the `real` one. */
  readonly unit: readonly string[];
  /** For `vitest run` in the `unit` and `browser` projects. */
  readonly beside: readonly string[];
  /** For `vitest related` with the tooling unit config, then the tooling real one. */
  readonly tooling: readonly string[];
  /** For `vitest run` with the tooling real config. */
  readonly toolingBeside: readonly string[];
  /** The changed files each of oxCrap's configs scores. */
  readonly scored: { readonly app: readonly string[]; readonly tooling: readonly string[] };
};

/** The changed files in the app or tooling: those a stop checks. */
export function watched(changed: readonly string[]): readonly string[] {
  return changed.filter(within([...APP, ...TOOLING]));
}

/**
 * The files in `file`'s folder named for the same module, the name up to its first dot, `file`
 * itself included when it exists. So `Card.tsx`, `Card.testing.ts` and `Card.stories.tsx` each give
 * `Card.browser.test.tsx`, and `.oxlintrc.json` gives `oxlintrc.real.test.ts`.
 */
export function namedAlike(file: string, lookup: Pick<Lookup, 'filesIn'>): readonly string[] {
  const folder = posix.dirname(file);
  const named = `${posix.basename(file).replace(/^\./, '').replace(/\..*$/, '')}.`;
  return lookup
    .filesIn(folder)
    .filter((name) => name.startsWith(named))
    .map((name) => posix.join(folder, name));
}

/**
 * The tests beside `file`, named for the same module. A test that runs its module as a program
 * doesn't import it, so only its name ties the two.
 */
function beside(file: string, lookup: Lookup): readonly string[] {
  return namedAlike(file, lookup).filter((name) => TEST.test(name));
}

/**
 * `found`, with the app's tests and test helpers that import one of `helpers`, and those that
 * import such a helper in turn. `vitest related` follows imports only in the Node projects, so
 * without this a helper's browser tests wouldn't run.
 */
function importersOf(
  helpers: readonly string[],
  lookup: Lookup,
  found: ReadonlySet<string>,
): ReadonlySet<string> {
  const importers = [...new Set(helpers.flatMap((helper) => lookup.importersOf(helper)))].filter(
    (file) => !found.has(file) && mayImportHelper(file),
  );
  if (importers.length === 0) return found;
  return importersOf(importers.filter(isHelper), lookup, new Set([...found, ...importers]));
}

/** What a stop runs for the changed files in `changed`, which `watched` gives. */
export function plan(changed: readonly string[], lookup: Lookup): Plan {
  const existing = changed.filter((file) => lookup.exists(file));
  const helpers = existing.filter(isHelper);
  // The files to check: each changed file that still exists, the tests beside every changed one, and
  // those that import a changed test helper, as the owner decided on #464, but no motion test or
  // story, as the owner decided on #514 and #518.
  const files = [
    ...new Set([
      ...existing,
      ...changed.flatMap((file) => beside(file, lookup)),
      ...importersOf(helpers, lookup, new Set(helpers)),
    ]),
  ]
    .filter((file) => !isMotionTest(file) && !isStory(file))
    .toSorted();
  // Run by name: `vitest related` doesn't narrow a browser project, so a browser test is named to
  // `vitest run`. So is a test outside the source folders, since `vitest related` runs every test
  // when given a file named like a Vitest config, as vitest.config.real.test.ts is.
  const named = files.filter(
    (file) => isBrowserTest(file) || (TEST.test(file) && !within(SOURCE)(file)),
  );
  // The rest of the source folders' files go to `vitest related`, which runs each test named, and
  // each test that imports a module named.
  const followed = files.filter((file) => within(SOURCE)(file) && !isBrowserTest(file));
  return {
    unit: followed.filter(within(APP_SOURCE)),
    // vitest.config.ts leaves scripts/ out, so nothing there runs in its projects.
    beside: named.filter((file) => !within(TOOLING_SOURCE)(file)),
    tooling: followed.filter(within(TOOLING_SOURCE)),
    toolingBeside: named.filter((file) => !within(SOURCE)(file) && !isBrowserTest(file)),
    scored: {
      app: existing.filter((file) => lookup.scoredBy(file) === 'app'),
      tooling: existing.filter((file) => lookup.scoredBy(file) === 'tooling'),
    },
  };
}
