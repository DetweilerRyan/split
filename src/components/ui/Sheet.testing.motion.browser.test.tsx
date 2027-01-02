import { assert, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { type Locator } from 'vitest/browser';

import { createScheduler } from '@/utils/scheduler';

import { untilOpen, wheelOver } from './Sheet.motion.testing';
import { openSheetPage, rows } from './Sheet.page.testing';
import { atScrollWhere } from './Sheet.testing';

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

/** Resolves at the page's next scroll, through `atScrollWhere` itself. */
function nextScroll() {
  return atScrollWhere(
    () => true,
    () => undefined,
    { waitingFor: 'the scroll the test made', scheduler: createScheduler(window) },
  );
}

/**
 * Makes the pointer's next move to `target` land on what's under it, as a move WebKit repeats lands on
 * something else. Gives what says whether Playwright took that move for a miss: it keeps the
 * `mousemove` of a miss from the page, and lets any other through.
 */
function missedByTheNextMove(target: Locator) {
  const element = target.element();
  assert(element instanceof HTMLElement);
  let missed = false;
  function miss() {
    let heard = false;
    function hear() {
      heard = true;
    }
    element.style.pointerEvents = 'none';
    window.addEventListener('mousemove', hear, { capture: true });
    // The `mousemove` comes in the same task as this `pointermove`, so it has been by the next.
    createScheduler(window).after(0, () => {
      window.removeEventListener('mousemove', hear, { capture: true });
      element.style.pointerEvents = '';
      missed = !heard;
    });
  }
  element.addEventListener('pointermove', miss, { once: true });
  return () => missed;
}

describe('wheelOver', () => {
  it('scrolls a sheet’s content and leaves the sheet open, though the pointer’s first move misses', async () => {
    const { sheet, heading, onClose } = await openSheetPage({ content: rows });
    const openTop = await untilOpen(heading);
    const row = sheet.getByText('Row 5', { exact: true });
    const missed = missedByTheNextMove(row);
    await wheelOver(row, 300);
    await expect.element(sheet.getByText('Row 1', { exact: true })).not.toBeInViewport();
    expect(heading.element().getBoundingClientRect().top).toBe(openTop);
    expect(onClose).not.toHaveBeenCalled();
    expect(missed(), 'Playwright took no move for a miss, so it never tried again.').toBe(true);
  });
});

describe('atScrollWhere', () => {
  it('rejects, naming what it waited for, when no scroll it waits for comes, and stops listening', async () => {
    const list = await renderList();
    const ready = vi.fn(() => false);
    const act = vi.fn();
    const waited = atScrollWhere(ready, act, {
      waitingFor: 'the list scrolled past its end',
      scheduler: createScheduler(window),
      withinMs: 100,
    });
    await expect(waited).rejects.toThrow(
      'No scroll came within 100 ms: the list scrolled past its end.',
    );
    const scrolled = nextScroll();
    list.scrollTo(200);
    await scrolled;
    expect(ready).not.toHaveBeenCalled();
    expect(act).not.toHaveBeenCalled();
  });

  it('rejects with what its action throws, and stops listening', async () => {
    const list = await renderList();
    const ready = vi.fn(() => true);
    const waited = atScrollWhere(
      ready,
      () => {
        throw new Error('The action broke.');
      },
      { waitingFor: 'any scroll', scheduler: createScheduler(window) },
    );
    list.scrollTo(200);
    await expect(waited).rejects.toThrow('The action broke.');
    const scrolled = nextScroll();
    list.scrollTo(400);
    await scrolled;
    expect(ready).toHaveBeenCalledOnce();
  });
});
