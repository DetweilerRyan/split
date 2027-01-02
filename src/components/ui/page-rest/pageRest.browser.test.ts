import { assert, describe, expect, it, onTestFinished, vi } from 'vitest';
import { renderHook } from 'vitest-browser-react';
import { server, userEvent } from 'vitest/browser';

import { installTapGuard } from '@/components/ui/tapGuard';
import { fakeScheduler } from '@/utils/scheduler.testing';

import { type RestingPage, createPageRest, usePageRest } from './pageRest';
import {
  liftTheFinger,
  onAPhone,
  pageScrolls,
  putAFingerAt,
  wiggleTheFinger,
} from './pageRest.page.testing';
import { fakePageRest } from './pageRest.testing';

/** The real page, as a browser that doesn't say when a scroll ends has it, such as Safari before 26.2. */
const withoutScrollEnd: RestingPage = {
  documentElement: document.documentElement,
  querySelector: (selectors) => document.querySelector(selectors),
  addEventListener(
    type: string,
    listener: EventListenerOrEventListenerObject,
    // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- it may hold an AbortSignal.
    options?: boolean | AddEventListenerOptions,
  ) {
    if (type !== 'scrollend') document.addEventListener(type, listener, options);
  },
};

/**
 * Whether the real page, or `page`, is at rest, on a clock the test moves, as something that
 * subscribed last heard. `heard` lists each answer in turn, and `button` is on the page.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the page holds a DOM element.
function following(page: RestingPage = document) {
  const clock = fakeScheduler();
  const button = document.createElement('button');
  button.textContent = 'Bob';
  const tall = document.createElement('div');
  tall.style.height = '3000px';
  document.body.append(button, tall);
  const pageRest = createPageRest(page, clock);
  const heard: boolean[] = [];
  const stop = pageRest.subscribe(() => heard.push(pageRest.atRest()));
  heard.push(pageRest.atRest());
  onTestFinished(() => {
    stop();
    button.remove();
    tall.remove();
  });
  return {
    clock,
    button,
    heard,
    /** Whether the page is at rest now. */
    atRest: () => heard.at(-1),
  };
}

/** Sends a pointer's event to `on`, as a pen's or a mouse's, its first button down unless said. */
function pointer(
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a DOM element.
  on: Element,
  type: 'pointerdown' | 'pointerup' | 'pointercancel' | 'pointermove',
  init: Readonly<Pick<PointerEventInit, 'pointerType' | 'button' | 'buttons'>> = {},
) {
  on.dispatchEvent(
    new PointerEvent(type, { bubbles: true, pointerId: 5, pointerType: 'pen', ...init }),
  );
}

