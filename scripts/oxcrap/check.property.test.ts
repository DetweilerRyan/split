import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import type { Allow } from './allow.ts';
import { type Scored, scores } from './check.ts';
import type { Fn } from './functions.ts';

// What --verbose lists, checked against answers the generator knows. Each function is built from
// the standing it's meant to have against random limits, so the expected marker comes from the
// generator, not from the limit test scores() uses:
// - **within:** complexity at most the limit, and a score at most the limit as it's printed: at
//   it, 0.04 over (which prints as the limit), or below it. Some have a @crap-allow comment, which
//   doesn't change their standing.
// - **over:** complexity over the limit, or a score in whole tenths over it.
// - **allowed:** over, with a comment giving its numbers.
// - **stale:** over, with a comment whose score or complexity differs, so it's over and not allowed.
// Functions share files, lines and even columns, as callbacks scored on their own can, so the
// order is checked for ties too: by file, then line, then column, then the order they were given in.

type Standing =
  | 'within'
  | 'withinWithComment'
  | 'over'
  | 'allowed'
  | 'staleScore'
  | 'staleComplexity';

/** What each standing adds after a function's numbers. */
const MARKER: Readonly<Record<Standing, string>> = {
  within: '',
  withinWithComment: '',
  over: ', over the limits',
  allowed: ', over the limits, allowed by its @crap-allow comment',
  staleScore: ', over the limits',
  staleComplexity: ', over the limits',
};

type Limits = { readonly crap: number; readonly complexity: number };

type Generated = {
  readonly file: string;
  readonly line: number;
  /** Where the function starts on its line, from 0. */
  readonly column: number;
  readonly standing: Standing;
  readonly complexity: number;
  readonly crap: number;
  readonly coverage: number;
};

const someLimits = fc.record({
  crap: fc.integer({ min: 10, max: 100 }),
  complexity: fc.integer({ min: 2, max: 20 }),
});

/** A score at most the limit as it's printed: the limit, 0.04 over it, or below it. */
function withinScore(limit: number) {
  return fc.oneof(
    fc.constant(limit),
    fc.constant(limit + 0.04),
    fc.integer({ min: 10, max: limit * 10 }).map((tenths) => tenths / 10),
  );
}

/** One function with the standing it's built to have against `limits`. */
function aFunction(limits: Limits) {
  const at = fc.record({
    file: fc.constantFrom('src/a.ts', 'src/b.ts', 'src/c/d.ts'),
    line: fc.integer({ min: 1, max: 20 }),
    column: fc.integer({ min: 0, max: 60 }),
    coverage: fc.constantFrom(0, 0.25, 0.5, 0.9, 1),
  });
  const withinComplexity = fc.integer({ min: 1, max: limits.complexity });
  const within = fc.record({ complexity: withinComplexity, crap: withinScore(limits.crap) });
  // Over by complexity, or by a score in whole tenths, so a comment can give it exactly.
  const over = fc.oneof(
    fc.record({
      complexity: fc.integer({ min: limits.complexity + 1, max: 40 }),
      crap: fc.integer({ min: 10, max: limits.crap }),
    }),
    fc.record({
      complexity: withinComplexity,
      crap: fc.integer({ min: limits.crap * 10 + 1, max: 2000 }).map((tenths) => tenths / 10),
    }),
  );
  return fc
    .oneof(
      fc.record({
        at,
        standing: fc.constantFrom<Standing>('within', 'withinWithComment'),
        numbers: within,
      }),
      fc.record({
        at,
        standing: fc.constantFrom<Standing>('over', 'allowed', 'staleScore', 'staleComplexity'),
        numbers: over,
      }),
    )
    .map(({ at: where, standing, numbers }): Generated => ({ ...where, ...numbers, standing }));
}

/** The scored function for `g`, named by its place in the input so the list can be traced back. */
function scoredFor(g: Generated, index: number): Scored {
  const fn = {
    label: `f${index}`,
    name: `f${index}`,
    complexity: g.complexity,
    offset: { start: 0, end: 0 },
    start: { line: g.line, column: g.column },
    end: { line: g.line, column: g.column + 1 },
    parents: [],
    passedToCall: false,
  } satisfies Fn;
  return { fn, file: g.file, coverage: g.coverage, crap: g.crap };
}

/** The comment above `g`, if its standing has one. */
function allowFor(g: Generated): Allow | undefined {
  const comment = {
    file: g.file,
    line: g.line,
    column: 0,
    lastLine: g.line,
    reason: 'A reason.',
  };
  switch (g.standing) {
    case 'within':
    case 'over':
      return undefined;
    case 'withinWithComment':
    case 'allowed':
      return { ...comment, crap: g.crap, complexity: g.complexity };
    case 'staleScore':
      return { ...comment, crap: g.crap + 1, complexity: g.complexity };
    case 'staleComplexity':
      return { ...comment, crap: g.crap, complexity: g.complexity + 1 };
    default: {
      const unhandled: never = g.standing;
      return unhandled;
    }
  }
}

/** A number padded so plain string order is numeric order, up to 999. */
function pad(n: number) {
  return String(n).padStart(3, '0');
}

const limitsAndFunctions = someLimits.chain((limits) =>
  fc.record({
    limits: fc.constant(limits),
    functions: fc.array(aFunction(limits), { maxLength: 12 }),
  }),
);

describe('scores', () => {
  it('lists every function once, by file, line, column and input order, with the standing it was built to have', () => {
    fc.assert(
      fc.property(limitsAndFunctions, ({ limits, functions }) => {
        const scored = functions.map(scoredFor);
        const allowed = new Map<Fn, Allow>();
        for (const [i, g] of functions.entries()) {
          const allow = allowFor(g);
          const s = scored[i];
          if (allow !== undefined && s !== undefined) allowed.set(s.fn, allow);
        }

        const expected = functions
          .map((g, i) => ({
            key: `${g.file}\u0000${pad(g.line)}\u0000${pad(g.column)}\u0000${pad(i)}`,
            g,
            i,
          }))
          .toSorted((a, b) => (a.key < b.key ? -1 : 1))
          .map(({ g, i }) => ({
            file: g.file,
            line: g.line,
            name: `f${i}`,
            ending: `, coverage ${Math.round(g.coverage * 100)}%${MARKER[g.standing]}`,
          }));
        const listed = scores(scored, allowed, limits).map((entry) => ({
          file: entry.file,
          line: entry.line,
          name: entry.message.slice(0, entry.message.indexOf(':')),
          ending: entry.message.slice(entry.message.indexOf(', coverage')),
        }));
        expect(listed).toEqual(expected);
      }),
    );
  });
});
