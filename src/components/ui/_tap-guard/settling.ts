// When each control on the page settled, for the tap guard (../tapGuard.readme.md). It reads each
// control's box at every frame while anything may be moving, and once more at touch-down. Observers
// and events only wake it; the boxes decide. ../tapGuard.meta.md says why.

/** What the guard tells the time by: a monotonic clock, real or a test's fake. */
export type Clock = { readonly now: () => number };

/** The page's animation frames. */
export type Frames = {
  readonly requestAnimationFrame: (run: () => void) => number;
  readonly cancelAnimationFrame: (frame: number) => void;
};

/** What counts as a control: what a tap activates. */
const CONTROL = [
  'button',
  'a[href]',
  'input',
  'select',
  'textarea',
  'label',
  'summary',
  '[role="button"]',
  '[role="link"]',
  '[role="checkbox"]',
  '[role="radio"]',
  '[role="switch"]',
  '[role="tab"]',
  '[role="menuitem"]',
  '[role="option"]',
].join(', ');

/** What the settling reads: every control, and each dialog, whose backdrop takes taps too. */
const SAMPLED = `${CONTROL}, dialog`;

/** The marker of a layer that hides what's under it, such as a sheet's panel. */
const COVER = '[data-tap-layer="cover"]';

/**
 * The control a tap on `target` would act on: its nearest control, or else its nearest dialog,
 * since a tap on a dialog's backdrop, or on what it holds that isn't a control, reaches the dialog.
 */
export function controlOf(target: EventTarget | null): Element | null {
  if (!(target instanceof Element)) return null;
  return target.closest(CONTROL) ?? target.closest('dialog');
}

/** A box on screen. */
type Box = { readonly x: number; readonly y: number; readonly w: number; readonly h: number };

/** What the settling knows of one control. */
type Seen = {
  /** Where it came to rest, or `null` while it isn't drawn. */
  readonly anchor: Box | null;
  /** Where it was at the last read. */
  readonly last: Box | null;
  /** Whether it's 10 px or more from `anchor`, and hasn't come to rest. */
  readonly moving: boolean;
  /** Whether it can't be seen: not drawn, fading or moving in, or covered. */
  readonly hidden: boolean;
  /** When it last appeared or moved, on the clock; `-Infinity` for one there from the start. */
  readonly since: number;
};

/** What a read of one control needs to know of the page at that moment. */
type PageNow = {
  readonly now: number;
  /** Whether the person's own scroll is moving the page. */
  readonly ownScroll: boolean;
  /** The elements an animation now moves, fades or resizes, view transitions aside. */
  readonly animated: ReadonlySet<Element>;
  /** The modal dialog up, if any, which makes the rest of the page inert behind it. */
  readonly modal: Element | null;
  /** Each cover's element and box. */
  readonly covers: readonly { readonly element: Element; readonly box: Box }[];
};

/** The settling's own rules, which the guard's readme states. */
export type SettlingRules = {
  /** How long a control must stay still, after it appears or moves, before it takes a tap. */
  readonly holdMs: number;
  /** How far a control must move to count as moved. */
  readonly movePx: number;
  /** How long the page must go without a scroll for the person's own scroll to have stopped. */
  readonly scrollStopsMs: number;
};

/**
 * Follows when each control on `page` settled, by `clock`, reading boxes at `frames`. `readyAt`
 * says when a control may take a tap: `Infinity` while it can't, such as while it moves.
 */