/** A finger's event on `on`, leaving `down` fingers on the screen, in a browser of either kind. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a DOM element.
function touch(on: Element, type: 'touchstart' | 'touchend' | 'touchcancel', down: number) {
  const touches = Array.from({ length: down });
  on.dispatchEvent(Object.assign(new Event(type, { bubbles: true }), { touches }));
}

describe('a press', () => {
  it.each([
    ['a pen that sends no touches', 'pen'],
    ['a mouse', 'mouse'],
  ])('keeps the page from rest until its click: %s', (_, pointerType) => {
    const { button, atRest } = following();
    expect(atRest()).toBe(true);
    pointer(button, 'pointerdown', { pointerType });
    expect(atRest()).toBe(false);
    pointer(button, 'pointerup', { pointerType });
    expect(atRest()).toBe(false);
    button.click();
    expect(atRest()).toBe(true);
  });

  it('that makes no click ends 150 ms after it lifts', () => {
    const { clock, button, atRest } = following();
    touch(button, 'touchstart', 1);
    clock.advance(60_000);
    expect(atRest()).toBe(false);
    touch(button, 'touchend', 0);
    clock.advance(149);
    expect(atRest()).toBe(false);
    clock.advance(1);
    expect(atRest()).toBe(true);
  });

  it('whose click the tap guard stops ends 150 ms after it lifts', async () => {
    const { clock, atRest } = following();
    const guard = installTapGuard(window, clock);
    onTestFinished(() => guard.stop());
    const onTap = vi.fn();
    const appeared = document.createElement('button');
    appeared.textContent = 'Just appeared';
    appeared.addEventListener('click', onTap);
    document.body.prepend(appeared);
    onTestFinished(() => appeared.remove());
    // The guard hears of what appeared once the page has told it.
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

    await userEvent.click(appeared);
    expect(onTap).not.toHaveBeenCalled();
    clock.advance(149);
    expect(atRest()).toBe(false);
    clock.advance(1);
    expect(atRest()).toBe(true);
  });

  it('that lands within 150 ms of another keeps the page from rest until it ends itself', () => {
    const { clock, button, atRest } = following();
    touch(button, 'touchstart', 1);
    touch(button, 'touchend', 0);
    clock.advance(100);
    touch(button, 'touchstart', 1);
    clock.advance(1000);
    expect(atRest()).toBe(false);
    touch(button, 'touchend', 0);
    // The first lift's own 150 ms would have ended here.
    clock.advance(100);
    expect(atRest()).toBe(false);
    clock.advance(50);
    expect(atRest()).toBe(true);
  });

  it('of two fingers lasts until both have lifted', () => {
    const { clock, button, atRest } = following();
    touch(button, 'touchstart', 1);
    touch(button, 'touchstart', 2);
    touch(button, 'touchend', 1);
    clock.advance(1000);
    expect(atRest()).toBe(false);
    touch(button, 'touchend', 0);
    clock.advance(150);
    expect(atRest()).toBe(true);
  });

  it.each(['touchend', 'touchcancel'] as const)('ends at a %s', (lift) => {
    const { clock, button, atRest } = following();
    touch(button, 'touchstart', 1);
    touch(button, lift, 0);
    clock.advance(150);
    expect(atRest()).toBe(true);
  });

  it('of a pen ends when the browser takes the pen over, as to scroll', () => {
    const { clock, button, atRest } = following();
    pointer(button, 'pointerdown');
    pointer(button, 'pointercancel');
    clock.advance(150);
    expect(atRest()).toBe(true);
  });

  it('of a mouse let go where the page couldn’t hear ends as the mouse next moves', () => {
    const { clock, button, atRest } = following();
    pointer(button, 'pointerdown', { pointerType: 'mouse' });
    pointer(button, 'pointermove', { pointerType: 'mouse', buttons: 1 });
    clock.advance(1000);
    expect(atRest()).toBe(false);
    pointer(button, 'pointermove', { pointerType: 'mouse', buttons: 0 });
    clock.advance(150);
    expect(atRest()).toBe(true);
  });

  it('of a mouse’s other button leaves the page at rest', () => {
    const { button, atRest } = following();
    pointer(button, 'pointerdown', { pointerType: 'mouse', button: 2 });
    expect(atRest()).toBe(true);
  });

  // Not in WebKit: these hold a finger down through `cdp()`, which only Chromium has.
  describe.skipIf(server.browser === 'webkit')('of a real finger', () => {
    /** The middle of `button`. */
    // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a DOM element.
    function middleOf(button: Element) {
      const { left, top, width, height } = button.getBoundingClientRect();
      return { x: Math.round(left + width / 2), y: Math.round(top + height / 2) };
    }

    it('ends as it lifts from something that has left the page', async () => {
      const { clock, button, atRest } = following();
      const finger = await putAFingerAt(middleOf(button));
      expect(atRest()).toBe(false);
      button.remove();
      clock.advance(1000);
      expect(atRest()).toBe(false);
      await liftTheFinger(finger);
      clock.advance(150);
      expect(atRest()).toBe(true);
    });

    it('ends as the last of two on something that has left the page lifts', () => {
      const { clock, button, atRest } = following();
      const [one, two] = [1, 2].map(
        (identifier) => new Touch({ identifier, target: button, clientX: 5, clientY: 5 }),
      );
      assert(one !== undefined && two !== undefined);
      /** One finger's event, leaving `down` on the button, wherever that is now. */
      function sends(type: 'touchstart' | 'touchend', ...down: readonly Touch[]) {
        const touches = [...down];
        button.dispatchEvent(
          new TouchEvent(type, { bubbles: true, touches, targetTouches: touches }),
        );
      }
      sends('touchstart', one);
      sends('touchstart', one, two);
      button.remove();
      sends('touchend', two);
      clock.advance(1000);
      expect(atRest()).toBe(false);
      sends('touchend');
      clock.advance(150);
      expect(atRest()).toBe(true);
    });

    it('goes on while it moves, though the browser takes its pointer over to scroll', async () => {
      const { clock, button, atRest } = following();
      let taken = false;
      button.addEventListener('pointercancel', () => {
        taken = true;
      });
      const finger = await putAFingerAt(middleOf(button));
      await wiggleTheFinger(finger);
      button.dispatchEvent(
        new PointerEvent('pointercancel', { bubbles: true, pointerType: 'touch' }),
      );
      expect(taken).toBe(true);
      clock.advance(1000);
      expect(atRest()).toBe(false);
      await liftTheFinger(finger);
      clock.advance(150);
      expect(atRest()).toBe(true);
    });
  });
});

