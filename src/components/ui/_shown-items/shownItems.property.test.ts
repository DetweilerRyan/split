import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { listOf } from './shownItems.testing';

const everyone: readonly string[] = ['ana', 'ben', 'cy', 'dee', 'eve'];

/** Who's on the list: any of them, each once, in any order. */
const lineups = fc.shuffledSubarray([...everyone]);

/** A step in a list's life: the page at rest or not, a new lineup, or React drawing what's due. */
type Step =
  | { readonly rests: boolean }
  | { readonly give: readonly string[] }
  | { readonly draw: true };
const steps: fc.Arbitrary<Step> = fc.oneof(
  fc.record({ rests: fc.boolean() }),
  fc.record({ give: lineups }),
  fc.constant({ draw: true } as const),
);

/** Puts `list` through `step`. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a list whose methods change it.
function take(list: ReturnType<typeof listOf>, step: Step) {
  if ('rests' in step) list.rests(step.rests);
  else if ('give' in step) list.give(step.give);
  else list.draw();
}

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

  // It assumes the page comes to rest, which ../_page-rest/restOfPage.property.test.ts checks: within
  // a second of the last finger lifting and the last sheet going, whatever the browser never says.
  it('never sticks: once the page is at rest, it shows who it was last given', () => {
    fc.assert(
      fc.property(lineups, fc.array(steps), lineups, (first, life, last) => {
        const list = listOf(first);
        life.forEach((step) => take(list, step));
        list.give(last);
        list.rests(true);
        list.draw();
        expect(list.shown()).toStrictEqual(last);
      }),
    );
  });
});
