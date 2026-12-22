import { useState } from 'react';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { cdp, server, userEvent } from 'vitest/browser';

import { fakeScheduler } from '@/utils/scheduler.testing';

import { CallerOfSheet } from './Sheet.testing';
import { followOwnPageScroll, whenTakesTaps } from './tapGuard';
import { guardTaps } from './tapGuard.testing';

/** How long a control must stay still before it takes a tap: #441's 500 ms. */
const HOLD_MS = 500;

/** How long the page goes without a scroll before the person's own scroll has stopped. */
const SCROLL_STOPS_MS = 250;

/** The guard on a fake clock, with time already well past the page's start. */
function guarded() {
  const clock = fakeScheduler();
  const guard = guardTaps(clock);
  return { clock, settled: guard.settled };
}

/** A button pushed down the page by `by` pixels. */
function Pushed({ by, onTap }: { readonly by: number; readonly onTap: () => void }) {
  return (
    <button style={{ marginTop: by }} onClick={onTap}>
      Claim the bread
    </button>
  );
}

/** A list that scrolls, named `name`, with a button `bread` far enough down to scroll to. */
function List({
  name,
  bread,
  onTap,
}: {
  readonly name: string;
  readonly bread: string;
  readonly onTap: () => void;
}) {
  return (
    <div className="h-48 overflow-y-auto" data-testid={name}>
      <div className="h-96" />
      <button onClick={onTap}>{bread}</button>
      <div className="h-96" />
    </div>
  );
}

/** A button that shows the one it reveals once tapped. */
function Reveal({ onTap }: { readonly onTap: () => void }) {
  const [shown, setShown] = useState(false);
  return (
    <>
      <button onClick={() => setShown(true)}>Show the bread</button>
      {shown && <button onClick={onTap}>Claim the bread</button>}
    </>
  );
}

