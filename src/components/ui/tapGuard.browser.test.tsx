// SPIKE (#442), not for merge: evidence for the tap guard, in Chromium and WebKit. Each test
// installs the guard on the page with a fake clock, which stands still until the test advances it,
// so "within 500 ms" never races the machine's speed.

import { assert, describe, expect, it, onTestFinished, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { cdp, server, userEvent, type Locator } from 'vitest/browser';

import { ItemList } from '@/../app/r/[room]/_room-view/_item-list/ItemList';
import { fakePageHide } from '@/../app/r/[room]/_room-view/pageHide.testing';
import { fakeViewerLocale } from '@/../app/r/[room]/_room-view/viewerLocale.testing';
import { amountSchema } from '@/domain/money/amount';
import { currencyCodeSchema, defaultCurrencyCode } from '@/domain/money/currency';
import { type ReceiptItem, itemIdSchema } from '@/domain/receipt/roomSnapshot';
import { personIdFor } from '@/domain/receipt/roomSnapshot.testing';
import { fakeScheduler } from '@/utils/scheduler.testing';
import { parsedFieldGenericSchema } from '@/utils/schemas/parsedFieldGeneric';

import { atScrollWhere, CallerOfSheet, sheetRises } from './Sheet.testing';
import { installTapGuard, type Readiness } from './tapGuard';
import { rectReadiness, type RectReadinessOptions } from './tapReadiness';
import { eventReadiness } from './tapReadinessByEvents';

const title = 'There’s already an account named Bob. Is that you?';

/** Installs the guard over `strategy`, with a clock that stands still until `clock.advance`. */
function guarded(strategy: 'rect' | 'events' = 'rect', options: RectReadinessOptions = {}) {
  const clock = fakeScheduler();
  const rect = rectReadiness(document, clock, window, options);
  const readiness: Readiness = strategy === 'rect' ? rect : eventReadiness(document, clock);
  const ignored = vi.fn();
  const stop = installTapGuard(window, readiness, clock, ignored);
  onTestFinished(() => {
    stop();
    rect.stop();
    readiness.stop();
  });
  return { clock, ignored, still: rect.still, cost: rect.cost };
}

async function renderRisenSheet(onTap = vi.fn(), content?: React.ReactNode) {
  const risen = sheetRises();
  const onClose = vi.fn();
  const screen = await render(
    <CallerOfSheet title={title} applies="nothing" onClose={onClose} onGone={vi.fn()}>
      {content ?? <button onClick={onTap}>Yes, I’m Bob</button>}
    </CallerOfSheet>,
  );
  await risen;
  return { screen, onTap, onClose, yes: screen.getByRole('button', { name: 'Yes, I’m Bob' }) };
}

describe('the tap guard on a sheet', () => {
  it('ignores a tap on a control in a sheet that has just risen, and takes one 500 ms after it settled', async () => {
    const { clock, ignored, still } = guarded();
    const { yes, onTap } = await renderRisenSheet();
    await still();
    await userEvent.click(yes);
    expect(onTap).not.toHaveBeenCalled();
    expect(ignored).toHaveBeenCalledTimes(1);
    clock.advance(499);
    await userEvent.click(yes);
    expect(onTap).not.toHaveBeenCalled();
    clock.advance(1);
    await userEvent.click(yes);
    expect(onTap).toHaveBeenCalledTimes(1);
  });

  it('leaves focus where it was, on the sheet’s close button, after a tap it ignores', async () => {
    guarded();
    const { yes, screen } = await renderRisenSheet();
    await userEvent.click(yes);
    await expect.element(screen.getByRole('button', { name: 'Close' })).toHaveFocus();
  });

  it('ignores a tap on the scrim of a sheet that has just risen, then closes on one 500 ms later', async () => {
    const { clock, still } = guarded();
    const { screen, onClose } = await renderRisenSheet();
    await still();
    const sheet = screen.getByRole('dialog', { name: title });
    await userEvent.click(sheet, { position: { x: 8, y: 8 }, force: true });
    expect(onClose).not.toHaveBeenCalled();
    clock.advance(500);
    await userEvent.click(sheet, { position: { x: 8, y: 8 }, force: true });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('acts at once on Enter on a control the same tap would wait for', async () => {
    guarded();
    const { yes, onTap } = await renderRisenSheet();
    yes.element().focus();
    await userEvent.keyboard('{Enter}');
    expect(onTap).toHaveBeenCalledTimes(1);
  });

  it('acts at once on a click with no press behind it, as #435’s mid-rise test sends', async () => {
    guarded();
    const { yes, onTap } = await renderRisenSheet();
    (yes.element() as HTMLElement).click();
    expect(onTap).toHaveBeenCalledTimes(1);
  });

  it('closes at once on Escape while a tap would wait', async () => {
    guarded();
    const { onClose } = await renderRisenSheet();
    await userEvent.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('scrolls the sheet’s content at the wheel while a tap would wait', async () => {
    guarded();
    const { screen } = await renderRisenSheet(
      vi.fn(),
      <>
        <button>Yes, I’m Bob</button>
        <div className="h-[200vh]" />
      </>,
    );
    const content = screen.getByRole('region', { name: title }).element();
    await userEvent.wheel(content, { delta: { y: 300 } });
    await expect.poll(() => content.scrollTop).toBeGreaterThan(0);
  });

  it('ignores a tap on a control the person’s own scroll just brought under the pointer, as rule 4 reads', async () => {
    const { clock, still } = guarded();
    const onTap = vi.fn();
    const { screen } = await renderRisenSheet(
      vi.fn(),
      <>
        <div className="h-[60vh]" />
        <button onClick={onTap}>Further down</button>
        <div className="h-[200vh]" />
      </>,
    );
    await still();
    clock.advance(1000);
    const content = screen.getByRole('region', { name: title }).element();
    const stopped = new Promise((resolve) =>
      content.addEventListener('scrollend', resolve, { once: true }),
    );
    await userEvent.wheel(content, { delta: { y: 200 } });
    await stopped;
    await still();
    await userEvent.click(screen.getByRole('button', { name: 'Further down' }));
    expect(onTap).not.toHaveBeenCalled();
  });

  it('takes that tap when the person’s own scrolls don’t count as moves', async () => {
    const { clock, still } = guarded('rect', { ownScrollsCount: false });
    const onTap = vi.fn();
    const { screen } = await renderRisenSheet(
      vi.fn(),
      <>
        <div className="h-[60vh]" />
        <button onClick={onTap}>Further down</button>
        <div className="h-[200vh]" />
      </>,
    );
    await still();
    clock.advance(1000);
    const content = screen.getByRole('region', { name: title }).element();
    const stopped = new Promise((resolve) =>
      content.addEventListener('scrollend', resolve, { once: true }),
    );
    await userEvent.wheel(content, { delta: { y: 200 } });
    await stopped;
    await still();
    await userEvent.click(screen.getByRole('button', { name: 'Further down' }));
    expect(onTap).toHaveBeenCalledTimes(1);
  });

  // `cdp()`'s touches are Chromium's alone.
  it.skipIf(server.browser === 'webkit')(
    'swipes the sheet away from a press on a control a tap would wait for',
    async () => {
      guarded();
      const { yes, onClose } = await renderRisenSheet();
      await drag(yes, window.innerHeight);
      await expect.poll(() => onClose.mock.calls.length).toBe(1);
    },
  );

  // `cdp()`'s mouse is Chromium's alone.
  it.skipIf(server.browser === 'webkit')(
    // Found: Chromium still matches `:active` after `pointerdown`'s default is prevented, so rule 7
    // ("no press tint for a tap it ignores") needs the guard to mark the control, and the press
    // styles to skip a marked one. Kept as evidence of what the browser does.
    'still shows the press on a control while ignoring its tap, in Chromium',
    async () => {
      guarded();
      const { yes } = await renderRisenSheet();
      const { x, y } = middle(yes);
      await cdp().send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
      await cdp().send('Input.dispatchMouseEvent', {
        type: 'mousePressed',
        x,
        y,
        button: 'left',
        clickCount: 1,
      });
      const pressedShows = yes.element().matches(':active');
      await cdp().send('Input.dispatchMouseEvent', {
        type: 'mouseReleased',
        x,
        y,
        button: 'left',
        clickCount: 1,
      });
      expect(pressedShows).toBe(true);
    },
  );

  it('lets a tap through to the page under the sheet as it slides away, by positions alone', async () => {
    const { clock, still } = guarded();
    const onPage = vi.fn();
    const onClose = vi.fn();
    const risen = sheetRises();
    const screen = await render(
      <>
        <button className="fixed bottom-2 left-2 h-16 w-64" onClick={onPage}>
          On the page
        </button>
        <CallerOfSheet title={title} applies="nothing" onClose={onClose} onGone={vi.fn()}>
          <div className="h-64" />
        </CallerOfSheet>
      </>,
    );
    await risen;
    await still();
    clock.advance(1000);
    const pageButton = screen.getByRole('button', { name: 'On the page' }).element();
    const sheet = screen.getByRole('dialog', { name: title }).element();
    const panel = sheet.querySelector('[data-sheet-panel]');
    assert(panel !== null);
    const midSlide = atScrollWhere(
      () => sheet.hasAttribute('data-leaving'),
      () => {
        const box = pageButton.getBoundingClientRect();
        const x = box.left + box.width / 2;
        const y = box.top + box.height / 2;
        const covered = panel.getBoundingClientRect().top < box.top;
        const hit = document.elementFromPoint(x, y);
        // Sent by hand: no `userEvent` lands at a point in a slide (#428).
        hit?.dispatchEvent(
          new PointerEvent('pointerdown', {
            bubbles: true,
            isPrimary: true,
            clientX: x,
            clientY: y,
          }),
        );
        hit?.dispatchEvent(
          new PointerEvent('pointerup', { bubbles: true, isPrimary: true, clientX: x, clientY: y }),
        );
        hit?.dispatchEvent(
          new MouseEvent('click', { bubbles: true, detail: 1, clientX: x, clientY: y }),
        );
        return { covered, hitsThePage: hit === pageButton };
      },
      { waitingFor: 'the sheet starting to slide away' },
    );
    await userEvent.keyboard('{Escape}');
    expect(await midSlide).toStrictEqual({ covered: true, hitsThePage: true });
    // The page's button took a tap the person aimed at the sheet they could still see: the leaving
    // sheet is inert, so the hit passes through it. sheetUncovering.ts holds it back.
    expect(onPage).toHaveBeenCalledTimes(1);
  });
});

describe('the tap guard on the item list', () => {
  const euro = currencyCodeSchema.decode('EUR');
  const alex = { id: personIdFor('alex'), name: 'Alex', number: null, colorIdx: 0 } as const;
  function item(id: string, name: string): ReceiptItem {
    return {
      id: itemIdSchema.parse(id),
      name,
      en: '',
      eur: parsedFieldGenericSchema(amountSchema(defaultCurrencyCode)).parse(3),
      claims: {},
    };
  }
  const tortilla = item('item-0', 'Tortilla');
  const bread = item('item-1', 'Bread');
  const cake = item('item-9', 'Cake');

  async function renderList(onClaim = vi.fn()) {
    const props = {
      participants: [alex],
      activeId: alex.id,
      editing: false,
      currency: euro,
      total: 6,
      filter: 'all',
      onClaim,
      onClaimAll: vi.fn(),
      onUpdate: vi.fn(),
      onDelete: vi.fn(),
    } as const;
    const screen = await render(<ItemList items={[tortilla, bread]} {...props} />, {
      wrapper: fakeViewerLocale({ within: fakePageHide().wrapper }).wrapper,
    });
    return {
      screen,
      onClaim,
      bread: screen.getByRole('button', { name: 'Bread', exact: true }),
      // Another phone adds an item above, as the room's order puts it.
      addAbove: () => screen.rerender(<ItemList items={[cake, tortilla, bread]} {...props} />),
      // Another phone claims Bread, which changes the row in place.
      claimElsewhere: () =>
        screen.rerender(
          <ItemList
            items={[tortilla, { ...bread, claims: { [personIdFor('sam')]: true } }]}
            {...props}
          />,
        ),
    };
  }

  it('ignores a tap on a row another phone’s item just pushed down, and takes one 500 ms later', async () => {
    const { clock, still } = guarded();
    const list = await renderList();
    // The sampler must have seen the new rows before the clock moves, or it stamps them later.
    await still();
    clock.advance(1000);
    await list.addAbove();
    await still();
    await userEvent.click(list.bread);
    expect(list.onClaim).not.toHaveBeenCalled();
    clock.advance(500);
    await userEvent.click(list.bread);
    expect(list.onClaim).toHaveBeenCalledTimes(1);
  });

  it('takes a tap at once on a row another phone changed in place, without moving it', async () => {
    const { clock, still } = guarded();
    const list = await renderList();
    // The sampler must have seen the new rows before the clock moves, or it stamps them later.
    await still();
    clock.advance(1000);
    await list.claimElsewhere();
    await still();
    await userEvent.click(list.bread);
    expect(list.onClaim).toHaveBeenCalledTimes(1);
  });

  it('misses that push by events alone: the row takes the tap at once', async () => {
    const { clock, still } = guarded('events');
    const list = await renderList();
    await still();
    clock.advance(1000);
    await list.addAbove();
    await userEvent.click(list.bread);
    // The wrong answer, kept as evidence: nothing the row or its ancestors heard says it moved.
    expect(list.onClaim).toHaveBeenCalledTimes(1);
  });
});

describe('what the browser’s observers report of a move', () => {
  it('reports nothing from ResizeObserver or IntersectionObserver when a visible control slides 40 px', async () => {
    const screen = await render(<button className="m-8">Slides</button>);
    const button = screen.getByRole('button').element() as HTMLElement;
    const resized = vi.fn();
    const intersected = vi.fn();
    const resizes = new ResizeObserver(resized);
    const intersections = new IntersectionObserver(intersected, { threshold: [0, 0.5, 1] });
    resizes.observe(button);
    intersections.observe(button);
    // Each reports once as it starts observing.
    await expect
      .poll(() => [resized.mock.calls.length, intersected.mock.calls.length])
      .toStrictEqual([1, 1]);
    button.style.transform = 'translateY(40px)';
    button.style.marginTop = '72px';
    // Two frames for either to report.
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect([resized.mock.calls.length, intersected.mock.calls.length]).toStrictEqual([1, 1]);
    resizes.disconnect();
    intersections.disconnect();
  });
});

describe('what sampling costs', () => {
  it('reads 600 controls’ boxes in a frame', async () => {
    const { still, cost } = guarded();
    const screen = await render(
      <div className="h-64 overflow-y-auto" data-testid="scroller">
        {Array.from({ length: 600 }, (_, index) => (
          <button key={index} className="block h-8">
            Item {index}
          </button>
        ))}
      </div>,
    );
    await still();
    const before = cost();
    const scroller = screen.getByTestId('scroller').element();
    scroller.scrollTop = 400;
    await still();
    const after = cost();
    const samples = after.samples - before.samples;
    const perSample = (after.ms - before.ms) / samples;
    // Measured 2026-12-16, headless on the sandbox: 1.13 ms a sample in Chromium, 0.67 ms in WebKit,
    // 3 samples for one scroll. A phone is several times slower.
    expect(samples).toBeGreaterThan(0);
    expect(perSample).toBeLessThan(16);
  });
});

/** The middle of what `locator` finds, where it is now. */
function middle(locator: Locator) {
  const box = locator.element().getBoundingClientRect();
  return { x: Math.round(box.left + box.width / 2), y: Math.round(box.top + box.height / 2) };
}

/** Drags a finger from the middle of `from` down by `distance` px, as Sheet.browser.test.tsx does. */
async function drag(from: Locator, distance: number, milliseconds = 100) {
  const { x, y } = middle(from);
  const steps = 10;
  const start = (performance.timeOrigin + performance.now()) / 1000;
  const at = (step: number) => start + (milliseconds * step) / steps / 1000;
  const touch = (
    type: 'touchStart' | 'touchMove' | 'touchEnd',
    point: { x: number; y: number } | undefined,
    timestamp: number,
  ) =>
    cdp().send('Input.dispatchTouchEvent', {
      type,
      touchPoints: point === undefined ? [] : [point],
      timestamp,
    });
  await touch('touchStart', { x, y }, at(0));
  for (let step = 1; step <= steps; step += 1) {
    await touch('touchMove', { x, y: y + Math.round((distance * step) / steps) }, at(step));
  }
  await touch('touchEnd', undefined, at(steps + 1));
}