export function followSettling(
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the page it watches, a DOM document.
  page: Document,
  clock: Clock,
  frames: Frames,
  rules: SettlingRules,
) {
  const seen = new WeakMap<Element, Seen>();
  let started = false;
  let lastReadAt = -Infinity;
  const loop = readEachFrame(frames, readAll);
  const ownScroll = followOwnScroll(page, clock, rules.scrollStopsMs, loop.wake);
  const transitions = followTransitions(page);

  function pageNow(): PageNow {
    const now = clock.now();
    return readPage(page, now, ownScroll.goesOn(now));
  }

  /**
   * Reads one control, and returns whether anything about it changed. While a view transition
   * plays, what moved since `transitionFrom` still counts as moving.
   */
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a DOM element.
  function read(control: Element, at: PageNow, transitionFrom: number | null): boolean {
    const box = boxOf(control);
    const hidden = unseen(control, box, at);
    const before = seen.get(control);
    const next =
      before === undefined
        ? { anchor: box, last: box, moving: false, hidden, since: started ? at.now : -Infinity }
        : nextSeen(before, { box, hidden, now: at.now, ownScroll: at.ownScroll }, rules.movePx);
    seen.set(control, heldThroughTransition(next, transitionFrom, at.now));
    return before === undefined ? started : changedSince(before, next);
  }

  /** Reads every control, and returns whether anything is still changing. */
  function readAll(): boolean {
    const at = pageNow();
    const transitionFrom = transitions.from(lastReadAt, at.now);
    let changed = false;
    for (const control of page.querySelectorAll(SAMPLED)) {
      changed = read(control, at, transitionFrom) || changed;
    }
    started = true;
    lastReadAt = at.now;
    return changed || transitionFrom !== null || at.animated.size > 0;
  }

  const stopWaking = wakeOnChange(
    page,
    () => {
      readAll();
      loop.wake();
    },
    loop.wake,
  );
  readAll();

  return {
    /** When `control` may take a tap, on the clock: `Infinity` while it can't yet. */
    // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a DOM element.
    readyAt(control: Element): number {
      // Read once more, so a move nothing woke the reads for still counts.
      const at = pageNow();
      read(control, at, null);
      loop.wake();
      // While a view transition plays, the page under it is already where it ends, and in Chromium
      // its boxes may not show a move on the transition's first frame: hold every control.
      if (viewTransitionPlays(page) || at.ownScroll) return Infinity;
      return readyFrom(seen.get(control), rules.holdMs);
    },
    /** Resolves once nothing has changed for two frames. */
    settled: () => loop.settled(),
    stop() {
      stopWaking();
      ownScroll.stop();
      loop.stop();
    },
  };
}

/** What `page` shows at `now` that a read of a control goes by. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the page it reads.
function readPage(page: Document, now: number, ownScroll: boolean): PageNow {
  return {
    now,
    ownScroll,
    animated: animatedElements(page),
    modal: page.querySelector('dialog:modal'),
    covers: [...page.querySelectorAll(COVER)].flatMap((element) => {
      const box = boxOf(element);
      return box === null || !takesTaps(element) ? [] : [{ element, box }];
    }),
  };
}

/**
 * Calls `readAll` at each of `frames` once woken, until it reports nothing changing for two
 * frames in a row.
 */
function readEachFrame(frames: Frames, readAll: () => boolean) {
  let frame: number | null = null;
  let stillFrames = 0;
  let waiters: readonly (() => void)[] = [];

  function tick() {
    frame = null;
    stillFrames = readAll() ? 0 : stillFrames + 1;
    if (stillFrames < 2) {
      frame = frames.requestAnimationFrame(tick);
      return;
    }
    const settled = waiters;
    waiters = [];
    for (const resolve of settled) resolve();
  }

  function wake() {
    stillFrames = 0;
    frame ??= frames.requestAnimationFrame(tick);
  }

  return {
    wake,
    /** Resolves once nothing has changed for two frames. */
    settled(): Promise<void> {
      return new Promise((resolve) => {
        waiters = [...waiters, resolve];
        wake();
      });
    },
    stop() {
      if (frame !== null) frames.cancelAnimationFrame(frame);
      frame = null;
    },
  };
}

/**
 * Calls `changed` at once on any change to `page`, before the browser handles the next input or
 * scroll, so its time is when it happened, not the next frame's. Calls `wake` when something may
 * have started or stopped moving. Returns what stops it.
 */
