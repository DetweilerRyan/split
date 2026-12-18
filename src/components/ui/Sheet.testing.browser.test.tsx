import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { render } from 'vitest-browser-react';

import { fakeScheduler } from '@/utils/scheduler.testing';

import { atScrollWhere, CallerOfSheet, sheetRises } from './Sheet.testing';

// The sheet's helpers on simulated time, as a browser test runs them: each gives up only when the
// clock the test passes says so. Their tests on real time are in
// Sheet.testing.motion.browser.test.tsx.

/** A list that scrolls, and a way to scroll it to `top` at once. */
async function renderList() {
  const screen = await render(
    <section aria-label="List" className="h-24 overflow-y-auto">
      <div className="h-[1000px]" />
    </section>,
  );
  const list = screen.getByRole('region', { name: 'List' }).element();
  return {
    scrollTo: (top: number) => list.scrollTo({ top, behavior: 'instant' }),
  };
}

/**
 * A page taller than the screen, and a way to scroll it to `top` at once. It's scrolled back to the
 * top once the test ends.
 */
async function renderLongPage() {
  await render(<div className="h-[300dvh]" />);
  onTestFinished(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  return { scrollTo: (top: number) => window.scrollTo({ top, behavior: 'instant' }) };
}

/** Resolves once a scroll of the page itself ends: its next `scrollend`, sent to the document. */
function pageScrollEnds() {
  return new Promise((resolve) => {
    // oxlint-disable-next-line motion/no-real-time -- the end of an instant scroll the test makes, which comes on simulated time too.
    document.addEventListener('scrollend', resolve, { once: true });
  });
}

describe('atScrollWhere', () => {
  it('rejects, naming what it waited for, only once the test’s clock passes its limit, and stops listening', async () => {
    const list = await renderList();
    const clock = fakeScheduler();
    const ready = vi.fn(() => false);
    const act = vi.fn();
    const waited = atScrollWhere(ready, act, {
      waitingFor: 'the list scrolled past its end',
      scheduler: clock,
      withinMs: 100,
    });
    clock.advance(99);
    expect(clock.pending()).toBe(1);
    clock.advance(1);
    await expect(waited).rejects.toThrow(
      'No scroll came within 100 ms: the list scrolled past its end.',
    );
    const scrolled = atScrollWhere(
      () => true,
      () => undefined,
      { waitingFor: 'the scroll the test made', scheduler: clock },
    );
    list.scrollTo(200);
    await scrolled;
    expect(ready).not.toHaveBeenCalled();
    expect(act).not.toHaveBeenCalled();
  });

  it('stops the test’s clock once its scroll comes', async () => {
    const list = await renderList();
    const clock = fakeScheduler();
    const waited = atScrollWhere(
      () => true,
      () => 'acted',
      { waitingFor: 'any scroll', scheduler: clock },
    );
    list.scrollTo(200);
    await expect(waited).resolves.toBe('acted');
    expect(clock.pending()).toBe(0);
  });
});

describe('sheetRises', () => {
  it('resolves at the end of a scroll, and stops the test’s clock', async () => {
    const list = await renderList();
    const clock = fakeScheduler();
    const risen = sheetRises({ scheduler: clock });
    list.scrollTo(200);
    await risen;
    expect(clock.pending()).toBe(0);
  });

  it('resolves once a sheet has risen under reduced motion', async () => {
    const clock = fakeScheduler();
    const risen = sheetRises({ scheduler: clock });
    const screen = await render(
      <CallerOfSheet title="Split the bill?" applies="nothing" onClose={vi.fn()} onGone={vi.fn()}>
        <p>Everyone pays for what they had.</p>
      </CallerOfSheet>,
    );
    await risen;
    expect(clock.pending()).toBe(0);
    await expect.element(screen.getByRole('dialog', { name: 'Split the bill?' })).toBeInViewport();
  });

  it('waits on through the end of a scroll of the page itself', async () => {
    const list = await renderList();
    const { scrollTo } = await renderLongPage();
    const clock = fakeScheduler();
    const risen = sheetRises({ scheduler: clock });
    const pageEnded = pageScrollEnds();
    scrollTo(200);
    await pageEnded;
    expect(clock.pending()).toBe(1);
    list.scrollTo(200);
    await risen;
    expect(clock.pending()).toBe(0);
  });

  it('rejects only once the test’s clock passes its limit', async () => {
    const clock = fakeScheduler();
    const risen = sheetRises({ scheduler: clock, withinMs: 100 });
    clock.advance(99);
    expect(clock.pending()).toBe(1);
    clock.advance(1);
    await expect(risen).rejects.toThrow("The sheet didn't finish rising within 100 ms.");
  });
});
