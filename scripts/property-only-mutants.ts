#!/usr/bin/env node
// Lists the mutants of one module that its property tests kill and its own example tests don't,
// as docs/engineering/testing/mutation-testing-practices.md says. It runs Stryker twice on the
// module, with and without the property tests, through configs it writes to a folder of its own
// and deletes after. Each run's report goes to reports/mutation/property-only/. It exits 0 when the
// runs finish, whatever they find, 1 when Stryker fails, and 2 for a module it can't check. Why it
// works this way is in property-only-mutants.meta.md beside it; read that only when changing
// or questioning the script.
//
// Usage: npm run test:mutation:property-only -- <module path>
// Node runs this as TypeScript by stripping the types, so use only syntax that erases.

import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  checkableModule,
  isStopHook,
  isTooling,
  type Output,
  readModuleTests,
  STOP_HOOK_CONFIG,
} from './example-tests.ts';
import { requireStarted } from './spawned.ts';

/** The prefix of the folder the throwaway configs go in, at the root; `.gitignore` lists it. */
export const CONFIG_FOLDER_PREFIX = '.property-only-mutants-';
const REPORTS = 'reports/mutation/property-only';

/** The two runs, and which tests each includes. */
export type RunName = 'with' | 'without';

/** A place in a file, as Stryker's JSON report gives it. */
export type Position = { readonly line: number; readonly column: number };

/** One mutant from Stryker's JSON report, with only the fields this reads. */
export type ReportedMutant = {
  readonly mutatorName: string;
  readonly replacement?: string;
  readonly status: string;
  readonly location: { readonly start: Position; readonly end: Position };
};

/** Stryker's JSON report, with only the fields this reads. */
export type Report = {
  readonly files: Readonly<Record<string, { readonly mutants: readonly ReportedMutant[] }>>;
};

/**
 * `path`, a path from the root such as `app/r/[room]/x.ts`, as a glob that matches only itself.
 * Stryker's `mutate` reads globs with minimatch, and Vitest's `include` with picomatch, so a folder
 * such as Next's `[room]` would be a character class (#310). Each character either reads as special
 * goes in a class of its own, since Stryker turns a backslash, the usual escape, into a slash. `!`
 * and `@` stay as they are: they're special only before `(`, which is escaped, or `!` at a glob's
 * start, where a path from the root never has it. `^` and `$` stay too, since escaping them broke
 * minimatch. property-only-mutants.property.test.ts checks both readers on generated paths.
 */
export function literalGlob(path: string): string {
  return path.replaceAll(/[[\]*?(){}|+]/g, (character) => `[${character}]`);
}

/**
 * Whether no glob can match `path` literally: a comma with a brace, which minimatch may expand as a
 * list of choices before it reads a class, wherever the braces are.
 */
export function unglobbable(path: string): boolean {
  return /[{}]/.test(path) && path.includes(',');
}

/**
 * The Vitest config for one run, written into a folder one level below the root, which runs only
 * `files`. It takes the alias, plugins and setup files from the config the module's tests run in,
 * so it can't drift from it, and has no `projects`, since Stryker's Vitest runner can't choose one.
 */
export function vitestConfig(module: string, files: readonly string[]): string {
  const include = JSON.stringify(files.map(literalGlob));
  const header = `// Written by scripts/property-only-mutants.ts for one Stryker run, and deleted after it.\nimport { defineConfig } from 'vitest/config';\n`;
  if (isTooling(module)) {
    const base = isStopHook(module) ? STOP_HOOK_CONFIG : 'vitest.tooling.config.ts';
    return `${header}import base from '../${base}';\n\nexport default defineConfig({\n  ...base,\n  test: { ...base.test, include: ${include}, coverage: { enabled: false } },\n});\n`;
  }
  return `${header}import base from '../vitest.config.ts';\n\nconst unit = base.test.projects.find((project) => project.test?.name === 'unit');\n\nexport default defineConfig({\n  plugins: base.plugins,\n  resolve: base.resolve,\n  test: { environment: 'node', include: ${include}, setupFiles: unit.test.setupFiles },\n});\n`;
}

