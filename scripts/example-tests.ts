#!/usr/bin/env node
// Runs a module's own example tests, apart from its service test, without its property tests:
// `<module>.test`, `<module>.browser.test`, `<module>.<topic>.browser.test` and `<module>.real.test`,
// under every Vitest config that runs them. It's the check docs/engineering/testing/property-testing.md asks
// for on a mutant a property kills: apply the mutant by hand, run this, then put the code back.
// It exits 1 when any test fails, 2 for a path it can't check, and 0 when every test passes or the
// module has none.
// scripts/property-only-mutants.ts uses its test-file lookup.
// Why it works this way is in example-tests.meta.md beside it; read that only when changing or
// questioning the script.
//
// Usage: npm run test:examples -- <module path>
// Node runs this as TypeScript by stripping the types, so use only syntax that erases.

import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { requireStarted } from './spawned.ts';

/** A module's test files beside it, by path from the repository root, by kind. */
export type ModuleTests = {
  /** `<module>.test.ts(x)`: example tests that run in Node. */
  readonly examples: readonly string[];
  /** `<module>.browser.test.ts(x)`. */
  readonly browserExamples: readonly string[];
  /** `<module>.real.test.ts`. */
  readonly realExamples: readonly string[];
  /** `<module>.property.test.ts`; a `.real.property.test.ts` isn't one. */
  readonly properties: readonly string[];
};

/** A Vitest run: the config it reads, or the root `vitest.config.ts` when there's none, and its files. */
export type VitestRun = { readonly config: string | undefined; readonly files: readonly string[] };

/** Whether `path` is tooling, which vitest.tooling.config.ts and vitest.tooling-real.config.ts run. */
export function isTooling(path: string): boolean {
  return path.startsWith('scripts/');
}

/**
 * The Vitest config that runs the Stop hook's tests, unit and real, with a temporary folder of
 * their own. The hook deletes old folders from the system's, so a mutant of it could delete
 * anything there.
 */
export const STOP_HOOK_CONFIG = 'scripts/stop-hook/vitest.mutation.config.ts';

/** Whether `path` is a module of the Stop hook, whose mutants run only under `STOP_HOOK_CONFIG`. */
export function isStopHook(path: string): boolean {
  return path.startsWith('scripts/stop-hook/');
}

/**
 * The test files of `module`, a path from the root such as `src/domain/room/roomId.ts`, among
 * `names`, the names of the files in its folder.
 */
export function moduleTests(module: string, names: readonly string[]): ModuleTests {
  const stem = basename(module).replace(/\.tsx?$/, '');
  /** The files named `<stem>.<suffix>`, by path from the root. */
  function named(suffixes: readonly string[]) {
    const wanted = new Set(suffixes.map((suffix) => `${stem}.${suffix}`));
    return names.filter((name) => wanted.has(name)).map((name) => join(dirname(module), name));
  }
  return {
    examples: named(['test.ts', 'test.tsx']),
    // Includes `<stem>.<topic>.browser.test.tsx`, the file of its own that a browser test needing a
    // fresh page gets, as docs/engineering/testing/component-and-hook-testing.md says.
    browserExamples: names
      .filter(
        (name) =>
          name.startsWith(`${stem}.`) &&
          /^(?:[^.]+\.)?browser\.test\.tsx?$/.test(name.slice(stem.length + 1)),
      )
      .map((name) => join(dirname(module), name)),
    realExamples: named(['real.test.ts']),
    properties: named(['property.test.ts']),
  };
}

/**
 * The Vitest runs that cover a module's example tests: one for the app, whose root config holds
 * every project, one per tooling config for a module under `scripts/`, and one for the Stop hook.
 */
