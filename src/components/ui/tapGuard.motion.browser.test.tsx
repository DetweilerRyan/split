import { startTransition, useState, ViewTransition } from 'react';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { commands, userEvent } from 'vitest/browser';

import { createScheduler } from '@/utils/scheduler';

import { atScrollWhere, CallerOfSheet, sheetRises } from './Sheet.testing';
import { whenTakesTaps } from './tapGuard';
import { guardTaps } from './tapGuard.testing';

// The guard on real time, as a person meets it: real slides, real view transitions, a real clock.

/** How long a control must stay still before it takes a tap: #441's 500 ms. */
const HOLD_MS = 500;

/** How much later than its hold a test lets the guard take a tap, for frames and a loaded machine. */
const SLACK_MS = 300;

/**
 * Resolves after `ms` of real time: the guard's hold, which these tests check a person meets, as
 * the owner asked on #441.
 */
function wait(ms: number) {
  // oxlint-disable-next-line motion/no-wait -- The time itself is under test: the tap guard's 500 ms on a real clock, with real waits, as the owner asked on #441.
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** A page with a button that opens a sheet asking "Is that you?", and `onYes` for its answer. */
function Opener({ onYes }: { readonly onYes: () => void }) {
  const [up, setUp] = useState(false);
  return (
    <>
      <button onClick={() => setUp(true)}>Change who you are</button>
      {up && (
        <CallerOfSheet title="Is that you?" applies="nothing" onClose={vi.fn()} onGone={vi.fn()}>
          <button onClick={onYes}>Yes, I’m Bob</button>
        </CallerOfSheet>
      )}
    </>
  );
}

/** The middle of `element` on screen. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a DOM element.
function middleOf(element: Element) {
  const box = element.getBoundingClientRect();
  return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
}

/**
 * Presses and lifts at `point`, on what the browser finds there, as a mouse does, and returns what
 * it found. Not `userEvent`, which waits for what it taps to stop moving.
 */
function tapAt(point: { readonly x: number; readonly y: number }) {
  const hit = document.elementFromPoint(point.x, point.y);
  const press = { bubbles: true, cancelable: true, isPrimary: true, pointerType: 'mouse' };
  hit?.dispatchEvent(new PointerEvent('pointerdown', { ...press, ...pointAt(point) }));
  hit?.dispatchEvent(new PointerEvent('pointerup', { ...press, ...pointAt(point) }));
  hit?.dispatchEvent(new MouseEvent('click', { ...press, detail: 1, ...pointAt(point) }));
  return hit;
}

/** The guard on the page's own clock and timers. */
function guarded() {
  return guardTaps(createScheduler(window));
}

/** Whether a sheet that's leaving still covers the point `x`, `y`. */
function sheetCovers(x: number, y: number) {
  const panel = document.querySelector('[data-tap-layer="cover"]');
  if (panel?.closest('[data-leaving]') === null || panel === null) return false;
  const box = panel.getBoundingClientRect();
  return x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;
}

/** Whether a sheet that's leaving still covers any of `element`, as the guard reads a cover. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a DOM element.
function sheetCoversAnyOf(element: Element) {
  const panel = document.querySelector('[data-tap-layer="cover"]');
  if (panel?.closest('[data-leaving]') === null || panel === null) return false;
  const box = element.getBoundingClientRect();
  const cover = panel.getBoundingClientRect();
  return cover.top < box.bottom && cover.bottom > box.top;
}

/** A pointer event's place on screen, at `point`. */
function pointAt(point: { readonly x: number; readonly y: number }) {
  return { clientX: point.x, clientY: point.y };
}

describe('the tap guard as a sheet slides away', () => {
  it('lets nothing the leaving sheet still covers take a tap', async () => {
    const onBread = vi.fn();
    function Page() {
      const [sheetUp, setSheetUp] = useState(true);
      return (
        <div className="flex h-dvh flex-col justify-end">
          <button className="h-16 w-full" onClick={onBread}>
            Claim the bread
          </button>
          {sheetUp && (
            <CallerOfSheet
              title="Who are you on this bill?"
              applies="nothing"
              onClose={vi.fn()}
              onGone={() => setSheetUp(false)}
            >
              {/* Tall, so it covers the bread for most of its slide. */}
              <p className="h-[80dvh]">Pick yourself.</p>
            </CallerOfSheet>
          )}
        </div>
      );
    }
    guarded();
    const screen = await render(<Page />);
    const sheet = screen.getByRole('dialog', { name: 'Who are you on this bill?' });
    const close = sheet.getByRole('button', { name: 'Close' });
    await expect.element(close).toBeInViewport({ ratio: 1 });
    const bread = screen.getByRole('button', { name: 'Claim the bread' }).element();
    const point = middleOf(bread);
    // At the first scroll of the leaving sheet that still covers the bread: where the browser sends
    // a tap there, and a press and its click sent to it, as a mouse's are. Not `userEvent`, whose
    // round trip lets the slide end first (#428), as Sheet's tests say.
    const midSlide = atScrollWhere(
      () => sheetCovers(point.x, point.y),
      () => tapAt(point) === bread,
      {
        waitingFor: 'a scroll of the leaving sheet that still covers the bread',
        scheduler: createScheduler(window),
      },
    );
    // Escape closes it at once, though its close button is still too new to take a tap.
    await userEvent.keyboard('{Escape}');
    // The sheet is inert as it leaves, so the browser sends the tap to the bread beneath.
    expect(await midSlide).toBe(true);
    await expect.element(sheet).not.toBeInTheDocument();
    expect(onBread).not.toHaveBeenCalled();
  });
});

describe('the tap guard as a sheet rises', () => {
  it('ignores a tap on a control in a sheet still rising, and takes one 500 ms after it stops', async () => {
    const onYes = vi.fn();
    const screen = await render(<Opener onYes={onYes} />);
    guarded();
    const risen = sheetRises({ scheduler: createScheduler(window) });
    function yes() {
      return [...document.querySelectorAll('button')].find(
        (button) => button.textContent === 'Yes, I’m Bob',
      );
    }
    // At the first scroll of the rise with the answer wholly on screen, a tap where it is.
    const midRise = atScrollWhere(
      () => {
        const box = yes()?.getBoundingClientRect();
        return box !== undefined && box.top >= 0 && box.bottom <= window.innerHeight;
      },
      () => {
        const answer = yes();
        return answer !== undefined && tapAt(middleOf(answer)) === answer;
      },
      {
        waitingFor: 'a scroll of the rising sheet with its answer on screen',
        scheduler: createScheduler(window),
      },
    );
    await userEvent.click(screen.getByRole('button', { name: 'Change who you are' }));
    expect(await midRise).toBe(true);
    expect(onYes).not.toHaveBeenCalled();
    await risen;
    await wait(HOLD_MS + 100);
    await userEvent.click(screen.getByRole('button', { name: 'Yes, I’m Bob' }));
    expect(onYes).toHaveBeenCalledOnce();
  });

  // A finger moves a little as it taps. That pans nothing, so the rise is no scroll of the
  // person's own, which would take its answer once it stopped instead of 500 ms later.
  it('counts the rise as a move though a finger moved just before', async () => {
    const onYes = vi.fn();
    const screen = await render(<Opener onYes={onYes} />);
    guarded();
    const risen = sheetRises({ scheduler: createScheduler(window) });
    document.body.dispatchEvent(new Event('touchmove', { bubbles: true }));
    await userEvent.click(screen.getByRole('button', { name: 'Change who you are' }));
    await risen;
    await wait(300);
    const yes = screen.getByRole('button', { name: 'Yes, I’m Bob' });
    await userEvent.click(yes);
    expect(onYes).not.toHaveBeenCalled();
    await wait(HOLD_MS);
    await userEvent.click(yes);
    expect(onYes).toHaveBeenCalledOnce();
  });

  // The page holds every sheet, but a sheet scrolls apart from it: its rise as the person's scroll
  // of the page carries on is no scroll of theirs.
  it('counts the rise as a move though the person was scrolling the page', async () => {
    const onYes = vi.fn();
    const screen = await render(
      <div className="h-[200dvh]">
        <Opener onYes={onYes} />
      </div>,
    );
    guarded();
    const opener = screen.getByRole('button', { name: 'Change who you are' }).element();
    const risen = sheetRises({ scheduler: createScheduler(window) });
    // Opened from a script, or the keyboard, as the page scrolls: a click with no tap.
    const opened = atScrollWhere(
      () => true,
      () => {
        if (opener instanceof HTMLElement) opener.click();
      },
      { waitingFor: 'a scroll of the page', scheduler: createScheduler(window) },
    );
    await userEvent.wheel(document.body, { delta: { y: 200 } });
    await opened;
    await risen;
    await wait(300);
    const yes = screen.getByRole('button', { name: 'Yes, I’m Bob' });
    await userEvent.click(yes);
    expect(onYes).not.toHaveBeenCalled();
    await wait(HOLD_MS);
    await userEvent.click(yes);
    expect(onYes).toHaveBeenCalledOnce();
  });
});

describe('the tap guard during a view transition', () => {
  /** Rows a view transition slides, slowly enough for a tap to land while it plays. */
  function Rows({ onTap }: { readonly onTap: (name: string) => void }) {
    const [order, setOrder] = useState(['Ana', 'Ben', 'Cy']);
    return (
      <>
        <style>{'::view-transition-group(.slow-move) { animation-duration: 3s; }'}</style>
        <button onClick={() => startTransition(() => setOrder(['Cy', 'Ana', 'Ben']))}>
          Put Cy first
        </button>
        <button onClick={() => onTap('total')}>Copy the total</button>
        <ul>
          {order.map((name) => (
            <ViewTransition key={name} default="none" update="slow-move">
              <li>
                <button className="block h-16 w-48" onClick={() => onTap(name)}>
                  {name}
                </button>
              </li>
            </ViewTransition>
          ))}
        </ul>
      </>
    );
  }

  it('ignores a tap on any control while one plays, even one it doesn’t move', async () => {
    const onTap = vi.fn();
    const screen = await render(<Rows onTap={onTap} />);
    guarded();
    await userEvent.click(screen.getByRole('button', { name: 'Put Cy first' }));
    await expect.poll(() => document.activeViewTransition ?? null).not.toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Copy the total' }));
    expect(document.activeViewTransition).not.toBeNull();
    expect(onTap).not.toHaveBeenCalled();
    await document.activeViewTransition?.finished;
  });

  it('keeps what it moved waiting 500 ms after it ends', async () => {
    const onTap = vi.fn();
    const screen = await render(<Rows onTap={onTap} />);
    guarded();
    await userEvent.click(screen.getByRole('button', { name: 'Put Cy first' }));
    await expect.poll(() => document.activeViewTransition ?? null).not.toBeNull();
    await document.activeViewTransition?.finished;
    const cy = screen.getByRole('button', { name: 'Cy' });
    await userEvent.click(cy);
    expect(onTap).not.toHaveBeenCalled();
    await wait(HOLD_MS);
    await userEvent.click(cy);
    expect(onTap).toHaveBeenCalledExactlyOnceWith('Cy');
  });
});

describe('the tap guard with a sheet', () => {
  // The browser's own wheel scroll animates, even under reduced motion, so this is a motion test.
  it('lets the wheel scroll a sheet, and Escape close it, while its controls wait', async () => {
    const onTap = vi.fn();
    const onClose = vi.fn();
    guarded();
    const screen = await render(
      <CallerOfSheet title="Is that you?" applies="nothing" onClose={onClose} onGone={vi.fn()}>
        <button className="h-[150dvh] w-full" onClick={onTap}>
          Yes, I’m Bob
        </button>
      </CallerOfSheet>,
    );
    const sheet = screen.getByRole('dialog', { name: 'Is that you?' });
    const yes = sheet.getByRole('button', { name: 'Yes, I’m Bob' });
    const content = sheet.getByRole('region', { name: 'Is that you?' });
    await expect.element(sheet.getByRole('button', { name: 'Close' })).toBeInViewport();
    await userEvent.click(yes);
    expect(onTap).not.toHaveBeenCalled();
    await userEvent.wheel(content, { delta: { y: 200 } });
    await expect.poll(() => content.element().scrollTop).toBeGreaterThan(0);
    await userEvent.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledOnce();
  });
});

describe('the tap guard as a sheet slides away, on its clock', () => {
  it('keeps what a closing sheet still covers waiting until 500 ms after it’s uncovered', async () => {
    const onBread = vi.fn();
    function Page() {
      const [sheetUp, setSheetUp] = useState(true);
      return (
        <div className="flex h-dvh flex-col justify-end">
          <button className="h-16 w-full" onClick={onBread}>
            Claim the bread
          </button>
          {sheetUp && (
            <CallerOfSheet
              title="Who are you on this bill?"
              applies="nothing"
              onClose={vi.fn()}
              onGone={() => setSheetUp(false)}
            >
              {/* Tall, so it covers the bread for most of its slide. */}
              <p className="h-[80dvh]">Pick yourself.</p>
            </CallerOfSheet>
          )}
        </div>
      );
    }
    const { settled } = guarded();
    const screen = await render(<Page />);
    const sheet = screen.getByRole('dialog', { name: 'Who are you on this bill?' });
    await expect.element(sheet.getByRole('button', { name: 'Close' })).toBeInViewport({ ratio: 1 });
    await settled();
    const bread = screen.getByRole('button', { name: 'Claim the bread' }).element();
    const point = middleOf(bread);
    // The last scroll of the leaving sheet at which it still covers the bread, on the page's clock.
    // The guard can't see the bread uncovered before then, so its 500 ms start no sooner. It reads
    // in the same scroll that uncovers the bread, at times a moment before this test would.
    let covered = 0;
    const uncovered = atScrollWhere(
      () => {
        if (document.querySelector('[data-leaving]') === null) return false;
        if (!sheetCoversAnyOf(bread)) return true;
        covered = performance.now();
        return false;
      },
      () => performance.now(),
      {
        waitingFor: 'a scroll of the leaving sheet that uncovers the bread',
        scheduler: createScheduler(window),
      },
    );
    await userEvent.keyboard('{Escape}');
    const at = await uncovered;
    await expect.element(sheet).not.toBeInTheDocument();

    // About 300 ms after it was uncovered: too soon. Tapped at once, where the bread is, so the
    // tap lands when the test says; `userEvent`'s round trip would land it later.
    await wait(Math.max(0, Math.round(at + 300 - performance.now())));
    // A machine too slow to tap within the hold fails here, rather than at the tap.
    expect(performance.now() - covered).toBeLessThan(HOLD_MS);
    expect(tapAt(point)).toBe(bread);
    expect(onBread).not.toHaveBeenCalled();

    // Once the guard says the bread takes taps: no sooner than 500 ms after it was uncovered, and
    // not much later. The ceiling leaves room for a frame or two, and a loaded machine's lag.
    await whenTakesTaps(bread);
    const held = performance.now() - covered;
    expect(held).toBeGreaterThanOrEqual(HOLD_MS);
    expect(held).toBeLessThan(HOLD_MS + SLACK_MS);
    expect(tapAt(point)).toBe(bread);
    expect(onBread).toHaveBeenCalledOnce();
  });
});

describe('the tap guard with reduced motion', () => {
  it('ignores a tap on a control in a sheet that appeared at once', async () => {
    await commands.emulateReducedMotion(true);
    onTestFinished(() => commands.emulateReducedMotion(false));
    const onTap = vi.fn();
    const { settled } = guarded();
    const screen = await render(
      <CallerOfSheet title="Is that you?" applies="nothing" onClose={vi.fn()} onGone={vi.fn()}>
        <button onClick={onTap}>Yes, I’m Bob</button>
      </CallerOfSheet>,
    );
    await settled();
    const yes = screen.getByRole('button', { name: 'Yes, I’m Bob' });
    await userEvent.click(yes);
    expect(onTap).not.toHaveBeenCalled();
    await wait(HOLD_MS);
    await userEvent.click(yes);
    expect(onTap).toHaveBeenCalledOnce();
  });

  it('keeps what a closed sheet uncovered waiting 500 ms', async () => {
    await commands.emulateReducedMotion(true);
    onTestFinished(() => commands.emulateReducedMotion(false));
    const onBread = vi.fn();
    function Page() {
      const [sheetUp, setSheetUp] = useState(true);
      return (
        <div className="flex h-dvh flex-col justify-end">
          <button className="h-16 w-full" onClick={onBread}>
            Claim the bread
          </button>
          {sheetUp && (
            <CallerOfSheet
              title="Who are you on this bill?"
              applies="nothing"
              onClose={vi.fn()}
              onGone={() => setSheetUp(false)}
            >
              <p className="h-[80dvh]">Pick yourself.</p>
            </CallerOfSheet>
          )}
        </div>
      );
    }
    const { settled } = guarded();
    const screen = await render(<Page />);
    const sheet = screen.getByRole('dialog', { name: 'Who are you on this bill?' });
    await settled();
    await userEvent.keyboard('{Escape}');
    await expect.element(sheet).not.toBeInTheDocument();
    const bread = screen.getByRole('button', { name: 'Claim the bread' });
    await userEvent.click(bread);
    expect(onBread).not.toHaveBeenCalled();
    await wait(HOLD_MS);
    await userEvent.click(bread);
    expect(onBread).toHaveBeenCalledOnce();
  });
});
