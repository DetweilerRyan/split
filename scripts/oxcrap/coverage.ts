// Reads an istanbul JSON coverage report, and works out how much of each function it ran. The
// script never runs the tests itself: whatever runs them writes the report it's given.

import type { Fn, Range } from './functions.ts';

/** One file's entry in an istanbul JSON coverage report. */
export type FileCoverage = {
  readonly statementMap: Readonly<Record<string, Range>>;
  readonly s: Readonly<Record<string, number>>;
  readonly fnMap: Readonly<Record<string, { readonly loc: Range }>>;
  readonly f: Readonly<Record<string, number>>;
};
export type Report = Readonly<Record<string, FileCoverage>>;

/** The parts of an istanbul file entry that the scoring reads, each an object. */
const PARTS = ['statementMap', 's', 'fnMap', 'f'] as const;

/** Whether `file` has every part of an istanbul file entry that the scoring reads. */
function isFileCoverage(file: unknown): file is FileCoverage {
  if (typeof file !== 'object' || file === null) return false;
  return PARTS.every((part) => {
    const value: unknown = Reflect.get(file, part);
    return typeof value === 'object' && value !== null;
  });
}

/** Whether `report` is an object of istanbul file entries, by path. */
function isReport(report: unknown): report is Report {
  const isObject = report !== null && typeof report === 'object' && !Array.isArray(report);
  return isObject && Object.values(report).every(isFileCoverage);
}

/** Reads a report's text, keyed by absolute path as istanbul writes it, or says what's wrong. */
export function parseReport(text: string, path: string): Report {
  let report: unknown;
  try {
    report = JSON.parse(text);
  } catch (error) {
    // JSON.parse throws only a SyntaxError, which reads as its name and message.
    throw new Error(`"${path}" isn't a JSON coverage report: ${String(error)}`, { cause: error });
  }
  if (!isReport(report)) {
    throw new Error(
      `"${path}" isn't an istanbul JSON coverage report, such as coverage-final.json.`,
    );
  }
  return report;
}

/**
 * The files changed after the report was written, newest first, so a report made before the
 * latest edits isn't mistaken for one that covers them.
 */
export function newerThan(
  reportTime: number,
  files: readonly { readonly file: string; readonly time: number }[],
) {
  return files
    .filter((f) => f.time > reportTime)
    .sort((a, b) => b.time - a.time)
    .map((f) => f.file);
}

function before(a: Range['start'], b: Range['start']) {
  return a.line < b.line || (a.line === b.line && a.column <= b.column);
}
function contains(outer: Range, inner: Range) {
  return before(outer.start, inner.start) && before(inner.end, outer.end);
}

/** The innermost of `functions` whose range holds `range`. */
function innermost(functions: readonly Fn[], range: Range) {
  let best: Fn | undefined;
  for (const fn of functions) {
    if (
      contains(fn, range) &&
      // Stryker disable next-line EqualityOperator: two functions of one length that both hold a range would be the same function, since a file's functions are either nested or apart, so `<` and `<=` never choose differently.
      (best === undefined || fn.offset.end - fn.offset.start < best.offset.end - best.offset.start)
    ) {
      best = fn;
    }
  }
  return best;
}

/** For each function, how many statements it holds, and how many of them ran. */
function statementCounts(functions: readonly Fn[], file: FileCoverage) {
  const counts: Map<Fn, { total: number; run: number }> = new Map();
  for (const [id, range] of Object.entries(file.statementMap)) {
    const owner = innermost(functions, range);
    // Stryker disable next-line ConditionalExpression: a statement outside every function would be counted under `undefined`, which `coverageOf` never looks up.
    if (owner === undefined) continue;
    const count = counts.get(owner) ?? { total: 0, run: 0 };
    count.total++;
    if ((file.s[id] ?? 0) > 0) count.run++;
    counts.set(owner, count);
  }
  return counts;
}

/** The functions the report shows were called, for those with no statements of their own. */
function calledFunctions(functions: readonly Fn[], file: FileCoverage) {
  const called = new Set<Fn>();
  for (const [id, fn] of Object.entries(file.fnMap)) {
    const owner = innermost(functions, fn.loc);
    if (
      (file.f[id] ?? 0) > 0 &&
      // Stryker disable next-line ConditionalExpression: a called function outside every function would add undefined to the set, which `coverageOf` never looks up.
      owner !== undefined
    ) {
      called.add(owner);
    }
  }
  return called;
}

/**
 * The share of each function's statements the tests ran, from 0 to 1. A statement counts toward
 * the innermost of `functions` holding it: with `enclosing` counting only outermost functions are
 * passed, so it's the outermost function around it, as complexity counts nested functions. A
 * function with no statements of its own, such as a one-line arrow, counts as covered when the
 * report shows it was called. A file the report doesn't have scores 0 throughout.
 */
export function coverageOf(functions: readonly Fn[], file: FileCoverage | undefined) {
  const counts: ReadonlyMap<Fn, { readonly total: number; readonly run: number }> =
    file !== undefined ? statementCounts(functions, file) : new Map();
  const called = file !== undefined ? calledFunctions(functions, file) : new Set<Fn>();
  const covered = new Map<Fn, number>();
  for (const fn of functions) {
    const count = counts.get(fn);
    // `statementCounts` makes a count only when it counts a statement, so its total is never 0.
    if (count !== undefined) covered.set(fn, count.run / count.total);
    else covered.set(fn, called.has(fn) ? 1 : 0);
  }
  return covered;
}
