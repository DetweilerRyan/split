// Puts a stop's steps together, in order: what changed, formatting the changed files, lint and the
// type check, then only if both pass the tests the changes need, and only if those pass oxCrap on
// the changed files, into the advice for Claude. Everything that runs a
// program or reads a file is passed in, so its tests pass fakes.
// Node runs this as TypeScript by stripping the types, so use only syntax that erases: no enums,
// namespaces or parameter properties.

import { join } from 'node:path';

import {
  advice,
  failure,
  formatFails,
  GATED,
  GATED_AGAIN,
  INTERRUPTED,
  lintFails,
  NO_BASELINE,
  NONE,
  reformatted,
  type Sections,
  testsFail,
  typecheckFails,
} from './advice.ts';
import type { Stop } from './changes.ts';
import type { Result } from './command.ts';
import { CONFIGS, type Config, crap, loadedIn, type OxCrap, unscored } from './crap.ts';
import type { Formatted } from './format.ts';
import type { HookInput } from './input.ts';
import { type Lookup, type Plan, plan, watched } from './select.ts';
import { argumentsOf, type Coverage, RUNS, shown, testsIn, type VitestRun } from './vitest.ts';

/** What a stop runs and reads, passed in. Each path it's given is absolute. */
export type Tools = {
  /** What changed, through git: changes.ts. */
  readonly changes: {
    readonly atStop: (cwd: string, session: string | undefined) => Stop | undefined;
    /** Adds the hook's own formatting of the files to what the session's record has seen. */
    readonly formatted: (
      root: string,
      session: string | undefined,
      files: readonly string[],
    ) => void;
    /** Records that lint, the type check and every test passed. */
    readonly passed: (root: string, session: string | undefined) => void;
    /** Records that the stop ended at the lint and type check gate. */
    readonly gated: (root: string, session: string | undefined) => void;
    /** Records that the stop finished its checks, however they ended. */
    readonly finished: (root: string, session: string | undefined) => void;
    /** Whether the session's last stop ended at the gate. */
    readonly wasGated: (cwd: string, session: string | undefined) => boolean;
  };
  /** Formats the files in `root` in place, with `npm run format`'s tools: format.ts. */
  readonly format: (root: string, files: readonly string[]) => Formatted;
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

/** The sections the tests and oxCrap add to the advice, and whether every test passed. */
type Checked = {
  readonly tests: readonly string[];
  readonly unscored: readonly string[];
  readonly crap: readonly string[];
  readonly passed: boolean;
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
 * Runs the tests `planned` names, then, only if every one passed, oxCrap on the changed files it
 * scores, with those tests' coverage. Coverage reports go in `work`.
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
  passes(RUNS.beside, planned.beside.length > 0 ? besideFiles : [], {
    report: browser,
  });
  passes(RUNS.stories, planned.stories);
  // Tooling. oxCrap's own coverage comes from the tooling unit tests only.
  const toolingReport = join(work, 'tooling');
  passes(RUNS.toolingUnit, planned.tooling, { report: toolingReport });
  passes(RUNS.toolingReal, planned.tooling);
  passes(RUNS.toolingBeside, planned.toolingBeside);

  // oxCrap only once every test the stop ran passed, the real tests and stories too, as the owner
  // decided on #471.
  const passed = failures.length === 0;
  const appReport = planned.beside.length > 0 ? browser : unit;
  return {
    tests: failures,
    unscored: unscored([...app, ...tooling], passed),
    crap: [
      ...score(root, tools, CONFIGS.app, appReport, app, passed),
      ...score(root, tools, CONFIGS.tooling, toolingReport, tooling, passed),
    ],
    passed,
  };
}

/** The sections a step's failure adds: `text` of its output, or none when it passed. */
function failed(result: Result, text: (output: string) => string) {
  return result.status === 0 ? [] : [text(result.output)];
}

/** Runs the tests and oxCrap, with a folder of the hook's own for their coverage reports. */
function inFolder(root: string, planned: Plan, tools: Tools): Checked {
  const work = tools.folder();
  try {
    return testsAndCrap(root, planned, work, tools);
  } finally {
    // The coverage reports of this stop's tests, deleted once oxCrap has read them.
    tools.remove(work);
  }
}

/** A stop that found changes, and what the advice says of it so far. */
type Found = {
  readonly root: string;
  readonly session: string | undefined;
  readonly since: string;
  readonly files: readonly string[];
  /** Whether it left out files only `origin/main` changed, as a pull brings them. */
  readonly pulled: boolean;
  /** Whether it follows a stop that ended at the gate, in the same turn. */
  readonly followUp: boolean;
};

/**
 * Lint and the type check, then only if both pass the tests and oxCrap, on `found.files`, after
 * the formatting that gave `sections`. Records whether the stop ended at the gate, or passed. After
 * a pull with no app or tooling change of the session's own, lint and the type check only, as the
 * owner decided on #476, so what main brought that breaks the session's code still shows.
 */
function checks(found: Found, sections: Sections, tools: Tools): string | undefined {
  const { root, session, since } = found;
  const changed = watched(found.files);
  if (changed.length === 0 && !found.pulled) {
    tools.changes.passed(root, session);
    return advice(sections, since);
  }
  // 2. Lint and the type check, both, so the advice lists every error at once. 3. If either fails,
  // the stop ends there, as the owner decided on #471. A follow-up stop runs no further round.
  const lint = failed(tools.npm(root, 'lint'), lintFails);
  const typecheck = failed(tools.npm(root, 'typecheck'), typecheckFails);
  if (lint.length > 0 || typecheck.length > 0) {
    if (!found.followUp) tools.changes.gated(root, session);
    const gate = found.followUp ? GATED_AGAIN : GATED;
    return advice({ ...sections, lint, typecheck, gated: [gate] }, since);
  }
  if (changed.length === 0) {
    tools.changes.passed(root, session);
    return advice(sections, since);
  }
  // 4. The tests, and 5. oxCrap, only if they all passed. No entry imports check: the owner left
  // it to the definition of done, on #464.
  const checked = inFolder(root, plan(changed, tools.lookup(root)), tools);
  if (checked.passed) tools.changes.passed(root, session);
  return advice({ ...sections, ...checked }, since);
}

/** The advice for Claude at a stop, or nothing when there's nothing to say. */
function stop(
  cwd: string,
  session: string | undefined,
  followUp: boolean,
  tools: Tools,
): string | undefined {
  const changes = tools.changes.atStop(cwd, session);
  if (changes === undefined) return undefined;
  if (changes.since === undefined) return NO_BASELINE;
  const { root, since } = changes;
  const interrupted = changes.interrupted ? [INTERRUPTED] : [];
  // Nothing changed since the last stop, or no file but a pull's: what it found stands, and what it
  // left to check waits.
  if (changes.files.length === 0 && !changes.pulled) return advice({ ...NONE, interrupted }, since);
  try {
    // 1. Formatting, in place, of the files changed since the session's last stop, first, so every
    // later check sees formatted code, as the owner decided on #471 and again on #473. The record
    // takes in what it changed, so the next stop doesn't count it.
    const { reformatted: reformattedFiles, failures } =
      changes.recent.length > 0
        ? tools.format(root, changes.recent)
        : { reformatted: [], failures: [] };
    tools.changes.formatted(root, session, reformattedFiles);
    const sections = {
      ...NONE,
      interrupted,
      reformatted: reformattedFiles.length > 0 ? [reformatted(reformattedFiles)] : [],
      format: failures.map(formatFails),
    };
    const files = [...new Set([...changes.files, ...reformattedFiles])].toSorted();
    const { pulled } = changes;
    return checks({ root, session, since, files, pulled, followUp }, sections, tools);
  } catch (error) {
    // A crash on what changed would otherwise repeat at every stop after, whatever its cause, the
    // environment's included.
    tools.changes.passed(root, session);
    throw error;
  } finally {
    // A stop that never gets here was killed: the next stop treats it as a crash.
    tools.changes.finished(root, session);
  }
}

/**
 * What the hook prints at a stop, for its input, `input`, run in `cwd`: advice, or why the hook
 * couldn't run, as advice too. A session's start doesn't come here: stop-hook.ts records it with
 * changes.ts alone.
 */
export function run(input: HookInput, cwd: string, tools: Tools): Outcome {
  const where = input.cwd ?? cwd;
  try {
    // Advise once: when Claude is already continuing because of a stop hook, let it stop, unless
    // the stop before ended at the gate: then this one runs once more, as the owner decided on
    // #473, and its own gate doesn't count, so a turn gets at most one more round.
    const followUp = input.stop_hook_active === true;
    if (followUp && !tools.changes.wasGated(where, input.session_id)) return {};
    const text = stop(where, input.session_id, followUp, tools);
    return text === undefined ? {} : { advice: text };
  } catch (error) {
    return { advice: failure(error) };
  }
}