function wakeOnChange(
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the page it watches, a DOM document.
  page: Document,
  changed: () => void,
  wake: () => void,
) {
  const mutations = new MutationObserver(changed);
  mutations.observe(page.documentElement, {
    subtree: true,
    childList: true,
    attributes: true,
    characterData: true,
  });
  const resizes = new ResizeObserver(wake);
  resizes.observe(page.documentElement);
  const listening = { capture: true, passive: true } as const;
  const wakers = [
    'animationstart',
    'animationend',
    'animationcancel',
    'transitionrun',
    'transitionend',
    'transitioncancel',
  ] as const;
  for (const type of wakers) page.addEventListener(type, wake, listening);
  return () => {
    mutations.disconnect();
    resizes.disconnect();
    for (const type of wakers) page.removeEventListener(type, wake, listening);
  };
}

/** Follows the view transition playing on `page`, if any. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the page it reads.
function followTransitions(page: Document) {
  let from: number | null = null;
  return {
    /**
     * From when the view transition now playing counts moves, or `null` while none plays. It plays
     * the change it shows after the page has made it, so moves count from the read before it was
     * seen: `lastReadAt`, or `now` on the first read.
     */
    from(lastReadAt: number, now: number): number | null {
      from = viewTransitionPlays(page) ? (from ?? Math.min(lastReadAt, now)) : null;
      return from;
    },
  };
}

/**
 * What moved since a view transition began, from `transitionFrom`, is still moving until it ends:
 * the person sees its snapshot travel there.
 */
function heldThroughTransition(entry: Seen, transitionFrom: number | null, now: number): Seen {
  return transitionFrom !== null && entry.since >= transitionFrom
    ? { ...entry, since: now }
    : entry;
}

/** What one read finds of a control already seen. */
type Reading = {
  readonly box: Box | null;
  readonly hidden: boolean;
  readonly now: number;
  /** Whether the person's own scroll is moving the page. */
  readonly ownScroll: boolean;
};

/** What the settling knows of a control after a read finds `reading`, given what it knew `before`. */
function nextSeen(before: Seen, reading: Reading, movePx: number): Seen {
  const { box, hidden, now } = reading;
  // Not drawn counts as hidden too.
  if (hidden || box === null) return { ...before, last: box, moving: false, hidden: true };
  // Appeared: drawn, uncovered, or done fading in, where it couldn't be seen before.
  if (before.hidden) return { anchor: box, last: box, moving: false, hidden, since: now };
  // Still: it comes to rest where it is.
  if (sameBox(box, before.last)) return { ...before, anchor: box, moving: false };
  // The person's own scroll moved it: they steered it there, so it's where they expect.
  if (reading.ownScroll) return { ...before, anchor: box, last: box, moving: false };
  const moving = before.moving || distance(box, before.anchor ?? box) >= movePx;
  return { ...before, last: box, moving, since: moving ? now : before.since };
}

/** Whether a read changed anything the guard goes by, which keeps the reads going. */
function changedSince(before: Seen, after: Seen): boolean {
  return (
    before.hidden !== after.hidden ||
    before.since !== after.since ||
    !sameBox(before.last, after.last)
  );
}

/** When a control the settling knows as `entry` may take a tap: `Infinity` while it can't yet. */
function readyFrom(entry: Seen | undefined, holdMs: number): number {
  if (entry === undefined) return -Infinity;
  if (entry.hidden || entry.moving) return Infinity;
  return entry.since + holdMs;
}

/**
 * Follows the person's own scroll on `page`: one they steered by wheel, touch or key within
 * `stopsMs` before, or one carrying on such a scroll, as a flick's momentum does. Calls `scrolled`
 * at every scroll.
 */
function followOwnScroll(
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the page it watches, a DOM document.
  page: Document,
  clock: Clock,
  stopsMs: number,
  scrolled: () => void,
) {
  let steeredAt = -Infinity;
  let ownScrollAt = -Infinity;

  function goesOn(now: number) {
    return now - ownScrollAt < stopsMs;
  }

  function steered() {
    steeredAt = clock.now();
  }

  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a DOM event.
  function steeredByKey(event: KeyboardEvent) {
    if (SCROLL_KEYS.has(event.key)) steered();
  }

  function scroll() {
    const now = clock.now();
    if (now - steeredAt < stopsMs || goesOn(now)) ownScrollAt = now;
    scrolled();
  }

  const listening = { capture: true, passive: true } as const;
  page.addEventListener('scroll', scroll, listening);
  page.addEventListener('wheel', steered, listening);
  page.addEventListener('touchmove', steered, listening);
  page.addEventListener('keydown', steeredByKey, listening);
  return {
    /** Whether the person's own scroll still goes on at `now`. */
    goesOn,
    stop() {
      page.removeEventListener('scroll', scroll, listening);
      page.removeEventListener('wheel', steered, listening);
      page.removeEventListener('touchmove', steered, listening);
      page.removeEventListener('keydown', steeredByKey, listening);
    },
  };
}

