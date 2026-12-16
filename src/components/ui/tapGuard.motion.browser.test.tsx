import { startTransition, useState, ViewTransition } from 'react';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { commands, userEvent } from 'vitest/browser';

import { createScheduler } from '@/utils/scheduler';

import { atScrollWhere, CallerOfSheet } from './Sheet.testing';
import { guardTaps } from './tapGuard.testing';

// The guard on real time, as a person meets it: real slides, real view transitions, a real clock.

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
    const box = bread.getBoundingClientRect();
    const point = { x: box.left + box.width / 2, y: box.top + box.height / 2 };
    // At the first scroll of the leaving sheet that still covers the bread: where the browser sends
    // a tap there, and a press and its click sent to it, as a mouse's are. Not `userEvent`, whose
    // round trip lets the slide end first (#428), as Sheet's tests say.
    const midSlide = atScrollWhere(
      () => sheetCovers(point.x, point.y),
      () => {
        const hit = document.elementFromPoint(point.x, point.y);
        const press = { bubbles: true, cancelable: true, isPrimary: true, pointerType: 'mouse' };
        hit?.dispatchEvent(new PointerEvent('pointerdown', { ...press, ...pointAt(point) }));
        hit?.dispatchEvent(new PointerEvent('pointerup', { ...press, ...pointAt(point) }));
        hit?.dispatchEvent(new MouseEvent('click', { ...press, detail: 1, ...pointAt(point) }));
        return hit === bread;
      },
      { waitingFor: 'a scroll of the leaving sheet that still covers the bread' },
    );
    // Escape closes it at once, though its close button is still too new to take a tap.
    await userEvent.keyboard('{Escape}');
    // The sheet is inert as it leaves, so the browser sends the tap to the bread beneath.
    expect(await midSlide).toBe(true);
    await expect.element(sheet).not.toBeInTheDocument();
    expect(onBread).not.toHaveBeenCalled();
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
    await userEvent.click(screen.getByRole('button', { name: 'Yes, I’m Bob' }));
    expect(onTap).not.toHaveBeenCalled();
  });
});
