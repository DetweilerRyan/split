// The tap guard: a tap acts only on a control the person could have seen where it is. How to use
// it, and what it hides, are in tapGuard.readme.md beside it.

import { controlOf, HELD } from './_tap-guard/controls';
import { followNotices } from './_tap-guard/notices';
import { followSettling } from './_tap-guard/settling';

/** What the guard uses of the page's window: its document, its events and its frames. */
export type TapGuardWindow = {
  readonly document: Document;
  readonly addEventListener: Window['addEventListener'];
  readonly removeEventListener: Window['removeEventListener'];
  readonly requestAnimationFrame: (run: () => void) => number;
  readonly cancelAnimationFrame: (frame: number) => void;
};

/** What the guard times with: a monotonic clock and a timer, real or a test's fake. */
export type TapGuardClock = {
  /** The time in milliseconds on a monotonic clock. */
  readonly now: () => number;
  /** Calls `done` after `ms` whole milliseconds; returns what cancels it. */
  readonly after: (ms: number, done: () => void) => () => void;
};

/** A running guard. */
export type TapGuard = {
  /** Removes the guard, and everything it set on the page. */
  readonly stop: () => void;
  /**
   * Resolves once nothing on the page has moved for two frames, so the guard has seen every
   * change. A test awaits it before moving a fake clock on.
   */
  readonly settled: () => Promise<void>;
};

/** How long a control stays still, after it appears or moves, before it takes a tap. */
const HOLD_MS = 500;

/** How far a control moves before it counts as moved. */
const MOVE_PX = 10;

/**
 * How long the page goes without a scroll before the person's own scroll counts as stopped. A
 * guess from the spike (#442), to tune.
 */
const SCROLL_STOPS_MS = 250;

/**
 * Guards every tap on `win`'s page, timed by `clock`, until `stop`. The app installs one, at its
 * composition root.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the page's window, whose DOM document it watches.
export function installTapGuard(win: TapGuardWindow, clock: TapGuardClock): TapGuard {
  const page = win.document;
  const settling = followSettling(page, clock, win, {
    holdMs: HOLD_MS,
    movePx: MOVE_PX,
    scrollStopsMs: SCROLL_STOPS_MS,
  });
  const notices = followNotices(page, clock, HOLD_MS);
  // The control the press now down is being ignored on, the pointer pressing it, and whether its
  // click is still to come.
  let held: Element | null = null;
  let heldPointer: number | null = null;
  let ignoringClick = false;

  function release() {
    held?.removeAttribute(HELD);
    held = null;
    heldPointer = null;
  }

  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a DOM event.
  function lifted(event: PointerEvent) {
    if (event.pointerId === heldPointer) release();
  }

  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a DOM event.
  function pressed(event: PointerEvent) {
    // A second finger is no tap, and leaves the press held as it is.
    if (!tapLike(event)) return;
    release();
    ignoringClick = false;
    const control = controlOf(event.target);
    if (control === null || clock.now() >= settling.readyAt(control)) return;
    // No compatibility mouse events, focus or selection follow. The event itself still reaches
    // every listener, so a drag or a scroll that starts here steers as usual.
    event.preventDefault();
    ignoringClick = true;
    held = control;
    heldPointer = event.pointerId;
    control.setAttribute(HELD, '');
  }

  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a DOM event.
  function clicked(event: MouseEvent) {
    // A click from the keyboard, a screen reader or a script has `detail` 0, and acts at once.
    if (!ignoringClick || event.detail === 0) return;
    ignoringClick = false;
    event.preventDefault();
    event.stopImmediatePropagation();
  }

  const capture = { capture: true } as const;
  win.addEventListener('pointerdown', pressed, capture);
  win.addEventListener('pointerup', lifted, capture);
  win.addEventListener('pointercancel', lifted, capture);
  win.addEventListener('click', clicked, capture);
  const repeats = ignoreRepeatsElsewhere(win);

  return {
    settled: () => settling.settled(),
    stop() {
      win.removeEventListener('pointerdown', pressed, capture);
      win.removeEventListener('pointerup', lifted, capture);
      win.removeEventListener('pointercancel', lifted, capture);
      win.removeEventListener('click', clicked, capture);
      repeats.stop();
      release();
      settling.stop();
      notices.stop();
    },
  };
}

/** Whether `event` starts what could be a tap: a primary touch or pen, or a mouse's main button. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a DOM event.
function tapLike(event: PointerEvent): boolean {
  return event.isPrimary && (event.pointerType !== 'mouse' || event.button === 0);
}

/**
 * Stops a held Enter's or Space's repeats from reaching a control focus moved to while the key was
 * down, on `win`'s page, until `stop`.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the page's window.
function ignoreRepeatsElsewhere(win: TapGuardWindow) {
  // What had focus when the key now held went down.
  let keyTarget: EventTarget | null = null;

  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a DOM event.
  function keyed(event: KeyboardEvent) {
    if (!event.repeat) {
      keyTarget = event.target;
      return;
    }
    if (event.target !== keyTarget && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }

  const capture = { capture: true } as const;
  win.addEventListener('keydown', keyed, capture);
  return { stop: () => win.removeEventListener('keydown', keyed, capture) };
}