describe('the tap guard', () => {
  it('lets a tap through at once to a control that was there before it started', async () => {
    const onTap = vi.fn();
    const screen = await render(<Pushed by={0} onTap={onTap} />);
    guarded();
    await userEvent.click(screen.getByRole('button', { name: 'Claim the bread' }));
    expect(onTap).toHaveBeenCalledOnce();
  });

  it('ignores a tap on a control that appeared, until it has been there 500 ms', async () => {
    const onTap = vi.fn();
    const screen = await render(<Reveal onTap={onTap} />);
    const { clock, settled } = guarded();
    await userEvent.click(screen.getByRole('button', { name: 'Show the bread' }));
    const bread = screen.getByRole('button', { name: 'Claim the bread' });
    await expect.element(bread).toBeVisible();
    await settled();
    await userEvent.click(bread);
    clock.advance(HOLD_MS - 1);
    await userEvent.click(bread);
    expect(onTap).not.toHaveBeenCalled();
    clock.advance(1);
    await userEvent.click(bread);
    expect(onTap).toHaveBeenCalledOnce();
  });

  it('ignores a tap on a control another change pushed 10 px, until it has been still 500 ms', async () => {
    const onTap = vi.fn();
    const screen = await render(<Pushed by={0} onTap={onTap} />);
    const { clock, settled } = guarded();
    await screen.rerender(<Pushed by={10} onTap={onTap} />);
    await settled();
    const bread = screen.getByRole('button', { name: 'Claim the bread' });
    clock.advance(HOLD_MS - 1);
    await userEvent.click(bread);
    expect(onTap).not.toHaveBeenCalled();
    clock.advance(1);
    await userEvent.click(bread);
    expect(onTap).toHaveBeenCalledOnce();
  });

  it('lets a tap through at once to a control pushed less than 10 px', async () => {
    const onTap = vi.fn();
    const screen = await render(<Pushed by={0} onTap={onTap} />);
    const { settled } = guarded();
    await screen.rerender(<Pushed by={9} onTap={onTap} />);
    await settled();
    await userEvent.click(screen.getByRole('button', { name: 'Claim the bread' }));
    expect(onTap).toHaveBeenCalledOnce();
  });

  it('lets a tap through at once to a control changed in place', async () => {
    const onTap = vi.fn();
    const screen = await render(<button onClick={onTap}>Claim</button>);
    const { settled } = guarded();
    await screen.rerender(<button onClick={onTap}>Claimed</button>);
    await settled();
    await userEvent.click(screen.getByRole('button', { name: 'Claimed' }));
    expect(onTap).toHaveBeenCalledOnce();
  });

  it('leaves focus where it was when it ignores a tap', async () => {
    const screen = await render(<Reveal onTap={vi.fn()} />);
    const { settled } = guarded();
    const show = screen.getByRole('button', { name: 'Show the bread' });
    await userEvent.click(show);
    await settled();
    await userEvent.click(screen.getByRole('button', { name: 'Claim the bread' }));
    await expect.element(show).toHaveFocus();
  });

  it('acts at once on Enter, and on a screen reader’s or a script’s click, on a control it holds', async () => {
    const onTap = vi.fn();
    const screen = await render(<Reveal onTap={onTap} />);
    const { settled } = guarded();
    await userEvent.click(screen.getByRole('button', { name: 'Show the bread' }));
    await settled();
    const bread = screen.getByRole('button', { name: 'Claim the bread' });
    bread.element().focus();
    await userEvent.keyboard('{Enter}');
    expect(onTap).toHaveBeenCalledOnce();
    // A screen reader activates a control with a click whose `detail` is 0, as a script's is.
    (bread.element() as HTMLElement).click();
    expect(onTap).toHaveBeenCalledTimes(2);
  });

  it('keeps a held Enter’s repeats from a control focus moved to while it was down', async () => {
    const onTap = vi.fn();
    function Moves() {
      const [shown, setShown] = useState(false);
      return shown ? (
        // oxlint-disable-next-line jsx-a11y/no-autofocus -- the case under test: focus moves to a control that wasn't there when the key went down.
        <button key="remove" autoFocus onClick={onTap}>
          Remove Sam
        </button>
      ) : (
        <button key="show" onClick={() => setShown(true)}>
          Show Sam
        </button>
      );
    }
    const screen = await render(<Moves />);
    guarded();
    screen.getByRole('button', { name: 'Show Sam' }).element().focus();
    // Held down: the first press shows the button and moves focus to it, and the rest repeat.
    await userEvent.keyboard('{Enter>4}{/Enter}');
    await expect.element(screen.getByRole('button', { name: 'Remove Sam' })).toHaveFocus();
    expect(onTap).not.toHaveBeenCalled();
  });

  it('ignores a tap while the person’s own scroll goes on, and lets one through once it stops', async () => {
    const onTap = vi.fn();
    const screen = await render(
      <div className="h-48 overflow-y-auto" data-testid="list">
        <div className="h-96" />
        <button onClick={onTap}>Claim the bread</button>
        <div className="h-96" />
      </div>,
    );
    const { clock, settled } = guarded();
    // The wheel turns, and the list scrolls at once: the browser's own wheel scroll animates, even
    // under reduced motion, which is a motion test's.
    const list = screen.getByTestId('list').element();
    list.dispatchEvent(new WheelEvent('wheel', { bubbles: true, deltaY: 300 }));
    list.scrollTo({ top: 300, behavior: 'instant' });
    await settled();
    const bread = screen.getByRole('button', { name: 'Claim the bread' });
    await userEvent.click(bread);
    expect(onTap).not.toHaveBeenCalled();
    // Stopped: the person steered the bread there, so it takes a tap without waiting 500 ms.
    clock.advance(SCROLL_STOPS_MS);
    await userEvent.click(bread);
    expect(onTap).toHaveBeenCalledOnce();
  });

  it('counts a scroll the person didn’t steer as a move', async () => {
    const onTap = vi.fn();
    const screen = await render(
      <div className="h-48 overflow-y-auto" data-testid="list">
        <div className="h-96" />
        <button onClick={onTap}>Claim the bread</button>
        <div className="h-96" />
      </div>,
    );
    const { clock, settled } = guarded();
    clock.advance(SCROLL_STOPS_MS);
    screen.getByTestId('list').element().scrollTo({ top: 300, behavior: 'instant' });
    await settled();
    const bread = screen.getByRole('button', { name: 'Claim the bread' });
    clock.advance(HOLD_MS - 1);
    await userEvent.click(bread);
    expect(onTap).not.toHaveBeenCalled();
    clock.advance(1);
    await userEvent.click(bread);
    expect(onTap).toHaveBeenCalledOnce();
  });

  it('counts a scroll of something other than what the person steered as a move', async () => {
    const onTap = vi.fn();
    const screen = await render(
      <>
        <List name="kitchen" bread="Claim the soup" onTap={vi.fn()} />
        <List name="bakery" bread="Claim the bread" onTap={onTap} />
      </>,
    );
    const { clock, settled } = guarded();
    // The wheel turns over the kitchen and scrolls it at once, as the browser's own animated scroll
    // would over time.
    const kitchen = screen.getByTestId('kitchen').element();
    kitchen.dispatchEvent(new WheelEvent('wheel', { bubbles: true, deltaY: 300 }));
    kitchen.scrollTo({ top: 300, behavior: 'instant' });
    screen.getByTestId('bakery').element().scrollTo({ top: 300, behavior: 'instant' });
    await settled();
    clock.advance(SCROLL_STOPS_MS);
    const bread = screen.getByRole('button', { name: 'Claim the bread' });
    await userEvent.click(bread);
    expect(onTap).not.toHaveBeenCalled();
    clock.advance(HOLD_MS - SCROLL_STOPS_MS);
    await userEvent.click(bread);
    expect(onTap).toHaveBeenCalledOnce();
  });

  it.each([
    ['a finger’s move that pans nothing', () => new Event('touchmove', { bubbles: true })],
    [
      'Space on a button',
      () => new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true }),
    ],
  ])('doesn’t count a scroll just after %s as the person’s own', async (_, input) => {
    const onTap = vi.fn();
    const screen = await render(
      <>
        <button>Copy the total</button>
        <List name="bakery" bread="Claim the bread" onTap={onTap} />
      </>,
    );
    const { clock, settled } = guarded();
    screen.getByRole('button', { name: 'Copy the total' }).element().dispatchEvent(input());
    screen.getByTestId('bakery').element().scrollTo({ top: 300, behavior: 'instant' });
    await settled();
    clock.advance(SCROLL_STOPS_MS);
    const bread = screen.getByRole('button', { name: 'Claim the bread' });
    await userEvent.click(bread);
    expect(onTap).not.toHaveBeenCalled();
    clock.advance(HOLD_MS - SCROLL_STOPS_MS);
    await userEvent.click(bread);
    expect(onTap).toHaveBeenCalledOnce();
  });

  it('counts a touch the browser takes over to pan as the person’s own scroll', async () => {
    const onTap = vi.fn();
    const screen = await render(<List name="bakery" bread="Claim the bread" onTap={onTap} />);
    const { clock, settled } = guarded();
    const list = screen.getByTestId('bakery').element();
    list.firstElementChild?.dispatchEvent(
      new PointerEvent('pointercancel', { bubbles: true, pointerType: 'touch' }),
    );
    list.scrollTo({ top: 300, behavior: 'instant' });
    await settled();
    clock.advance(SCROLL_STOPS_MS);
    await userEvent.click(screen.getByRole('button', { name: 'Claim the bread' }));
    expect(onTap).toHaveBeenCalledOnce();
  });

  it('counts a flick’s momentum, long after the finger, as the person’s own scroll', async () => {
    const onTap = vi.fn();
    const screen = await render(<List name="bakery" bread="Claim the bread" onTap={onTap} />);
    const { clock, settled } = guarded();
    const list = screen.getByTestId('bakery').element();
    list.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, pointerType: 'touch' }));
    // The list scrolls on every 200 ms, a second in all, as a flick's momentum carries it.
    for (const top of [60, 120, 180, 240, 300]) {
      list.scrollTo({ top, behavior: 'instant' });
      // oxlint-disable-next-line no-await-in-loop -- Each frame is the guard's to see before the clock moves on.
      await settled();
      clock.advance(200);
    }
    clock.advance(SCROLL_STOPS_MS - 200);
    await userEvent.click(screen.getByRole('button', { name: 'Claim the bread' }));
    expect(onTap).toHaveBeenCalledOnce();
  });

  it('counts a pen the browser takes over to pan as the person’s own scroll', async () => {
    const onTap = vi.fn();
    const screen = await render(<List name="bakery" bread="Claim the bread" onTap={onTap} />);
    const { clock, settled } = guarded();
    const list = screen.getByTestId('bakery').element();
    list.firstElementChild?.dispatchEvent(
      new PointerEvent('pointercancel', { bubbles: true, pointerType: 'pen' }),
    );
    list.scrollTo({ top: 300, behavior: 'instant' });
    await settled();
    clock.advance(SCROLL_STOPS_MS);
    await userEvent.click(screen.getByRole('button', { name: 'Claim the bread' }));
    expect(onTap).toHaveBeenCalledOnce();
  });

  it('keeps ignoring a press when a second finger comes down and lifts', async () => {
    const onTap = vi.fn();
    const screen = await render(<Reveal onTap={onTap} />);
    const { settled } = guarded();
    await userEvent.click(screen.getByRole('button', { name: 'Show the bread' }));
    await settled();
    const bread = screen.getByRole('button', { name: 'Claim the bread' }).element();
    const finger = { bubbles: true, cancelable: true, pointerType: 'touch' };
    const first = { ...finger, pointerId: 1, isPrimary: true };
    const second = { ...finger, pointerId: 2, isPrimary: false };
    bread.dispatchEvent(new PointerEvent('pointerdown', first));
    bread.dispatchEvent(new PointerEvent('pointerdown', second));
    bread.dispatchEvent(new PointerEvent('pointerup', second));
    expect(bread).toHaveAttribute('data-tap-held');
    bread.dispatchEvent(new PointerEvent('pointerup', first));
    bread.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }));
    expect(onTap).not.toHaveBeenCalled();
  });

  it('lets a control under an animation that never ends take a tap 500 ms after it appeared', async () => {
    const onTap = vi.fn();
    const { clock, settled } = guarded();
    const screen = await render(
      <>
        <style>{'@keyframes pulse-test { 50% { opacity: 0.5; } }'}</style>
        <button style={{ animation: 'pulse-test 1s infinite' }} onClick={onTap}>
          Claim the bread
        </button>
      </>,
    );
    await settled();
    clock.advance(HOLD_MS);
    await userEvent.click(screen.getByRole('button', { name: 'Claim the bread' }));
    expect(onTap).toHaveBeenCalledOnce();
  });

  // Only in Chromium: a touch drag needs `cdp()`.
  it.skipIf(server.browser === 'webkit')(
    'lets a drag that starts on a control it holds scroll',
    async () => {
      const onTap = vi.fn();
      const { settled } = guarded();
      const screen = await render(
        <div className="h-48 overflow-y-auto" data-testid="bakery">
          <button className="h-40 w-full" onClick={onTap}>
            Claim the bread
          </button>
          <div className="h-96" />
        </div>,
      );
      await settled();
      const bread = screen.getByRole('button', { name: 'Claim the bread' }).element();
      const box = bread.getBoundingClientRect();
      const x = box.left + box.width / 2;
      const y = box.top + box.height / 2;
      await cdp().send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
      onTestFinished(async () => {
        await cdp().send('Emulation.setTouchEmulationEnabled', { enabled: false });
      });
      await cdp().send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      for (let step = 1; step <= 8; step += 1) {
        await cdp().send('Input.dispatchTouchEvent', {
          type: 'touchMove',
          touchPoints: [{ x, y: y - step * 15 }],
        });
      }
      await cdp().send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await expect.poll(() => screen.getByTestId('bakery').element().scrollTop).toBeGreaterThan(0);
      expect(onTap).not.toHaveBeenCalled();
    },
  );

  // Only in Chromium: it holds the mouse down, which only `cdp()` can do.
  it.skipIf(server.browser === 'webkit')('shows no press on a control it holds', async () => {
    const screen = await render(<Reveal onTap={vi.fn()} />);
    const { settled } = guarded();
    await userEvent.click(screen.getByRole('button', { name: 'Show the bread' }));
    await settled();
    const bread = screen.getByRole('button', { name: 'Claim the bread' }).element();
    bread.setAttribute('class', 'bg-white active:bg-indigo-100');
    const before = getComputedStyle(bread).backgroundColor;
    const box = bread.getBoundingClientRect();
    const at = { x: box.left + box.width / 2, y: box.top + box.height / 2 };
    await cdp().send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...at });
    await cdp().send('Input.dispatchMouseEvent', {
      type: 'mousePressed',
      ...at,
      button: 'left',
      clickCount: 1,
    });
    try {
      expect(getComputedStyle(bread).backgroundColor).toBe(before);
    } finally {
      await cdp().send('Input.dispatchMouseEvent', {
        type: 'mouseReleased',
        ...at,
        button: 'left',
        clickCount: 1,
      });
    }
  });
});

