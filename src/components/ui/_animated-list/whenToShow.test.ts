import { describe, expect, it } from 'vitest';

import { type PageEvent, nextDue } from './whenToShow';
import { listOf } from './whenToShow.testing';

/** What keeps a page from rest, and what ends it. */
const reasonsToWait: readonly {
  readonly reason: string;
  readonly starts: PageEvent;
  readonly ends: readonly PageEvent[];
}[] = [
  {
    reason: 'a finger is down',
    starts: { kind: 'fingers', down: 1 },
    ends: [{ kind: 'fingers', down: 0 }, { kind: 'tapLanded' }],
  },
  {
    reason: 'a pen or a mouse is pressed',
    starts: { kind: 'pressed', pointer: 7 },
    ends: [{ kind: 'letGo', pointer: 7 }, { kind: 'tapLanded' }],
  },
  { reason: 'the page scrolls', starts: { kind: 'scrolled' }, ends: [{ kind: 'scrollEnded' }] },
  { reason: 'a sheet is up', starts: { kind: 'covered' }, ends: [{ kind: 'uncovered' }] },
];

describe('a change to who’s listed', () => {
  it.each([
    ['someone added', ['ana', 'ben', 'cy']],
    ['someone removed', ['ana']],
    ['a new order', ['ben', 'ana']],
  ])('shows on a page at rest: %s', (_, next) => {
    const list = listOf(['ana', 'ben']);
    list.give(next);
    list.draw();
    expect(list.shown()).toStrictEqual(next);
    expect(list.played()).toBe(1);
  });

  it.each(reasonsToWait)('waits while $reason, and shows once it ends', ({ starts, ends }) => {
    const list = listOf(['ana', 'ben']);
    list.happens(starts);
    list.give(['ana']);
    list.draw();
    expect(list.shown()).toStrictEqual(['ana', 'ben']);

    list.happens(...ends);
    list.draw();

    expect(list.shown()).toStrictEqual(['ana']);
  });

  it('waits until every reason to has ended', () => {
    const list = listOf(['ana', 'ben']);
    list.happens(...reasonsToWait.map(({ starts }) => starts));
    list.give(['ana']);
    for (const { ends } of reasonsToWait) {
      list.draw();
      expect(list.shown()).toStrictEqual(['ana', 'ben']);
      list.happens(...ends);
    }
    list.draw();
    expect(list.shown()).toStrictEqual(['ana']);
  });

  it('shows what came while it waited together, playing once', () => {
    const list = listOf(['ana', 'ben']);
    list.happens({ kind: 'scrolled' });
    list.give(['ana', 'ben', 'cy']);
    list.give(['ana', 'cy']);
    list.happens({ kind: 'scrollEnded' });
    list.draw();
    expect(list.shown()).toStrictEqual(['ana', 'cy']);
    expect(list.played()).toBe(1);
  });

  it('never shows someone added and then removed while it waited, and plays nothing', () => {
    const list = listOf(['ana', 'ben']);
    list.happens({ kind: 'scrolled' });
    list.give(['ana', 'ben', 'cy']);
    list.give(['ana', 'ben']);
    list.happens({ kind: 'scrollEnded' });
    list.draw();
    expect(list.shown()).toStrictEqual(['ana', 'ben']);
    expect(list.played()).toBe(0);
  });

  it('waits again when a finger lands before it’s drawn', () => {
    const list = listOf(['ana', 'ben']);
    list.give(['ana']);
    list.happens({ kind: 'fingers', down: 1 });
    list.draw();
    expect(list.shown()).toStrictEqual(['ana', 'ben']);
    list.happens({ kind: 'fingers', down: 0 }, { kind: 'tapLanded' });
    list.draw();
    expect(list.shown()).toStrictEqual(['ana']);
  });

  it('isn’t one when only what an item says changes', () => {
    const shows = [{ id: 'ana', owes: 1 }];
    const now = { items: [{ id: 'ana', owes: 2 }], atRest: true, shows };
    expect(nextDue(shows, now)).toBe(shows);
  });

  it('stays the same one while it waits to be drawn, though what an item says changes', () => {
    const shows = [{ id: 'ana', owes: 1 }];
    const due = [{ id: 'ben', owes: 1 }];
    expect(nextDue(due, { items: [{ id: 'ben', owes: 2 }], atRest: true, shows })).toBe(due);
  });
});

describe('a press that ends', () => {
  it('waits for its tap to land once the last finger lifts, not the first', () => {
    const list = listOf(['ana', 'ben']);
    list.happens({ kind: 'fingers', down: 2 }, { kind: 'fingers', down: 1 }, { kind: 'tapLanded' });
    expect(list.atRest()).toBe(false);
    list.happens({ kind: 'fingers', down: 0 });
    expect(list.atRest()).toBe(false);
    list.happens({ kind: 'tapLanded' });
    expect(list.atRest()).toBe(true);
  });

  it('keeps the page from rest when a second press lands before its tap has', () => {
    const list = listOf(['ana', 'ben']);
    list.happens(
      { kind: 'fingers', down: 1 },
      { kind: 'fingers', down: 0 },
      { kind: 'fingers', down: 1 },
      { kind: 'tapLanded' },
    );
    expect(list.atRest()).toBe(false);
  });

  it('counts a pen that also sends touches as one press, whichever ends first', () => {
    const list = listOf(['ana', 'ben']);
    list.happens({ kind: 'pressed', pointer: 3 }, { kind: 'fingers', down: 1 });
    list.happens({ kind: 'letGo', pointer: 3 });
    expect(list.atRest()).toBe(false);
    list.happens({ kind: 'fingers', down: 0 }, { kind: 'tapLanded' });
    expect(list.atRest()).toBe(true);
  });

  it('counts a pointer pressed twice, with no lift heard between, as lifted once it lifts', () => {
    const list = listOf(['ana']);
    list.happens({ kind: 'pressed', pointer: 1 }, { kind: 'pressed', pointer: 1 });
    list.happens({ kind: 'letGo', pointer: 1 }, { kind: 'tapLanded' });
    expect(list.atRest()).toBe(true);
  });

  it('expects no tap from a pointer that never pressed, such as a mouse passing over', () => {
    const list = listOf(['ana']);
    list.happens({ kind: 'letGo', pointer: 1 });
    expect(list.atRest()).toBe(true);
  });
});
