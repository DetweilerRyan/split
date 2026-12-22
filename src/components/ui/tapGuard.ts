// The tap guard: a tap acts only on a control the person could have seen where it is. How to use
// it, and what it hides, are in tapGuard.readme.md beside it.

import { controlOf, HELD } from './_tap-guard/controls';
import { followNotices } from './_tap-guard/notices';
import { followOwnScroll, pageScroller } from './_tap-guard/ownScroll';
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
 * Guards every tap on `win`'s page, timed by `clock`, until `stop`. The app installs one, at its
 * composition root.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the page's window, whose DOM document it watches.
export function installTapGuard(win: TapGuardWindow, clock: TapGuardClock): TapGuard {
  const page = win.document;
  const settling = followSettling(page, clock, win, {
    holdMs: HOLD_MS,
    movePx: MOVE_PX,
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
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a DOM element.
  function takesTaps(element: Element) {
    const control = controlOf(element) ?? element;
    return untilTakesTaps(settling, clock, () =>
      Math.max(settling.readyAt(control), notices.passesUntil(element)),
    );
  }
  running.set(page, takesTaps);

  return {
    settled: () => settling.settled(),
    stop() {
      if (running.get(page) === takesTaps) running.delete(page);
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

/** Whether the person has scrolled a page themselves, since they were last forgotten. */
export type OwnPageScroll = {
  /** Whether the person has scrolled the page itself since `forget`, or since it started. */
  readonly scrolled: () => boolean;
  /**
   * Forgets their scrolls so far, as once the page's scroll has ended: a scroll the page makes
   * itself after it doesn't carry theirs on. One that starts soon enough after their last wheel,
   * pan or key to count as theirs, by the rule's window, still counts after `forget()`, just as it
   * would have without it: nothing tells the page's own scroll from theirs then.
   */
  readonly forget: () => void;
  /** Stops following, and removes everything it set on the page. */
  readonly stop: () => void;
};

/**
 * Follows whether the person has scrolled `page` itself, by the same rule as the guard's for their
 * own scroll, timed by `clock`. It runs on its own: it asks no running guard, and needs none.
 */
export function followOwnPageScroll(
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the page it watches, a DOM document.
  page: Document,
  clock: Pick<TapGuardClock, 'now'>,
): OwnPageScroll {
  let scrolled = false;
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- what the scroll moved, a DOM element.
  const ownScroll = followOwnScroll(page, clock, (scroller: Element, theirs: boolean) => {
    if (theirs && scroller === pageScroller(page)) scrolled = true;
  });
  return {
    scrolled: () => scrolled,
    forget() {
      scrolled = false;
      ownScroll.forget();
    },
    stop: () => ownScroll.stop(),
  };
}

/** Waits until the guard running on a page would take a tap on an element. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a DOM element.
type TakesTaps = (element: Element) => Promise<void>;

/** The guard running on each page, by what it answers `whenTakesTaps` with. */
const running = new WeakMap<Document, TakesTaps>();

/**
 * Resolves once the tap guard running on `element`'s page would take a tap on it, or at once if
 * none runs there. A story's `play` awaits it before tapping a control that has just appeared or
 * moved, as a person waits to see it, then taps once.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a DOM element.
export function whenTakesTaps(element: Element): Promise<void> {
  return running.get(element.ownerDocument)?.(element) ?? Promise.resolve();
}

/**
 * Resolves once `readyAt` has passed on `clock`: once nothing moves, then once its wait is over,
 * and again if the wait grew meanwhile, as when a control moves again.
 */
async function untilTakesTaps(
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the guard's own follower, which it asks.
  settling: ReturnType<typeof followSettling>,
  clock: TapGuardClock,
  readyAt: () => number,
): Promise<void> {
  for (;;) {
    // oxlint-disable-next-line no-await-in-loop -- Each check waits for the page to settle first.
    await settling.settled();
    const wait = readyAt() - clock.now();
    if (wait <= 0) return;
    // While it can't take a tap at all, such as while it moves, settling again says when to look.
    // A timer takes whole milliseconds, so it waits until just after.
    // oxlint-disable-next-line no-await-in-loop -- Each check waits for the page to settle first.
    if (wait !== Infinity) await new Promise<void>((done) => clock.after(Math.ceil(wait), done));
  }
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
