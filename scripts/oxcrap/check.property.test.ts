import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { check, crapOf, type Scored, scores } from './check.ts';
import type { Fn } from './functions.ts';

// Random scored functions across a few files and lines, under random limits, with no
// @crap-allow comments. What --verbose lists is checked against simpler questions than the ones
// scores() answers: there's one entry per function, the entries are in file and then line order,
// and an entry says "over the limits" exactly when check() has a finding at its file and line.

/** A scored function in `file` at `line`, with the given complexity and coverage. */
function scored(file: string, line: number, complexity: number, coverage: number): Scored {
  const fn = {
    label: `f${line}`,
    name: `f${line}`,
    complexity,
    offset: { start: 0, end: 0 },
    start: { line, column: 0 },
    end: { line, column: 1 },
    parents: [],
    passedToCall: false,
  } satisfies Fn;
  return { fn, file, coverage, crap: crapOf(complexity, coverage) };
}

const aFunction = fc
  .record({
    file: fc.constantFrom('src/a.ts', 'src/b.ts', 'src/c/d.ts'),
    line: fc.integer({ min: 1, max: 200 }),
    complexity: fc.integer({ min: 1, max: 20 }),
    coverage: fc.constantFrom(0, 0.25, 0.5, 0.6, 0.9, 1),
  })
  .map(({ file, line, complexity, coverage }) => scored(file, line, complexity, coverage));

const someLimits = fc.record({
  crap: fc.integer({ min: 1, max: 100 }),
  complexity: fc.integer({ min: 1, max: 20 }),
});

/** Each function on its own line, as a parsed file gives them, so a file and line name one. */
const theFunctions = fc.uniqueArray(aFunction, {
  selector: (s) => `${s.file}:${s.fn.start.line}`,
  maxLength: 12,
});

/** Where a finding or an entry is, as one string. */
function at(f: { readonly file: string; readonly line: number }) {
  return `${f.file}:${f.line}`;
}

describe('scores', () => {
  it('lists every function once, in file and line order, over the limits just when it’s a finding', () => {
    fc.assert(
      fc.property(theFunctions, someLimits, (functions, limits) => {
        const listed = scores(functions, new Map(), limits);

        expect(listed.map(at).toSorted()).toEqual(
          functions.map((s) => `${s.file}:${s.fn.start.line}`).toSorted(),
        );
        // A file then its line, padded so plain string order is file and then line order.
        const keys = listed.map((l) => `${l.file}\u0000${String(l.line).padStart(3, '0')}`);
        expect(keys).toEqual(keys.toSorted());
        const findings = new Set(check(functions, new Map(), limits).map(at));
        for (const entry of listed) {
          expect(entry.message.endsWith(', over the limits')).toBe(findings.has(at(entry)));
        }
      }),
      { numRuns: 500 },
    );
  });
});
