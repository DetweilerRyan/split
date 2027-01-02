// What a motion test of a sheet does and waits for on real motion: a finger's drag, which the
// browser scrolls the sheet for, the wheel turned over what the sheet holds, the end of the browser's
// own animated scrolling of that, which reduced motion doesn't stop, where a sheet comes to rest and
// whether it slid on the way, and a sheet's slide away, held part way. What works on simulated time
// too is in Sheet.testing.tsx.

import { assert, expect, onTestFinished } from 'vitest';
import { cdp, type Locator, userEvent } from 'vitest/browser';

/**
 * Resolves at the next `scrollend` of `scroller`, such as the sheet's content once a key has
 * scrolled it. Call it before the action that scrolls, so the end can't come first.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- elements are DOM nodes, which a readonly type can't describe.
export function scrollEndsOf(scroller: Element): Promise<void> {
  return new Promise((resolve) => {
    scroller.addEventListener('scrollend', () => resolve(), { once: true });
  });
}

/**
 * Turns the wheel by `distance` pixels over `target`, in an open sheet. `target` must already be in
 * view: this doesn't scroll it there, and waits for it until the test times out. Use it where
 * `userEvent.wheel` alone can send the sheet away (#560), as motion testing says.
 *
 * `userEvent.wheel` moves the pointer to `target` first. When a move lands on something else
 * meanwhile, Playwright scrolls `target` to the screen's bottom edge and tries again. That leaves the
 * sheet less than half way up, so it snaps out of sight and closes, and the wheel waits for what the
 * sheet held until the test times out. WebKit sends such a move: 100 to 260 ms after a sheet's rise
 * ends, it repeats the pointer's last one, where the opener was tapped, which the scrim now covers.
 *
 * So this moves the pointer first, with no scrolling between tries. `userEvent.wheel` then moves it
 * again, and would still scroll if that move missed, but a move WebKit repeats by then lands on
 * `target` too.
 */
export async function wheelOver(target: Locator, distance: number) {
  await userEvent.hover(target, { scroll: 'none' });
  await userEvent.wheel(target, { delta: { y: distance } });
}

/**
 * Waits until the sheet `heading` names is fully open, its dialog scrolled to its end, and gives the
 * heading's top there. Unlike `untilStill`, it can't take a rise a busy machine has yet to draw for
 * a sheet that has stopped: WebKit under load can leave one where it is for over 400 ms (#509).
 */
export async function untilOpen(heading: Locator) {
  let top = Number.NaN;
  await expect
    .poll(
      () => {
        const element = heading.element();
        const dialog = element.closest('dialog');
        assert(dialog !== null);
        top = element.getBoundingClientRect().top;
        return dialog.scrollHeight - dialog.clientHeight - dialog.scrollTop;
      },
      {
        timeout: 5000,
        message: 'The sheet never rose fully: its dialog never scrolled to its end.',
      },
    )
    .toBe(0);
  return top;
}

/**
 * Waits until `locator` has stopped moving: in the same place at three reads in a row, 200 ms
 * apart, and gives its top. Unlike Playwright's own wait for a still element, it doesn't scroll the
 * element into view, which would stop the sheet mid-rise.
 */
export async function untilStill(locator: Locator) {
  const tops: number[] = [];
  await expect
    .poll(
      () => {
        tops.push(locator.element().getBoundingClientRect().top);
        const [a, b, c] = tops.slice(-3);
        return tops.length >= 3 && a === b && b === c;
      },
      {
        interval: 200,
        timeout: 5000,
        message:
          'It was never in the same place at three reads in a row within 5 s: it never stopped moving, or the machine was too slow to read it three times.',
      },
    )
    .toBe(true);
  return tops.at(-1);
}

/** What can say where it is on screen, such as an element. */
export type Placed = { readonly getBoundingClientRect: () => DOMRect };

/** Whether the heading has slid more than 20 px down from where it was open, at `openTop`. */
export function slidPast(openTop: number) {
  return ({ heading }: { readonly heading: Placed }) =>
    heading.getBoundingClientRect().top > openTop + 20;
}

/**
 * Follows the sheet's scrolls from now until the test ends. Returns what says whether it has slid
 * more than 20 px down from where it was open, at `openTop`, at any of them.
 */
export function followSlide(heading: Locator, openTop: number) {
  const parts = { heading: heading.element() };
  const past = slidPast(openTop);
  let slid = false;
  function scrolled() {
    slid ||= past(parts);
  }
  const listening = { capture: true, passive: true } as const;
  document.addEventListener('scroll', scrolled, listening);
  onTestFinished(() => document.removeEventListener('scroll', scrolled, listening));
  return () => slid;
}

/**
 * Sends one touch event through the browser's own input, at `timestamp` seconds since the epoch.
 * The browser answers once it has taken the touch, which can be before the page hears it, so `drag`
 * waits for the page to hear the last.
 */
async function touch(
  type: 'touchStart' | 'touchMove' | 'touchEnd',
  point: { readonly x: number; readonly y: number } | undefined,
  timestamp: number,
) {
  await cdp().send('Input.dispatchTouchEvent', {
    type,
    touchPoints: point === undefined ? [] : [point],
    timestamp,
  });
}