/** The keys that scroll what has focus, which the person steers. */
const SCROLL_KEYS: ReadonlySet<string> = new Set([
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'PageUp',
  'PageDown',
  'Home',
  'End',
  ' ',
]);

/** Whether `control`, drawn at `box`, can't be seen: not drawn, moving or fading in, or covered. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a DOM element.
function unseen(control: Element, box: Box | null, at: PageNow): boolean {
  return box === null || covered(control, box, at) || animatedWithin(control, at.animated);
}

/** Whether `control` is behind a modal dialog, or under a cover drawn over it. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a DOM element.
function covered(control: Element, box: Box, at: PageNow): boolean {
  if (at.modal !== null && !at.modal.contains(control)) return true;
  return at.covers.some(
    (cover) =>
      !cover.element.contains(control) &&
      !control.contains(cover.element) &&
      overlaps(box, cover.box),
  );
}

/** Whether `element` takes taps: a cover passing them on, through `pointer-events`, hides nothing. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a DOM element.
function takesTaps(element: Element): boolean {
  return element.ownerDocument.defaultView?.getComputedStyle(element).pointerEvents !== 'none';
}

// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a DOM element.
function boxOf(element: Element): Box | null {
  const { x, y, width, height } = element.getBoundingClientRect();
  if (width === 0 && height === 0) return null;
  return { x, y, w: width, h: height };
}

function sameBox(a: Box | null, b: Box | null): boolean {
  if (a === null || b === null) return a === b;
  return a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;
}

function distance(a: Box, b: Box): number {
  return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
}

function overlaps(a: Box, b: Box): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

/** The properties whose animation moves, shows or hides something. A colour change doesn't. */
const MOVING: ReadonlySet<string> = new Set([
  'opacity',
  'transform',
  'translate',
  'scale',
  'rotate',
  'top',
  'left',
  'right',
  'bottom',
  'inset',
  'margin-top',
  'margin-bottom',
  'height',
  'width',
  'clip-path',
  'visibility',
  'all',
]);

/** The elements whose running animations move, fade or resize them, view transitions aside. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the page it reads.
function animatedElements(page: Document): ReadonlySet<Element> {
  const animated = new Set<Element>();
  for (const animation of page.getAnimations()) {
    const { effect } = animation;
    if (animation.playState !== 'running' || !(effect instanceof KeyframeEffect)) continue;
    if (effect.target === null || effect.pseudoElement?.startsWith('::view-transition') === true) {
      continue;
    }
    if (moves(animation, effect)) animated.add(effect.target);
  }
  return animated;
}

// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- DOM animations.
function moves(animation: Animation, effect: KeyframeEffect): boolean {
  if (animation instanceof CSSTransition) return MOVING.has(animation.transitionProperty);
  return effect
    .getKeyframes()
    .some((keyframe) => Object.keys(keyframe).some((key) => MOVING.has(cssName(key))));
}

/** A keyframe's property, such as `marginTop`, by its CSS name, such as `margin-top`. */
function cssName(property: string): string {
  return property.replaceAll(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
}

// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- DOM elements.
function animatedWithin(control: Element, animated: ReadonlySet<Element>): boolean {
  for (const element of animated) if (element.contains(control)) return true;
  return false;
}

/** Whether a view transition plays on `page`: an animation on one of its pseudo-elements runs. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the page it reads.
function viewTransitionPlays(page: Document): boolean {
  return page.getAnimations().some((animation) => {
    const { effect } = animation;
    return (
      animation.playState !== 'finished' &&
      effect instanceof KeyframeEffect &&
      effect.pseudoElement?.startsWith('::view-transition') === true
    );
  });
}
