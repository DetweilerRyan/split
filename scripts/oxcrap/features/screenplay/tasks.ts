import { mkdirSync, readFileSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

import type { Covered, Task } from './actor.ts';

/** Writes `content` to `path` in the actor's project, making its folders. */
export function writesFile(path: string, content: string): Task {
  return (actor) => {
    const file = join(actor.project, path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, content.endsWith('\n') ? content : `${content}\n`);
  };
}

/**
 * Writes a dispatch table `name` of `handlers` functions to `path`, and a tsconfig.json at the
 * project's root whose `alias`, such as `@/*`, maps to `path`'s folder.
 */
export function writesAliasedTable(
  name: string,
  handlers: number,
  path: string,
  alias: string,
): Task {
  const entries = Array.from({ length: handlers }, (_, i) => `k${i}: () => ${i}`).join(', ');
  const paths = { [alias]: [`./${dirname(path)}/*`] };
  return (actor) => {
    writesFile(path, `export const ${name} = { ${entries} };`)(actor);
    writesFile('tsconfig.json', JSON.stringify({ compilerOptions: { paths } }))(actor);
  };
}

/** Writes `content` to `path` after a byte-order mark (U+FEFF), as some editors save a file. */
export function writesFileWithByteOrderMark(path: string, content: string): Task {
  return writesFile(path, `\uFEFF${content}`);
}

/** A function with `complexity - 1` if statements, so its complexity is `complexity`. */
export function functionSource(name: string, complexity: number) {
  const ifs = Array.from({ length: complexity - 1 }, (_, i) => `  if (n === ${i}) return ${i};`);
  return `export function ${name}(n: number) {\n${ifs.join('\n')}\n  return -1;\n}\n`;
}

/** Writes a file holding one function with the given complexity. */
export function writesFunction(path: string, name: string, complexity: number): Task {
  return writesFile(path, functionSource(name, complexity));
}

/** Writes a file holding one function with the given complexity, with `comment` on the line above. */
export function writesFunctionUnder(
  comment: string,
  path: string,
  name: string,
  complexity: number,
): Task {
  return writesFile(path, `${comment}\n${functionSource(name, complexity)}`);
}

/** Writes a file that declares no function. */
export function writesFileWithNoFunctions(path: string): Task {
  return writesFile(path, 'export const keep = 1;');
}

/**
 * Records that a test run covered `path` (`all` or `none` of its statements), and writes
 * coverage.json as the run would: one statement per non-blank line of each file it ran. It's
 * written now, so it's newer than the code written before it.
 */
export function runsTests(path: string, covered: Covered): Task {
  return (actor) => {
    const before = actor.has('coverage') ? actor.recall('coverage') : undefined;
    const runs = new Map<string, Covered>(before);
    runs.set(path, covered);
    actor.remember('coverage', runs);
    const report: Record<string, unknown> = {};
    for (const [file, share] of runs) {
      const statementMap: Record<string, unknown> = {};
      const s: Record<string, number> = {};
      readFileSync(join(actor.project, file), 'utf8')
        .split('\n')
        .forEach((line, index) => {
          if (line.trim() === '') return;
          statementMap[index] = {
            start: { line: index + 1, column: 0 },
            end: { line: index + 1, column: line.length },
          };
          s[index] = share === 'all' ? 1 : 0;
        });
      report[resolve(actor.project, file)] = {
        statementMap,
        s,
        fnMap: {},
        f: {},
        branchMap: {},
        b: {},
      };
    }
    writeFileSync(join(actor.project, 'coverage.json'), JSON.stringify(report));
  };
}

/**
 * Runs the project's tests with Vitest's v8 coverage, written as JSON, like the README's example.
 * It writes coverage/coverage-final.json, a real report rather than one made up from the lines.
 * The tests use Vitest's globals, since the project has no node_modules to import Vitest from.
 */
export function runsVitest(): Task {
  return (actor) => {
    const run = actor.runsVitest([
      'run',
      '--globals',
      '--coverage.enabled',
      '--coverage.provider=v8',
      '--coverage.reporter=json',
    ]);
    if (run.status !== 0) throw new Error(`Vitest failed:\n${run.stdout}${run.stderr}`);
  };
}

/** A data table's row, by column name, as `hashes()` gives it. */
export type TableRow = Readonly<Record<string, string>>;

/** The row's value in `column`, failing when the table has no such column. */
function cell(row: TableRow, column: string): string {
  const value = row[column];
  if (value === undefined) throw new Error(`The table of functions needs a "${column}" column.`);
  return value;
}

/**
 * Writes each row's function, named in its `function` column, in the file its `file` column
 * names, with the complexity its `complexity` column gives. Then writes a test run that covered
 * none of them, after every file, so the report is newer than each.
 */
export function writesUntestedFunctions(rows: readonly TableRow[]): Task {
  return (actor) => {
    for (const row of rows) {
      const complexity = Number(cell(row, 'complexity'));
      if (!Number.isInteger(complexity) || complexity < 1) {
        throw new Error(`"${cell(row, 'complexity')}" isn't a complexity, a whole number from 1.`);
      }
      actor.attemptsTo(writesFunction(cell(row, 'file'), cell(row, 'function'), complexity));
    }
    for (const row of rows) actor.attemptsTo(runsTests(cell(row, 'file'), 'none'));
  };
}

/** Makes `path` look changed after the test run, by moving its time a minute later. */
export function changesAfterTheTests(path: string): Task {
  return (actor) => {
    // utimesSync takes seconds since the epoch.
    const later = Temporal.Now.instant().add({ minutes: 1 }).epochMilliseconds / 1000;
    utimesSync(join(actor.project, path), later, later);
  };
}

/** Writes a coverage report for `path` that has statements but none of the function counts. */
export function writesReportWithoutFunctions(path: string): Task {
  return (actor) => {
    const report = { [resolve(actor.project, path)]: { statementMap: {}, s: {} } };
    writeFileSync(join(actor.project, 'coverage.json'), JSON.stringify(report));
  };
}

/** Links the project folder as `name` inside another folder, to run the check from there. */
export function linksTheProject(name: string): Task {
  return (actor) => {
    const other = actor.elsewhere();
    symlinkSync(actor.project, join(other, name), 'dir');
    actor.remember('otherFolder', other);
  };
}

/**
 * Runs the check with a command line such as `oxcrap --coverage coverage.json src`, from the
 * project folder, a folder in it, or the other folder the project is linked from.
 */
export function runsTheCheck(
  commandLine: string,
  where: { readonly in?: string; readonly inTheOtherFolder?: boolean } = {},
): Task {
  return (actor) => {
    const [program, ...args] = commandLine.split(/\s+/).filter(Boolean);
    if (program !== 'oxcrap')
      throw new Error(`Expected a command starting "oxcrap", not "${commandLine}".`);
    const cwd =
      where.inTheOtherFolder === true
        ? actor.recall('otherFolder')
        : join(actor.project, where.in ?? '');
    actor.remember('run', actor.runsTheCheck(args, cwd));
  };
}
