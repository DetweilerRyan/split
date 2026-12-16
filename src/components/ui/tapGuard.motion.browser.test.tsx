// SPIKE (#442), not for merge: the tap guard against motion it can only see through animations, a
// view transition's and reduced motion's, with the clock standing still until the test moves it.

import { startTransition, useState, ViewTransition } from 'react';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { commands, userEvent } from 'vitest/browser';

import { fakeScheduler } from '@/utils/scheduler.testing';

import { CallerOfSheet } from './Sheet.testing';
import { installTapGuard } from './tapGuard';
import { rectReadiness } from './tapReadiness';

function guarded() {
  const clock = fakeScheduler();
  const readiness = rectReadiness(document, clock, window);
  const ignored = vi.fn();
  const stop = installTapGuard(window, readiness, clock, ignored);
  onTestFinished(() => {
    stop();
    readiness.stop();
  });
  return { clock, ignored, still: readiness.still };
}

/** Rows that slide through a view transition when `reorder` moves the last to the top. */
function Rows({ onTap }: { readonly onTap: (name: string) => void }) {
  const [order, setOrder] = useState(['Ana', 'Ben', 'Cy']);
  return (
    <>
      <button onClick={() => startTransition(() => setOrder(['Cy', 'Ana', 'Ben']))}>Reorder</button>
      <ul>
        {order.map((name) => (
          <ViewTransition key={name} default="none" update="person-move">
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

/** Calls `read` in the first frame a view transition's slide plays, and resolves with what it gives. */
function atViewTransitionStart<T>(read: () => T): Promise<T> {
  return new Promise((resolve) => {
    function look() {
      const playing = document
        .getAnimations()
        .some(
          ({ effect, playState }) =>
            playState === 'running' &&
            effect instanceof KeyframeEffect &&
            effect.pseudoElement?.startsWith('::view-transition-group') === true,
        );
      if (playing) resolve(read());
      else requestAnimationFrame(look);
    }
    requestAnimationFrame(look);
  });
}

async function transitionEnds() {
  await expect.poll(() => document.activeViewTransition ?? null).toBeNull();
  await expect
    .poll(() => document.getAnimations().filter(({ playState }) => playState === 'running'))
    .toStrictEqual([]);
}

describe('the tap guard during a view transition', () => {
  it('sends a tap aimed at a row as the person sees it mid-slide elsewhere, without the guard', async () => {
    const screen = await render(<Rows onTap={vi.fn()} />);
    const ana = screen.getByRole('button', { name: 'Ana' }).element().getBoundingClientRect();
    const hit = atViewTransitionStart(
      () => document.elementFromPoint(ana.left + ana.width / 2, ana.top + 8)?.textContent,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Reorder' }));
    // At its start the person still sees Ana there; the live page has Cy there, or the list.
    expect(await hit).not.toBe('Ana');
    await transitionEnds();
  });

  it('holds a row a view transition slides until 500 ms after it ends', async () => {
    const clock = fakeScheduler();
    const readiness = rectReadiness(document, clock, window);
    const stop = installTapGuard(window, readiness, clock);
    onTestFinished(() => {
      stop();
      readiness.stop();
    });
    const onTap = vi.fn();
    const screen = await render(<Rows onTap={onTap} />);
    await readiness.still();
    clock.advance(1000);
    const ana = screen.getByRole('button', { name: 'Ana' });
    const midSlide = atViewTransitionStart(() => readiness.readyAt(ana.element()));
    await userEvent.click(screen.getByRole('button', { name: 'Reorder' }));
    expect(await midSlide).toBe(Infinity);
    await transitionEnds();
    await readiness.still();
    // The clock stood still while it played, so it ended at 1000 by it.
    expect(readiness.readyAt(ana.element())).toBe(1500);
    await userEvent.click(ana);
    expect(onTap).not.toHaveBeenCalled();
    clock.advance(500);
    await userEvent.click(ana);
    expect(onTap).toHaveBeenCalledExactlyOnceWith('Ana');
  });
});

describe('the tap guard with reduced motion', () => {
  it('ignores a tap on a control in a sheet that appeared at once, and takes one 500 ms after it appeared', async () => {
    await commands.emulateReducedMotion(true);
    onTestFinished(() => commands.emulateReducedMotion(false));
    const { clock, still } = guarded();
    const onTap = vi.fn();
    const screen = await render(
      <CallerOfSheet title="Is that you?" applies="nothing" onClose={vi.fn()} onGone={vi.fn()}>
        <button onClick={onTap}>Yes</button>
      </CallerOfSheet>,
    );
    await still();
    await userEvent.click(screen.getByRole('button', { name: 'Yes' }));
    expect(onTap).not.toHaveBeenCalled();
    clock.advance(500);
    await userEvent.click(screen.getByRole('button', { name: 'Yes' }));
    expect(onTap).toHaveBeenCalledTimes(1);
  });
});

describe('a toast that lets taps through by CSS alone', () => {
  it('passes taps through for 500 ms of its animation, then takes them', async () => {
    const style = document.createElement('style');
    style.textContent = `
      @keyframes takes-taps-later { from { pointer-events: none; } }
      .takes-taps-later { animation: takes-taps-later 500ms step-end; }
    `;
    document.head.append(style);
    onTestFinished(() => style.remove());
    const screen = await render(<p className="takes-taps-later">Imported 3 items.</p>);
    const toast = screen.getByText('Imported 3 items.').element();
    const [animation] = toast.getAnimations();
    animation?.pause();
    const at = (ms: number) => {
      if (animation !== undefined) animation.currentTime = ms;
      return getComputedStyle(toast).pointerEvents;
    };
    expect([at(0), at(250), at(499), at(500)]).toStrictEqual(['none', 'none', 'none', 'auto']);
  });
});
