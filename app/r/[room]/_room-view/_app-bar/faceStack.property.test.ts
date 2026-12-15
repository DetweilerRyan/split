import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { faceCap, restack, settledStack, stackSpots, withoutLeft } from './faceStack';

/** The other people online, in the order they arrived: any ids, `more` among them, and any names. */
const others = fc.uniqueArray(
  fc.record({
    id: fc.oneof(fc.constant('more'), fc.string(), fc.nat().map(String)),
    name: fc.oneof(fc.constant(''), fc.constant('  '), fc.string({ unit: 'grapheme' })),
  }),
  { selector: (other) => other.id, maxLength: 9 },
);

describe('stackSpots', () => {
  it('shows at most three faces, the first to arrive in order, and counts everyone else', () => {
    fc.assert(
      fc.property(others, (people) => {
        const spots = stackSpots(people);
        const faces = spots.filter((spot) => spot.kind === 'face');
        expect(faces.length).toBeLessThanOrEqual(faceCap);
        expect(faces.map((face) => face.key)).toStrictEqual(
          people.slice(0, faceCap).map((person) => `face:${person.id}`),
        );
        const more = spots.find((spot) => spot.kind === 'more');
        expect(faces.length + (more === undefined ? 0 : Number(more.label.slice(1)))).toBe(
          people.length,
        );
      }),
    );
  });
});

describe('restack', () => {
  it('ends, as people come and go and circles finish leaving, drawing exactly who is here', () => {
    fc.assert(
      fc.property(others, fc.array(others, { maxLength: 6 }), (first, changes) => {
        let drawn = settledStack(stackSpots(first));
        for (const people of changes) {
          const spots = stackSpots(people);
          drawn = restack(drawn, spots);
          const keys = drawn.map((entry) => entry.key);
          expect(new Set(keys).size).toBe(keys.length);
          expect(drawn.map((entry) => entry.slot)).toStrictEqual(
            drawn.map((entry) => entry.slot).toSorted((a, b) => a - b),
          );
          expect(
            drawn
              .filter((entry) => entry.phase !== 'leaving')
              .map(({ phase: _phase, ...spot }) => spot)
              .toSorted((a, b) => a.slot - b.slot),
          ).toStrictEqual(spots);
        }
        const settled = drawn
          .filter((entry) => entry.phase === 'leaving')
          .reduce((stack, entry) => withoutLeft(stack, entry.key), drawn);
        expect(settled.map(({ phase: _phase, ...spot }) => spot)).toStrictEqual(
          stackSpots(changes.at(-1) ?? first),
        );
      }),
    );
  });
});
