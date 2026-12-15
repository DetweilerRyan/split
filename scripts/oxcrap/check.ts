// The CRAP rules: which functions are over the limits, and which @crap-allow comments no longer
// match their function; and, for --verbose, how every function scored.

import type { Allow, Finding } from './allow.ts';
import type { Limits } from './config.ts';
import type { Fn } from './functions.ts';

export type Scored = {
  readonly fn: Fn;
  readonly file: string;
  readonly coverage: number;
  readonly crap: number;
};

/** CRAP: complexity² × (1 − coverage)³ + complexity, with coverage from 0 to 1. */
export function crapOf(complexity: number, coverage: number) {
  return complexity ** 2 * (1 - coverage) ** 3 + complexity;
}

function round(n: number) {
  return Math.round(n * 10) / 10;
}
function numbers(s: Scored) {
  return `CRAP ${round(s.crap)}, complexity ${s.fn.complexity}`;
}
function describe(s: Scored) {
  return `${s.fn.name}: ${numbers(s)}, coverage ${Math.round(s.coverage * 100)}%`;
}

// The score is compared as it's printed and written in @crap-allow comments: to one decimal place.
function overLimit(s: Scored, limits: Limits) {
  return round(s.crap) > limits.crap || s.fn.complexity > limits.complexity;
}
function matches(s: Scored, allow: Allow) {
  return round(s.crap) === allow.crap && s.fn.complexity === allow.complexity;
}

/** Findings' order: by file, then line, then column, as they're printed. */
export function order(a: Finding, b: Finding) {
  if (a.file !== b.file) {
    // Stryker disable next-line EqualityOperator: the files differ by here, so `<=` is the same as `<`.
    return a.file < b.file ? -1 : 1;
  }
  return a.line !== b.line ? a.line - b.line : a.column - b.column;
}

/**
 * Every function is checked: one over the limits fails unless a @crap-allow comment gives its
 * current numbers, and a comment fails when its numbers don't match its function or its function
 * is within the limits.
 */
export function check(scored: readonly Scored[], allowed: ReadonlyMap<Fn, Allow>, limits: Limits) {
  const problems: Finding[] = [];
  for (const s of scored) {
    const allow = allowed.get(s.fn);
    if (allow !== undefined) {
      const at = { file: allow.file, line: allow.line, column: allow.column };
      if (!overLimit(s, limits)) {
        problems.push({
          ...at,
          message: `${describe(s)}. It's within the limits now, so delete its @crap-allow comment.`,
        });
      } else if (!matches(s, allow)) {
        problems.push({
          ...at,
          message: `${describe(s)}, but its @crap-allow comment says CRAP ${allow.crap}, complexity ${allow.complexity}. Update the comment to \`// @crap-allow ${numbers(s)}.\`, and check its reason still holds.`,
        });
      }
    } else if (overLimit(s, limits)) {
      problems.push({
        file: s.file,
        ...s.fn.start,
        message: `${describe(s)}. Over the limits (CRAP ${limits.crap}, complexity ${limits.complexity}). To leave it, add \`// @crap-allow ${numbers(s)}. <reason>\` directly above it.`,
      });
    }
  }
  return problems.sort(order);
}

/** How a function stands against the limits, as --verbose prints it after its numbers. */
function standing(s: Scored, allow: Allow | undefined, limits: Limits) {
  if (!overLimit(s, limits)) return '';
  if (allow !== undefined && matches(s, allow)) {
    return ', over the limits, allowed by its @crap-allow comment';
  }
  return ', over the limits';
}

/**
 * Every function's score, by file and in source order, for --verbose: its numbers, and whether
 * it's over the limits or allowed to be.
 */
export function scores(scored: readonly Scored[], allowed: ReadonlyMap<Fn, Allow>, limits: Limits) {
  return scored
    .map((s) => ({
      file: s.file,
      ...s.fn.start,
      message: `${describe(s)}${standing(s, allowed.get(s.fn), limits)}`,
    }))
    .toSorted(order);
}
