import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { type PlacedRow, placeRows, withoutGaps } from './peopleInPlace';

type Person = { readonly id: string };

const everyone: readonly string[] = ['ana', 'ben', 'cy', 'dee', 'eve', 'fay'];

/** Up to six people, each listed once, in any order. */
const lineups = fc.shuffledSubarray([...everyone]).map((ids) => ids.map((id): Person => ({ id })));

/**
 * A run of lineups placed one after another, each with the people whose removal leaves no gap at
 * that step, as a removal on this phone does, and the people whose gaps close after it, as a scroll
 * or a tap closes them; then the lineup placed last and its own people who leave no gap.
 */
const placings = fc.record({
  before: fc.array(
    fc.record({
      people: lineups,
      noGap: fc.subarray([...everyone]),
      closed: fc.subarray([...everyone]),
    }),
    { maxLength: 4 },
  ),
  people: lineups,
  noGap: fc.subarray([...everyone]),
});

/** Whether someone's removal leaves a gap: unless they're among `noGap`. */
function gapUnless(noGap: readonly string[]) {
  return (id: string) => !noGap.includes(id);
}

/** A step of a run: a lineup placed, then some of the gaps closed. */
type Step = {
  readonly people: readonly Person[];
  readonly noGap: readonly string[];
  readonly closed: readonly string[];
};

/** The rows placed for each lineup in turn, each after the rows before it, with the gaps closed. */
function placedInTurn(steps: readonly Step[]): readonly PlacedRow<Person>[] {
  return steps.reduce<readonly PlacedRow<Person>[]>(
    (rows, { people, noGap, closed }) =>
      withoutGaps(placeRows(rows, people, gapUnless(noGap)), (id) => closed.includes(id)),
    [],
  );
}

/** The ids of `rows`, in their order. */
function idsOf(rows: readonly PlacedRow<Person>[]): readonly string[] {
  return rows.map(({ person }) => person.id);
}

describe('placing any lineup after any other', () => {
  it('lists exactly the people, in their order, once its gaps close', () => {
    fc.assert(
      fc.property(placings, ({ before, people, noGap }) => {
        const rows = placeRows(placedInTurn(before), people, gapUnless(noGap));
        expect(idsOf(withoutGaps(rows, () => true))).toStrictEqual(people.map(({ id }) => id));
      }),
    );
  });

  it('leaves one gap for each person gone since, unless their removal leaves none', () => {
    fc.assert(
      fc.property(placings, ({ before, people, noGap }) => {
        const earlier = placedInTurn(before);
        const now = new Set(people.map(({ id }) => id));
        // A gap already there stays; someone just removed leaves one unless they're among `noGap`.
        const gapped = earlier
          .filter(
            ({ kind, person }) =>
              !now.has(person.id) && (kind === 'gap' || !noGap.includes(person.id)),
          )
          .map(({ person }) => person.id);
        const gaps = placeRows(earlier, people, gapUnless(noGap)).filter(
          ({ kind }) => kind === 'gap',
        );
        // Each follows the row it followed, which may have moved, so only who they are is checked.
        expect(idsOf(gaps).toSorted()).toStrictEqual(gapped.toSorted());
      }),
    );
  });

  it('lists no one twice', () => {
    fc.assert(
      fc.property(placings, ({ before, people, noGap }) => {
        const ids = idsOf(placeRows(placedInTurn(before), people, gapUnless(noGap)));
        expect(new Set(ids).size).toBe(ids.length);
      }),
    );
  });
});