/**
 * The Stryker config for one run: `stryker.config.json` with `mutate` set to the module, its own
 * Vitest config and reports, and no breaking threshold, since a low score is what it looks for.
 */
export function strykerConfig(
  base: Readonly<Record<string, unknown>>,
  module: string,
  vitestConfigFile: string,
  run: RunName,
): Readonly<Record<string, unknown>> {
  const { $schema: _schema, ...rest } = base;
  const vitest = typeof rest.vitest === 'object' && rest.vitest !== null ? rest.vitest : {};
  const thresholds =
    typeof rest.thresholds === 'object' && rest.thresholds !== null ? rest.thresholds : {};
  return {
    ...rest,
    mutate: [literalGlob(module)],
    vitest: { ...vitest, configFile: vitestConfigFile },
    thresholds: { ...thresholds, break: null },
    reporters: ['progress', 'json'],
    jsonReporter: { fileName: `${REPORTS}/${run}.json` },
    htmlReporter: { fileName: `${REPORTS}/${run}.html` },
  };
}

function killed(status: string) {
  return status === 'Killed' || status === 'Timeout';
}

/**
 * What tells a mutant apart from every other in both runs: its file, where it starts and ends, its
 * mutator and its whole replacement, as Stryker's own incremental mode tells them apart.
 */
function identity(file: string, mutant: ReportedMutant) {
  const { start, end } = mutant.location;
  return `${file}@${start.line}:${start.column}-${end.line}:${end.column}\n${mutant.mutatorName}: ${mutant.replacement ?? ''}`;
}

/** Where a mutant is and what it changes, as one line, with a long replacement cut short. */
function describe(file: string, mutant: ReportedMutant) {
  const { start, end } = mutant.location;
  const replacement = (mutant.replacement ?? '').replaceAll(/\s+/g, ' ');
  const shown = replacement.length > 60 ? `${replacement.slice(0, 57)}...` : replacement;
  return `${file}:${start.line}:${start.column}-${end.line}:${end.column} ${mutant.mutatorName}: ${shown}`;
}

/** The mutants the run with the property tests killed and the run without them didn't, as lines. */
export function propertyOnly(withProperties: Report, without: Report): readonly string[] {
  const killedWithout = new Set(
    Object.entries(without.files).flatMap(([file, { mutants }]) =>
      mutants.filter((mutant) => killed(mutant.status)).map((mutant) => identity(file, mutant)),
    ),
  );
  return Object.entries(withProperties.files).flatMap(([file, { mutants }]) =>
    mutants
      .filter((mutant) => killed(mutant.status) && !killedWithout.has(identity(file, mutant)))
      .map((mutant) => describe(file, mutant)),
  );
}

/** What to print for the mutants `propertyOnly` found. */
export function summary(module: string, found: readonly string[]): readonly string[] {
  if (found.length === 0) {
    return [`Its example tests kill every mutant of ${module} that its property tests kill.`];
  }
  return [
    `Only its property tests kill ${found.length === 1 ? 'this mutant' : `these ${found.length} mutants`} of ${module}. Try each by hand with npm run test:examples -- ${module}:`,
    ...found.map((line) => `  ${line}`),
  ];
}

