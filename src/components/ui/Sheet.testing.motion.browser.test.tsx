import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';

import { createScheduler } from '@/utils/scheduler';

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