describe('whenTakesTaps', () => {
  it('resolves once a control that appeared takes a tap, 500 ms on', async () => {
    const onTap = vi.fn();
    const screen = await render(<Reveal onTap={onTap} />);
    const { clock, settled } = guarded();
    await userEvent.click(screen.getByRole('button', { name: 'Show the bread' }));
    const bread = screen.getByRole('button', { name: 'Claim the bread' });
    let taken = false;
    const takes = whenTakesTaps(bread.element()).then(() => {
      taken = true;
    });
    await settled();
    clock.advance(HOLD_MS - 1);
    await settled();
    expect(taken).toBe(false);
    clock.advance(1);
    await takes;
    await userEvent.click(bread);
    expect(onTap).toHaveBeenCalledOnce();
  });

  it('resolves at once for a control there before the guard started', async () => {
    const screen = await render(<Pushed by={0} onTap={vi.fn()} />);
    guarded();
    await whenTakesTaps(screen.getByRole('button', { name: 'Claim the bread' }).element());
  });

  it('resolves at once with no guard running', async () => {
    const screen = await render(<Reveal onTap={vi.fn()} />);
    await userEvent.click(screen.getByRole('button', { name: 'Show the bread' }));
    await whenTakesTaps(screen.getByRole('button', { name: 'Claim the bread' }).element());
  });
});