/** Whether `value` is a JSON object. */
function isObject(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isPosition(value: unknown): value is Position {
  return isObject(value) && typeof value.line === 'number' && typeof value.column === 'number';
}

function isMutant(value: unknown): value is ReportedMutant {
  return (
    isObject(value) &&
    isObject(value.location) &&
    isPosition(value.location.start) &&
    isPosition(value.location.end) &&
    typeof value.mutatorName === 'string' &&
    typeof value.status === 'string' &&
    (value.replacement === undefined || typeof value.replacement === 'string')
  );
}

/** Whether `value` is a Stryker JSON report, as far as this reads one. */
export function isReport(value: unknown): value is Report {
  return (
    isObject(value) &&
    isObject(value.files) &&
    Object.values(value.files).every(
      (file) => isObject(file) && Array.isArray(file.mutants) && file.mutants.every(isMutant),
    )
  );
}

/** The JSON object in the file at `path`, or an error saying what's wrong with it. */
function readJson<T>(path: string, is: (value: unknown) => value is T, what: string): T {
  const value: unknown = JSON.parse(readFileSync(path, 'utf8'));
  if (!is(value)) throw new Error(`"${path}" isn't ${what}.`);
  return value;
}

/** Runs Stryker with a config file from the root, and gives its exit status. */
export type RunStryker = (configFile: string) => number;

/** Writes both runs' configs into `folder`, runs Stryker on each, and returns their reports. */
function strykerRuns(
  root: string,
  folder: string,
  module: string,
  files: Readonly<Record<RunName, readonly string[]>>,
  runStryker: RunStryker,
  output: Output,
): Readonly<Record<RunName, Report>> | { readonly failed: RunName } {
  const base = readJson(join(root, 'stryker.config.json'), isObject, 'a Stryker config');
  const reports: Partial<Record<RunName, Report>> = {};
  for (const run of ['with', 'without'] as const) {
    const vitestFile = `${basename(folder)}/vitest.${run}.config.ts`;
    writeFileSync(join(root, vitestFile), vitestConfig(module, files[run]));
    const strykerFile = `${basename(folder)}/stryker.${run}.json`;
    const config = strykerConfig(base, module, vitestFile, run);
    writeFileSync(join(root, strykerFile), JSON.stringify(config, undefined, 2));
    output.log(`Running Stryker on ${module} ${run} its property tests.`);
    if (runStryker(strykerFile) !== 0) return { failed: run };
    reports[run] = readJson(join(root, REPORTS, `${run}.json`), isReport, 'a Stryker JSON report');
  }
  return { with: reports.with ?? { files: {} }, without: reports.without ?? { files: {} } };
}

/**
 * Lists the property-only mutants of the module `args` names, below `root`, and gives the exit
 * status: 0 when both runs finish, 1 when Stryker fails, and 2 for a module it can't check.
 */
export function listPropertyOnlyMutants(
  args: readonly string[],
  root: string,
  runStryker: RunStryker,
  output: Output,
): number {
  const found = checkableModule(args, root, output);
  if (found === undefined) return 2;
  const { module } = found;
  if (unglobbable(module)) {
    output.error(`${module} has a comma and a brace, which Stryker's globs can't match literally.`);
    return 2;
  }
  const tests = readModuleTests(root, module);
  if (tests.properties.length === 0) {
    const stem = basename(module).replace(/\.tsx?$/, '');
    output.error(`${module} has no ${stem}.property.test.ts beside it.`);
    return 2;
  }
  if (tests.examples.length === 0) {
    output.error(
      `${module} has no example test Stryker can run: a .test.ts beside it, not .browser. or .real.`,
    );
    return 2;
  }
  const folder = mkdtempSync(join(root, CONFIG_FOLDER_PREFIX));
  try {
    const result = strykerRuns(
      root,
      folder,
      module,
      { with: [...tests.examples, ...tests.properties], without: tests.examples },
      runStryker,
      output,
    );
    if ('failed' in result) {
      output.error(`Stryker failed on the run ${result.failed} the property tests.`);
      return 1;
    }
    for (const line of summary(module, propertyOnly(result.with, result.without))) {
      output.log(line);
    }
    return 0;
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

// Run when called as a program; a test only imports what it checks.
if (import.meta.main) {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const stryker = join(root, 'node_modules/.bin/stryker');
  // Ctrl-C stops Stryker, and the run it was in fails, so `finally` still deletes the configs.
  // Without a handler, the signal would end this process before `finally` ran.
  process.on('SIGINT', () => undefined);
  process.exitCode = listPropertyOnlyMutants(
    process.argv.slice(2),
    root,
    (configFile) => {
      const result = spawnSync(stryker, ['run', configFile], { cwd: root, stdio: 'inherit' });
      requireStarted('Stryker', result.error);
      return result.status ?? 1;
    },
    console,
  );
}