describe('a scroll of the page', () => {
  it('keeps it from rest until the browser says it ended', async () => {
    const { clock, atRest } = following();
    await onAPhone();
    let ended = false;
    // Held from the page, so it's still scrolling however long the test's steps take.
    // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a DOM event.
    function hold(event: Event) {
      event.stopPropagation();
      ended = true;
    }
    window.addEventListener('scrollend', hold, true);
    onTestFinished(() => window.removeEventListener('scrollend', hold, true));
    await pageScrolls(10);
    await expect.poll(() => ended).toBe(true);
    clock.advance(999);
    expect(atRest()).toBe(false);
    window.removeEventListener('scrollend', hold, true);
    document.dispatchEvent(new Event('scrollend'));
    expect(atRest()).toBe(true);
  });

  it('ends 150 ms after it last moved, on a browser that doesn’t say', async () => {
    const { clock, atRest } = following(withoutScrollEnd);
    await onAPhone();
    await pageScrolls(10);
    clock.advance(100);
    await pageScrolls(10);
    clock.advance(149);
    expect(atRest()).toBe(false);
    clock.advance(1);
    expect(atRest()).toBe(true);
  });

  it('isn’t one of something in the page', () => {
    const { button, atRest } = following();
    button.dispatchEvent(new Event('scroll'));
    expect(atRest()).toBe(true);
  });
});

describe('a layer that covers the page', () => {
  /** Puts a layer on the page with the tap guard's `mark`, inside something else, as a sheet's is. */
  function layer(mark: 'cover' | 'notice') {
    const around = document.createElement('div');
    around.innerHTML = `<div data-tap-layer="${mark}"></div>`;
    document.body.append(around);
    onTestFinished(() => around.remove());
    return around;
  }

  it('keeps it from rest until none does', async () => {
    const { atRest } = following();
    const [first, second] = [layer('cover'), layer('cover')];
    await expect.poll(atRest).toBe(false);
    first.remove();
    // The page tells of a change in a microtask, which this outlasts.
    await Promise.resolve();
    expect(atRest()).toBe(false);
    second.remove();
    await expect.poll(atRest).toBe(true);
  });

  it('counts when it was there before anything subscribed', () => {
    layer('cover');
    expect(following().atRest()).toBe(false);
  });

  it('isn’t a notice, such as a toast', async () => {
    const { atRest } = following();
    layer('notice');
    await Promise.resolve();
    expect(atRest()).toBe(true);
  });
});

describe('subscribing', () => {
  it('hears only when the answer changes', () => {
    const { button, heard } = following();
    touch(button, 'touchstart', 1);
    touch(button, 'touchstart', 2);
    expect(heard).toStrictEqual([true, false]);
  });

  it('listens to the page until nobody subscribes, and then starts again', () => {
    const clock = fakeScheduler();
    const pageRest = createPageRest(document, clock);
    const [one, two] = [vi.fn(), vi.fn()];
    const [stopOne, stopTwo] = [pageRest.subscribe(one), pageRest.subscribe(two)];
    stopOne();
    touch(document.body, 'touchstart', 1);
    expect(one).not.toHaveBeenCalled();
    expect(two).toHaveBeenCalledOnce();
    expect(pageRest.atRest()).toBe(false);
    touch(document.body, 'touchend', 0);
    document.dispatchEvent(new Event('scroll'));
    expect(clock.pending()).toBe(2);
    stopTwo();
    expect(clock.pending()).toBe(0);
    touch(document.body, 'touchstart', 1);
    expect(clock.pending()).toBe(0);
    onTestFinished(pageRest.subscribe(two));
    expect(pageRest.atRest()).toBe(true);
  });

  it('throws where no root provides the page’s rest, and gives what one does', async () => {
    await expect(renderHook(() => usePageRest())).rejects.toThrow('No PageRestContext provider');
    const { wrapper } = fakePageRest();
    const hook = await renderHook(() => usePageRest(), { wrapper });
    expect(hook.result.current).toBe(true);
  });
});