describe('followOwnPageScroll', () => {
  /** A button, a field and a box that scrolls. */
  function Controls() {
    return (
      <div>
        <button>Copy the total</button>
        <input aria-label="Note" />
        <div className="h-12 overflow-y-auto" data-testid="box">
          <div className="h-96" />
        </div>
      </div>
    );
  }

  /**
   * The page, made taller than the screen, following the person's own scroll of it on a fake
   * clock. Once the test ends, the page scrolls back, and only then loses its height, so the
   * scroll's event reaches the page within this test, and the next sees no scroll it didn't make.
   */
  async function following() {
    const screen = await render(<Controls />);
    const height = document.createElement('div');
    height.style.height = '4000px';
    document.body.append(height);
    const clock = fakeScheduler();
    const own = followOwnPageScroll(document, clock);
    onTestFinished(async () => {
      own.stop();
      // A page not scrolled has nothing to scroll back, and would send no event.
      if (window.scrollY !== 0) await scrolls(document.documentElement, -window.scrollY);
      height.remove();
    });
    /**
     * Scrolls `scroller` by `by` px at once, the page and 5 px unless given, and waits until its
     * `scroll` event reaches the page, where the rule hears it.
     */
    // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- what scrolls, a DOM element.
    async function scrolls(scroller: Element = document.documentElement, by = 5) {
      let heard = false;
      document.addEventListener(
        'scroll',
        () => {
          heard = true;
        },
        { capture: true, once: true },
      );
      scroller.scrollBy({ top: by, behavior: 'instant' });
      await expect.poll(() => heard).toBe(true);
    }
    return { screen, clock, own, scrolls };
  }

  /** A key going down, as the browser sends it. */
  function key(name: string) {
    return new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true });
  }

  it('counts a scroll of the page just after the wheel, until it’s forgotten', async () => {
    const { clock, own, scrolls } = await following();
    document.body.dispatchEvent(new WheelEvent('wheel', { bubbles: true, deltaY: 5 }));
    await scrolls();
    expect(own.scrolled()).toBe(true);
    clock.advance(200);
    await scrolls();
    own.forget();
    expect(own.scrolled()).toBe(false);
    // Carrying on the scroll it forgot, within 250 ms of its last frame but not of the wheel.
    clock.advance(100);
    await scrolls();
    expect(own.scrolled()).toBe(false);
  });

  it.each([
    ['a finger moves on a button without panning', () => new Event('touchmove', { bubbles: true })],
    ['Space is pressed on a button', () => key(' ')],
  ])('doesn’t count a scroll of the page after %s', async (_, input) => {
    const { screen, own, scrolls } = await following();
    screen.getByRole('button', { name: 'Copy the total' }).element().dispatchEvent(input());
    await scrolls();
    expect(own.scrolled()).toBe(false);
  });

  it('counts a scroll of the page just after ArrowDown on the page', async () => {
    const { own, scrolls } = await following();
    document.body.dispatchEvent(key('ArrowDown'));
    await scrolls();
    expect(own.scrolled()).toBe(true);
  });

  it('counts a scroll of the page just after a pen pans it', async () => {
    const { own, scrolls } = await following();
    document.body.dispatchEvent(
      new PointerEvent('pointercancel', { bubbles: true, pointerType: 'pen' }),
    );
    await scrolls();
    expect(own.scrolled()).toBe(true);
  });

  it('doesn’t count a scroll of the page after a mouse’s pointer is cancelled', async () => {
    const { own, scrolls } = await following();
    document.body.dispatchEvent(
      new PointerEvent('pointercancel', { bubbles: true, pointerType: 'mouse' }),
    );
    await scrolls();
    expect(own.scrolled()).toBe(false);
  });

  it('doesn’t count a scroll of the page after ArrowDown in a field', async () => {
    const { screen, own, scrolls } = await following();
    screen.getByRole('textbox', { name: 'Note' }).element().dispatchEvent(key('ArrowDown'));
    await scrolls();
    expect(own.scrolled()).toBe(false);
  });

  it('doesn’t count a scroll of the page after a key the page handled', async () => {
    const { own, scrolls } = await following();
    // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a DOM event.
    function handled(event: Event) {
      event.preventDefault();
    }
    document.body.addEventListener('keydown', handled);
    onTestFinished(() => document.body.removeEventListener('keydown', handled));
    document.body.dispatchEvent(key('ArrowDown'));
    await scrolls();
    expect(own.scrolled()).toBe(false);
  });

  it('doesn’t count the person’s scroll of something in the page', async () => {
    const { screen, own, scrolls } = await following();
    const box = screen.getByTestId('box').element();
    box.dispatchEvent(new WheelEvent('wheel', { bubbles: true, deltaY: 5 }));
    await scrolls(box);
    expect(own.scrolled()).toBe(false);
  });
});