export function exampleRuns(module: string, tests: ModuleTests): readonly VitestRun[] {
  if (isStopHook(module)) {
    const files = [...tests.examples, ...tests.realExamples];
    return files.length > 0 ? [{ config: STOP_HOOK_CONFIG, files }] : [];
  }
  const runs: readonly VitestRun[] = isTooling(module)
    ? [
        {
          config: 'vitest.tooling.config.ts',
          files: [...tests.examples, ...tests.browserExamples],
        },
        { config: 'vitest.tooling-real.config.ts', files: tests.realExamples },
      ]
    : [
        {
          config: undefined,
          files: [...tests.examples, ...tests.browserExamples, ...tests.realExamples],
        },
      ];
  return runs.filter((run) => run.files.length > 0);
}

/** The arguments to `vitest` for a run, with coverage off, since nothing reads it. */
export function vitestArgs(run: VitestRun): readonly string[] {
  const config = run.config === undefined ? [] : ['-c', run.config];
  return ['run', ...run.files, '--coverage.enabled=false', ...config];
}

/** The module a command line names, by path from `root`, or why it can't be checked. */
function moduleArgument(
  args: readonly string[],
  root: string,
): { readonly module: string } | { readonly error: string } {
  const [given, ...rest] = args;
  if (given === undefined || rest.length > 0) return { error: 'Give one module path.' };
  const path = relative(root, isAbsolute(given) ? given : resolve(root, given));
  if (path.startsWith('..')) return { error: `${given} is outside the repository.` };
  if (!['src/', 'app/', 'scripts/'].some((folder) => path.startsWith(folder))) {
    return { error: `${given} isn't in src/, app/ or scripts/, whose tests this can run.` };
  }
  if (!/\.tsx?$/.test(path) || basename(path).includes('.test.')) {
    return { error: `${given} isn't a module: give a .ts or .tsx file that isn't a test.` };
  }
  if (!existsSync(join(root, path))) return { error: `${given} doesn't exist.` };
  return { module: path };
}

/** The test files beside `module`, read from its folder under `root`. */
export function readModuleTests(root: string, module: string): ModuleTests {
  return moduleTests(module, readdirSync(join(root, dirname(module))));
}

/** Where a program's messages go: lines for standard output and for standard error. */
export type Output = {
  readonly log: (line: string) => void;
  readonly error: (line: string) => void;
};

/**
 * The module a command line names, by path from `root`, or `undefined` once it has printed to
 * `output` why it can't be checked.
 */
export function checkableModule(
  args: readonly string[],
  root: string,
  output: Output,
): { readonly module: string } | undefined {
  const found = moduleArgument(args, root);
  if ('module' in found) return found;
  output.error(found.error);
  return undefined;
}

/** Runs `vitest` with the given arguments from the root, and gives its exit status. */
export type RunVitest = (args: readonly string[]) => number;

/**
 * Runs the example tests of the module `args` names, below `root`, and gives the exit status: 1
 * when any test fails, 2 for a module it can't check, and 0 otherwise.
 */
export function checkExamples(
  args: readonly string[],
  root: string,
  runVitest: RunVitest,
  output: Output,
): number {
  const found = checkableModule(args, root, output);
  if (found === undefined) return 2;
  const { module } = found;
  const runs = exampleRuns(module, readModuleTests(root, module));
  if (runs.length === 0) {
    output.log(`${module} has no example tests, so none can fail.`);
    return 0;
  }
  // Every run goes ahead, so one failing config doesn't hide another's results.
  const statuses = runs.map((each) => runVitest(vitestArgs(each)));
  if (statuses.every((status) => status === 0)) {
    output.log(`Every example test of ${module} passed.`);
    return 0;
  }
  output.error(`An example test of ${module} failed.`);
  return 1;
}

// Run when called as a program; a test only imports what it checks.
if (import.meta.main) {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const vitest = join(root, 'node_modules/.bin/vitest');
  process.exitCode = checkExamples(
    process.argv.slice(2),
    root,
    (args) => {
      const result = spawnSync(vitest, args, { cwd: root, stdio: 'inherit' });
      requireStarted('Vitest', result.error);
      return result.status ?? 1;
    },
    console,
  );
}
