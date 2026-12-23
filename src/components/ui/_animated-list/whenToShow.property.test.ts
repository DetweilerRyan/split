import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import type { PageEvent } from './whenToShow';
import { listOf } from './whenToShow.testing';

const everyone: readonly string[] = ['ana', 'ben', 'cy', 'dee', 'eve'];

/** Who's on the list: any of them, each once, in any order. */
const lineups = fc.shuffledSubarray([...everyone]);

/** A pen or mouse, by its pointer's id. */
const pointers = fc.integer({ min: 1, max: 3 });

/** Anything that can happen on a page, in any order, even one no person could make. */
const pageEvents: fc.Arbitrary<PageEvent> = fc.oneof(
  fc.record({ kind: fc.constant('fingers' as const), down: fc.integer({ min: 0, max: 3 }) }),
  fc.record({ kind: fc.constantFrom('pressed' as const, 'letGo' as const), pointer: pointers }),
  fc.record({
    kind: fc.constantFrom(
      'tapLanded' as const,
      'scrolled' as const,
      'scrollEnded' as const,
      'covered' as const,
      'uncovered' as const,
    ),
  }),
);

/** A step in a list's life: something on the page, a new lineup, or React drawing what's due. */
type Step =
  | { readonly happens: PageEvent }
  | { readonly give: readonly string[] }
  | { readonly draw: true };
const steps: fc.Arbitrary<Step> = fc.oneof(
  fc.record({ happens: pageEvents }),
  fc.record({ give: lineups }),
  fc.constant({ draw: true } as const),
);

/** Puts `list` through `step`. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a list whose methods change it.
function take(list: ReturnType<typeof listOf>, step: Step) {
  if ('happens' in step) list.happens(step.happens);
  else if ('give' in step) list.give(step.give);
  else list.draw();
}

/** Everything that ends a reason to wait, as when the person puts the phone down. */
const allEnds: readonly PageEvent[] = [
  { kind: 'fingers', down: 0 },
  { kind: 'letGo', pointer: 1 },
  { kind: 'letGo', pointer: 2 },
  { kind: 'letGo', pointer: 3 },
  { kind: 'tapLanded' },
  { kind: 'scrollEnded' },
  { kind: 'uncovered' },
];

describe('a list', () => {
  it('changes who shows only on a page at rest', () => {
    fc.assert(
      fc.property(lineups, fc.array(steps), (first, life) => {
        const list = listOf(first);
        for (const step of life) {
          const before = list.shown();
          const wasAtRest = list.atRest();
          take(list, step);
          if (!wasAtRest) expect(list.shown()).toStrictEqual(before);
        }
      }),
    );
  });

  it('never sticks: once nothing is happening on the page, it shows who it was last given', () => {
    fc.assert(
      fc.property(
        lineups,
        fc.array(steps),
        lineups,
        fc.shuffledSubarray([...allEnds], { minLength: allEnds.length }),
        (first, life, last, ends) => {
          const list = listOf(first);
          life.forEach((step) => take(list, step));
          list.give(last);
          // The tap lands once everything has lifted, whatever ends in between.
          list.happens(...ends, { kind: 'tapLanded' });
          list.draw();
          expect(list.shown()).toStrictEqual(last);
        },
      ),
    );
  });
});