describe('the tap guard with a sheet', () => {
  it('ignores a tap on the backdrop of a sheet that just opened, until it has been up 500 ms', async () => {
    const onClose = vi.fn();
    const { clock, settled } = guarded();
    const screen = await render(
      <CallerOfSheet title="Is that you?" applies="nothing" onClose={onClose} onGone={vi.fn()}>
        <p>Bob joined 5 minutes ago.</p>
      </CallerOfSheet>,
    );
    const sheet = screen.getByRole('dialog', { name: 'Is that you?' });
    await settled();
    clock.advance(HOLD_MS - 1);
    await userEvent.click(sheet, { position: { x: 8, y: 8 }, force: true });
    expect(onClose).not.toHaveBeenCalled();
    clock.advance(1);
    await userEvent.click(sheet, { position: { x: 8, y: 8 }, force: true });
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('ignores a tap on a control a closed sheet uncovered, until 500 ms after', async () => {
    const onBread = vi.fn();
    const { clock, settled } = guarded();
    const screen = await render(
      <>
        <button onClick={onBread}>Claim the bread</button>
        <CallerOfSheet title="Is that you?" applies="nothing" onClose={vi.fn()} onGone={vi.fn()}>
          <p>Bob joined 5 minutes ago.</p>
        </CallerOfSheet>
      </>,
    );
    await settled();
    // Past the hold from when the bread appeared, so only being uncovered can hold it.
    clock.advance(HOLD_MS);
    await userEvent.keyboard('{Escape}');
    await expect
      .element(screen.getByRole('dialog', { name: 'Is that you?' }))
      .not.toBeInTheDocument();
    await settled();
    const bread = screen.getByRole('button', { name: 'Claim the bread' });
    clock.advance(HOLD_MS - 1);
    await userEvent.click(bread);
    expect(onBread).not.toHaveBeenCalled();
    clock.advance(1);
    await userEvent.click(bread);
    expect(onBread).toHaveBeenCalledOnce();
  });
});

describe('the tap guard with a notice', () => {
  /** A notice over a button, its message set by a button above. */
  function Noticed({ onUnder, onNotice }: Readonly<Record<'onUnder' | 'onNotice', () => void>>) {
    const [message, setMessage] = useState('');
    return (
      <>
        <button onClick={() => setMessage((shown) => `${shown}!`)}>Say something</button>
        <div className="relative">
          <button className="h-16 w-64" onClick={onUnder}>
            Claim the bread
          </button>
          {/* oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- a notice dismissed by a tap; the case under test. */}
          <div data-tap-layer="notice" className="absolute inset-0" onClick={onNotice}>
            {message}
          </div>
        </div>
      </>
    );
  }

  it('lets taps through to what’s under it for 500 ms, then takes them itself', async () => {
    const onUnder = vi.fn();
    const onNotice = vi.fn();
    const screen = await render(<Noticed onUnder={onUnder} onNotice={onNotice} />);
    const { clock } = guarded();
    clock.advance(HOLD_MS);
    await userEvent.click(screen.getByRole('button', { name: 'Say something' }));
    const bread = screen.getByRole('button', { name: 'Claim the bread' });
    await userEvent.click(bread, { force: true });
    expect(onUnder).toHaveBeenCalledOnce();
    clock.advance(HOLD_MS);
    await userEvent.click(bread, { force: true });
    expect(onUnder).toHaveBeenCalledOnce();
    expect(onNotice).toHaveBeenCalledOnce();
  });

  it('says when it takes taps again, 500 ms after its message changes', async () => {
    const screen = await render(<Noticed onUnder={vi.fn()} onNotice={vi.fn()} />);
    const { clock, settled } = guarded();
    const say = screen.getByRole('button', { name: 'Say something' });
    await userEvent.click(say);
    const notice = screen.getByText('!').element();
    const first = whenTakesTaps(notice);
    await settled();
    clock.advance(HOLD_MS);
    await first;
    await userEvent.click(say);
    let taken = false;
    const takes = whenTakesTaps(notice).then(() => {
      taken = true;
    });
    await settled();
    clock.advance(HOLD_MS - 1);
    await settled();
    expect(taken).toBe(false);
    clock.advance(1);
    await takes;
  });

  it('lets taps through for 500 ms again when its message changes', async () => {
    const onUnder = vi.fn();
    const onNotice = vi.fn();
    const screen = await render(<Noticed onUnder={onUnder} onNotice={onNotice} />);
    const { clock } = guarded();
    const say = screen.getByRole('button', { name: 'Say something' });
    await userEvent.click(say);
    clock.advance(HOLD_MS);
    await userEvent.click(say);
    clock.advance(HOLD_MS - 1);
    await userEvent.click(screen.getByRole('button', { name: 'Claim the bread' }), { force: true });
    expect(onUnder).toHaveBeenCalledOnce();
    expect(onNotice).not.toHaveBeenCalled();
  });
});