/** Now, in seconds since the epoch, as CDP takes a touch's time. */
function now() {
  return (performance.timeOrigin + performance.now()) / 1000;
}

/** The middle of what `locator` finds, where it is now. */
function middle(locator: Locator) {
  const box = locator.element().getBoundingClientRect();
  return { x: Math.round(box.left + box.width / 2), y: Math.round(box.top + box.height / 2) };
}

/**
 * Touches the middle of `from`, drags the finger down the screen by `distance` pixels, or up it
 * for a negative one, over `milliseconds`, and lifts it. The browser's own scrolling handles the
 * touches, as it would a person's. Each touch carries its time, so the browser reads the drag's
 * speed from them, not from when the busy test machine gets round to sending them. It resolves once
 * the page has handled the lift, and so every touch before it: the sheet's own listeners hear the
 * lift even once the browser scrolls for the drag. A drag the page never gets fails here.
 */
export async function drag(from: Locator, distance: number, milliseconds = 100) {
  const { x, y } = middle(from);
  const steps = 10;
  const start = now();
  function at(step: number) {
    return start + (milliseconds * step) / steps / 1000;
  }
  let lifted = false;
  function heardLift() {
    lifted = true;
  }
  const once = { capture: true, passive: true, once: true } as const;
  // The lift goes to what the finger went down on, which needn't be `from` itself.
  function heardFinger({ target }: Readonly<Event>) {
    target?.addEventListener('touchend', heardLift, once);
  }
  window.addEventListener('touchstart', heardFinger, once);
  try {
    await touch('touchStart', { x, y }, at(0));
    for (let step = 1; step <= steps; step += 1) {
      await touch('touchMove', { x, y: y + Math.round((distance * step) / steps) }, at(step));
    }
    // Lifted where it stopped, a moment later, so the drag ends at rest rather than mid-flick.
    await touch('touchEnd', undefined, at(steps + 1));
    // Retried in a task of its own, so the page's own listeners for the lift have all run.
    await expect
      .poll(() => lifted, { message: 'The page never handled the lift that ended the drag.' })
      .toBe(true);
  } finally {
    window.removeEventListener('touchstart', heardFinger, { capture: true });
  }
}

/** How things stood as a sheet started to leave. */
type AsASheetLeft = {
  /** Whether the sheet was inert, so taps and focus passed it by. */
  readonly inert: boolean;
  /** Whether it was still modal, which makes the page behind it inert. */
  readonly modal: boolean;
  readonly focused: Element | null;
};

/**
 * Holds the next sheet to leave still, part way down its slide, for as long as the test needs: a
 * real key or tap is a round trip to the browser, which can outlast the slide, about 250 ms in
 * WebKit, on a busy machine. Call it before the action that closes the sheet. The sheet is then as
 * the app leaves it while it slides: marked as leaving, inert, on screen, and not yet gone.
 *
 * It jumps the sheet half way down, which stops the browser's smooth scroll, as soon as the sheet
 * is marked as leaving, before the browser draws any of the slide. It keeps the end of that jump
 * from the sheet, which would take it for the end of its slide, and go.
 *
 * A held sheet never leaves, so a real tap or key waits out a page handed back late. Check what
 * `held` gives too: how things stood before the jump.
 */
export function holdSheetMidSlide() {
  let dialog: HTMLDialogElement | null = null;
  let asItLeft: AsASheetLeft | null = null;
  let atRest = false;

  function seek() {
    const leaving = document.querySelector('dialog[data-leaving]');
    if (!(leaving instanceof HTMLDialogElement)) return;
    marked.disconnect();
    dialog = leaving;
    asItLeft = {
      inert: leaving.hasAttribute('inert'),
      modal: leaving.matches(':modal'),
      focused: document.activeElement,
    };
    dialog.scrollTo({
      top: Math.round((dialog.scrollHeight - dialog.clientHeight) / 2),
      behavior: 'instant',
    });
  }
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a DOM event.
  function ended(event: Event) {
    if (dialog === null || event.target !== dialog) return;
    event.stopPropagation();
    atRest = true;
  }
  function stop() {
    marked.disconnect();
    window.removeEventListener('scrollend', ended, true);
  }

  const marked = new MutationObserver(seek);
  marked.observe(document, { subtree: true, attributes: true, attributeFilter: ['data-leaving'] });
  // On the window, on its way down, so before the sheet hears it.
  window.addEventListener('scrollend', ended, true);
  onTestFinished(stop);

  return {
    /**
     * Resolves once the sheet is held still, with how things stood as it started to leave: once the
     * app's code that sent it away had run, and before anything that code left for later.
     */
    async held(): Promise<AsASheetLeft> {
      await expect
        .poll(() => atRest, {
          timeout: 3000,
          message:
            'No sheet was held mid-slide: none started to leave, it went at once, or its jump never ended.',
        })
        .toBe(true);
      assert(asItLeft !== null);
      return asItLeft;
    },
    /** Lets the sheet slide the rest of the way out, smoothly, as the app sent it. */
    letGo(): void {
      stop();
      dialog?.scrollTo({ top: 0 });
    },
  };
}
