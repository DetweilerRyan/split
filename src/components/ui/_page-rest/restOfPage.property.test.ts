import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import type { PageEvent } from './restOfPage';
import { stillPage } from './restOfPage.testing';

/** A pen or mouse, by its pointer's id. */
const pointers = [1, 2, 3] as const;

/** Anything that can happen on a page, in any order, even one no person could make. */
const pageEvents: fc.Arbitrary<PageEvent> = fc.oneof(
  fc.record({ kind: fc.constant('fingers' as const), down: fc.integer({ min: 0, max: 3 }) }),
  fc.record({
    kind: fc.constantFrom('pressed' as const, 'letGo' as const),
    pointer: fc.constantFrom(...pointers),
  }),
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

/** What happens on a page, and how long after what came before. */
const lives = fc.array(fc.record({ after: fc.integer({ min: 0, max: 1200 }), event: pageEvents }));

/**
 * What the person ends: every press, and every layer over the page. What the browser says, that a
 * scroll ended or a tap landed, isn't here, since it may never come.
 */
const personEnds: readonly PageEvent[] = [
  { kind: 'fingers', down: 0 },
  ...pointers.map((pointer) => ({ kind: 'letGo', pointer }) as const),
  { kind: 'uncovered' },
];

describe('a page', () => {
  it('is at rest within a second of being left alone, whatever the browser never says', () => {
    fc.assert(
      fc.property(
        lives,
        fc.shuffledSubarray([...personEnds], { minLength: personEnds.length }),
        fc.boolean(),
        (life, ends, scrollEndSaid) => {
          const page = stillPage({ scrollEndSaid });
          for (const { after, event } of life) {
            page.passes(after);
            page.happens(event);
          }
          page.happens(...ends);
          page.passes(1000);
          expect(page.atRest()).toBe(true);
          expect(page.waiting()).toBe(0);
        },
      ),
    );
  });

  it('is never at rest while a finger is down or a layer covers it, however long that lasts', () => {
    fc.assert(
      fc.property(
        lives,
        fc.constantFrom<PageEvent>({ kind: 'fingers', down: 1 }, { kind: 'covered' }),
        fc.array(
          fc.constantFrom<PageEvent>(
            { kind: 'scrolled' },
            { kind: 'scrollEnded' },
            { kind: 'tapLanded' },
          ),
        ),
        fc.integer({ min: 0, max: 60_000 }),
        (life, holds, browserSays, ms) => {
          const page = stillPage();
          page.happens(...life.map(({ event }) => event), holds, ...browserSays);
          page.passes(ms);
          expect(page.atRest()).toBe(false);
        },
      ),
    );
  });

  it('says each change of its answer, and only those', () => {
    fc.assert(
      fc.property(lives, (life) => {
        const page = stillPage();
        for (const { after, event } of life) {
          page.passes(after);
          page.happens(event);
        }
        const heard = page.heard();
        expect(heard).toStrictEqual(heard.map((_, index) => index % 2 === 1));
        expect(heard.at(-1) ?? true).toBe(page.atRest());
      }),
    );
  });
});
