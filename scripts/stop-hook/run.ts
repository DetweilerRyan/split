// Puts a stop's steps together: what changed, lint, the tests the changes need, oxCrap on the
// changed files, and the entry imports check, into the advice for Claude. Everything that runs a
// program or reads a file is passed in, so its tests pass fakes.
// Node runs this as TypeScript by stripping the types, so use only syntax that erases: no enums,
// namespaces or parameter properties.

import { join } from 'node:path';

import { advice, entryImportsFail, failure, lintFails, NO_BASELINE, testsFail } from './advice.ts';
import type { Stop } from './changes.ts';
import type { Result } from './command.ts';
import { CONFIGS, type Config, crap, loadedIn, type OxCrap, unscored } from './crap.ts';
import { parseInput } from './input.ts';
import { type Lookup, type Plan, plan, watched } from './select.ts';
import { argumentsOf, type Coverage, RUNS, shown, testsIn, type VitestRun } from './vitest.ts';

/** What a stop runs and reads, passed in. Each path it's given is absolute. */
export type Tools = {
  /** What changed, through git: changes.ts. */
  readonly changes: {
    readonly recordStart: (cwd: string, session: string | undefined) => void;
    readonly atStop: (cwd: string, session: string | undefined) => Stop | undefined;
  };
  /** What the plan needs to know of the repository at `root`. */
  readonly lookup: (root: string) => Lookup;
  /** Runs `npm run <script> --silent` in `root`. */
  readonly npm: (root: string, script: string) => Result;
  /** Runs Vitest in `root` with `args`. */
  readonly vitest: (root: string, args: readonly string[]) => Result;
  readonly oxcrap: OxCrap;
  /** Makes a new, empty folder of the hook's own, for coverage reports. */
  readonly folder: () => string;
  /** Deletes a folder `folder` made. */
  readonly remove: (folder: string) => void;
  /** The JSON in a file, or nothing when there's no such file. */
  readonly readJson: (path: string) => unknown;
  /** A file's real path. */
  readonly realpath: (path: string) => string;
};

/** What the hook prints: advice for Claude on standard output, or why it failed on standard error. */
export type Outcome = { readonly advice?: string; readonly error?: string };

/** The sections the tests and oxCrap add to the advice. */
type Checked = {
  readonly tests: readonly string[];
  readonly unscored: readonly string[];
  readonly crap: readonly string[];
};

/** A stop's Vitest runs, in `root`, keeping what fails of each. */
function runner(root: string, tools: Tools) {
  const failures: string[] = [];
  /** Runs `test` on `files`, keeping what fails of it, and says whether it passed. None, it passes. */
  function passes(test: VitestRun, files: readonly string[], coverage?: Coverage) {
    if (files.length === 0) return true;
    const result = tools.vitest(root, argumentsOf(test, files, coverage));
    if (result.status !== 0)
      failures.push(testsFail(test.tests, shown(test, files), result.output));
    return result.status === 0;
  }
  return { failures, passes };
}

/**
 * What oxCrap says of `files`, which `config` scores, with the coverage report in `folder`, or
 * nothing when there are none, or the tests that write the report didn't all pass.
 */
function score(
  root: string,
  tools: Tools,
  config: Config,
  folder: string,
  files: readonly string[],
  passed: boolean,
): readonly string[] {
  if (!passed || files.length === 0) return [];
  const report = join(folder, 'coverage-final.json');
  const loaded = loadedIn(tools.readJson(report), (file) => tools.realpath(join(root, file)));
  return crap((args) => tools.oxcrap(root, args), config, report, files, loaded);
}

/**
 * Runs the tests `planned` names, then oxCrap on the changed files it scores, with those tests'
 * coverage. Coverage reports go in `work`.
 */
