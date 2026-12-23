import { describe, expect, it } from 'vitest';

import type { PageEvent } from './restOfPage';
import { stillPage } from './restOfPage.testing';

/** What keeps a page from rest, and what ends it. */
const reasons: readonly {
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

describe('a page', () => {
  it.each(reasons)('isn’t at rest while $reason, and is once it ends', ({ starts, ends }) => {
    const page = stillPage();
    expect(page.atRest()).toBe(true);
    page.happens(starts);
    expect(page.atRest()).toBe(false);
    page.happens(...ends);
    expect(page.atRest()).toBe(true);
  });

  it('isn’t at rest until every reason has ended', () => {
    const page = stillPage();
    page.happens(...reasons.map(({ starts }) => starts));
    for (const { ends } of reasons) {
      expect(page.atRest()).toBe(false);
      page.happens(...ends);
    }
    expect(page.atRest()).toBe(true);
  });

  it('says only when the answer changes', () => {
    const page = stillPage();
    page.happens({ kind: 'fingers', down: 1 }, { kind: 'fingers', down: 2 }, { kind: 'scrolled' });
    expect(page.heard()).toStrictEqual([false]);
    page.happens({ kind: 'scrollEnded' }, { kind: 'fingers', down: 0 }, { kind: 'tapLanded' });
    expect(page.heard()).toStrictEqual([false, true]);
  });

  it('waits for nothing once it’s no longer followed', () => {
    const page = stillPage();
    page.happens({ kind: 'fingers', down: 1 }, { kind: 'scrolled' }, { kind: 'fingers', down: 0 });
    expect(page.waiting()).toBe(2);
    page.stop();
    expect(page.waiting()).toBe(0);
  });
});

describe('a press that ends', () => {
  it('waits for its tap to land once the last finger lifts, not the first', () => {
    const page = stillPage();
    page.happens({ kind: 'fingers', down: 2 }, { kind: 'fingers', down: 1 }, { kind: 'tapLanded' });
    expect(page.atRest()).toBe(false);
    page.happens({ kind: 'fingers', down: 0 });
    expect(page.atRest()).toBe(false);
    page.happens({ kind: 'tapLanded' });
    expect(page.atRest()).toBe(true);
  });

  it('is over 150 ms after it lifts when no tap lands, however long it was', () => {
    const page = stillPage();
    page.happens({ kind: 'fingers', down: 1 });
    page.passes(60_000);
    expect(page.atRest()).toBe(false);
    page.happens({ kind: 'fingers', down: 0 });
    page.passes(149);
    expect(page.atRest()).toBe(false);
    page.passes(1);
    expect(page.atRest()).toBe(true);
  });

  it('keeps the page from rest when a second press lands before its tap has', () => {
    const page = stillPage();
    page.happens({ kind: 'fingers', down: 1 }, { kind: 'fingers', down: 0 });
    page.passes(100);
    page.happens({ kind: 'fingers', down: 1 });
    page.passes(1000);
    expect(page.atRest()).toBe(false);
    page.happens({ kind: 'fingers', down: 0 });
    // Not the first lift's own 150 ms, which has ended.
    page.passes(149);
    expect(page.atRest()).toBe(false);
    page.passes(1);
    expect(page.atRest()).toBe(true);
  });

  it('counts a pen that also sends touches as one press, whichever ends first', () => {
    const page = stillPage();
    page.happens({ kind: 'pressed', pointer: 3 }, { kind: 'fingers', down: 1 });
    page.happens({ kind: 'letGo', pointer: 3 });
    expect(page.atRest()).toBe(false);
    page.happens({ kind: 'fingers', down: 0 }, { kind: 'tapLanded' });
    expect(page.atRest()).toBe(true);
  });

  it('counts a pointer pressed twice, with no lift heard between, as lifted once it lifts', () => {
    const page = stillPage();
    page.happens({ kind: 'pressed', pointer: 1 }, { kind: 'pressed', pointer: 1 });
    page.happens({ kind: 'letGo', pointer: 1 }, { kind: 'tapLanded' });
    expect(page.atRest()).toBe(true);
  });

  it('is over when a later press lifts, though an earlier pen’s lift was never heard', () => {
    const page = stillPage();
    page.happens({ kind: 'pressed', pointer: 3 }, { kind: 'pressed', pointer: 4 });
    page.happens({ kind: 'letGo', pointer: 4 }, { kind: 'tapLanded' });
    expect(page.atRest()).toBe(true);
  });

  it('follows only the later of a mouse and a pen pressed together', () => {
    const page = stillPage();
    const [mouse, pen] = [1, 3];
    page.happens({ kind: 'pressed', pointer: mouse }, { kind: 'pressed', pointer: pen });
    page.happens({ kind: 'letGo', pointer: mouse }, { kind: 'tapLanded' });
    expect(page.atRest()).toBe(false);
    page.happens({ kind: 'letGo', pointer: pen }, { kind: 'tapLanded' });
    expect(page.atRest()).toBe(true);
  });

  it('expects no tap from a pointer that never pressed, such as a mouse passing over', () => {
    const page = stillPage();
    page.happens({ kind: 'letGo', pointer: 1 });
    expect(page.atRest()).toBe(true);
  });
});

describe('a scroll that the browser never says has ended', () => {
  it.each([
    { browser: 'one that would usually say', scrollEndSaid: true, ms: 1000 },
    { browser: 'one that never says', scrollEndSaid: false, ms: 150 },
  ])('is over $ms ms after it last moved, on $browser', ({ scrollEndSaid, ms }) => {
    const page = stillPage({ scrollEndSaid });
    page.happens({ kind: 'scrolled' });
    page.passes(ms - 1);
    page.happens({ kind: 'scrolled' });
    page.passes(ms - 1);
    expect(page.atRest()).toBe(false);
    page.passes(1);
    expect(page.atRest()).toBe(true);
  });

  it('is over too when it last moved after the browser said it had ended', () => {
    const page = stillPage();
    page.happens({ kind: 'scrolled' }, { kind: 'scrollEnded' }, { kind: 'scrolled' });
    page.passes(999);
    expect(page.atRest()).toBe(false);
    page.passes(1);
    expect(page.atRest()).toBe(true);
  });

  it('leaves the page from rest while a finger that scrolled it stays down', () => {
    const page = stillPage();
    page.happens({ kind: 'fingers', down: 1 }, { kind: 'scrolled' });
    page.passes(60_000);
    expect(page.atRest()).toBe(false);
  });
});