function testsAndCrap(root: string, planned: Plan, work: string, tools: Tools): Checked {
  const { failures, passes } = runner(root, tools);
  const { app, tooling } = planned.scored;
  // The app. Coverage comes from the unit, browser and motion projects in Chromium, as `npm test`
  // writes it, never from `real` tests or stories.
  const unit = join(work, 'unit');
  const unitList = join(work, 'unit.json');
  const json = ['--reporter=default', '--reporter=json', `--outputFile.json=${unitList}`];
  const unitPassed = passes(RUNS.unit, planned.unit, { report: unit, extra: json });
  passes(RUNS.real, planned.unit);
  // One report holds the unit tests' coverage and the browser tests', so when both ran, this run
  // runs the unit tests again: two reports don't merge into what one run writes.
  const again = unitPassed && app.length > 0 && planned.beside.length > 0;
  const browser = join(work, 'browser');
  const besideFiles = [
    ...planned.beside,
    ...(again ? testsIn(root, tools.readJson(unitList)) : []),
  ];
  const browserPassed = passes(RUNS.beside, planned.beside.length > 0 ? besideFiles : [], {
    report: browser,
  });
  passes(RUNS.stories, planned.stories);
  // Tooling. oxCrap's own coverage comes from the tooling unit tests only.
  const toolingReport = join(work, 'tooling');
  const toolingPassed = passes(RUNS.toolingUnit, planned.tooling, { report: toolingReport });
  passes(RUNS.toolingReal, planned.tooling);
  passes(RUNS.toolingBeside, planned.toolingBeside);

  const appPassed = unitPassed && browserPassed;
  const appReport = planned.beside.length > 0 ? browser : unit;
  return {
    tests: failures,
    unscored: [...unscored(app, appPassed), ...unscored(tooling, toolingPassed)],
    crap: [
      ...score(root, tools, CONFIGS.app, appReport, app, appPassed),
      ...score(root, tools, CONFIGS.tooling, toolingReport, tooling, toolingPassed),
    ],
  };
}

/** The sections a step's failure adds: `text` of its output, or none when it passed. */
function failed(result: Result | undefined, text: (output: string) => string) {
  return result === undefined || result.status === 0 ? [] : [text(result.output)];
}

/** The advice for Claude at a stop, or nothing when there's nothing to say. */
function stop(cwd: string, session: string | undefined, tools: Tools): string | undefined {
  const changes = tools.changes.atStop(cwd, session);
  if (changes === undefined) return undefined;
  if (changes.since === undefined) return NO_BASELINE;
  const { root } = changes;
  const changed = watched(changes.files);
  if (changed.length === 0) return undefined;
  const lint = tools.npm(root, 'lint');
  const planned = plan(changed, tools.lookup(root));
  const work = tools.folder();
  let checked: Checked;
  try {
    checked = testsAndCrap(root, planned, work, tools);
  } finally {
    // The coverage reports of this stop's tests, deleted once oxCrap has read them.
    tools.remove(work);
  }
  const entryImports = planned.entryImports ? tools.npm(root, 'check:entry-imports') : undefined;
  return advice(
    {
      lint: failed(lint, lintFails),
      ...checked,
      entryImports: failed(entryImports, entryImportsFail),
    },
    changes.since,
  );
}

/**
 * What the hook prints for its JSON input, `json`, run in `cwd`. A stop gets advice, or why the
 * hook couldn't run, as advice too. A session's start only records the working copy, and prints
 * nothing to Claude, since its output would go into the session's context as it starts.
 */
export function run(json: unknown, cwd: string, tools: Tools): Outcome {
  const input = parseInput(json);
  const where = input.cwd ?? cwd;
  if (input.event === 'SessionStart') {
    try {
      tools.changes.recordStart(where, input.session_id);
      return {};
    } catch (error) {
      // A starting session has done nothing yet to advise on, and its first stop falls back to
      // the merge base.
      return { error: failure(error) };
    }
  }
  // Advise once: when Claude is already continuing because of a stop hook, let it stop.
  if (input.stop_hook_active === true) return {};
  try {
    const text = stop(where, input.session_id, tools);
    return text === undefined ? {} : { advice: text };
  } catch (error) {
    return { advice: failure(error) };
  }
}
