// SPIKE (#442), not for merge: "settled since" from positions. A sampler reads each control's
// box with `getBoundingClientRect`, at every frame while anything may be moving, and once more at
// touch-down. Observers and events only wake it; the boxes decide.

import { type Clock, CONTROL, type Readiness } from './tapGuard';

/** The page's animation frames, as the room's `AnimationFrames` says. */
type AnimationFrames = Pick<Window, 'requestAnimationFrame' | 'cancelAnimationFrame'>;

/** What the sampler reads: every control, and each dialog, whose scrim takes taps too. */
const SAMPLED = `${CONTROL}, dialog`;

/** A control's box on screen, or `null` while it isn't drawn. */
type Box = { readonly x: number; readonly y: number; readonly w: number; readonly h: number };

/** What the sampler knows of one control. */
type Seen = {
  /** Where it last came to rest. */
  anchor: Box | null;
  /** Where it was at the last sample. */
  last: Box | null;
  /** Whether it's moving 10 px or more from `anchor`, and hasn't come to rest. */
  moving: boolean;
  /** When it last appeared or moved, on the clock; `-Infinity` for one there when the page loaded. */
  since: number;
};

export type RectReadinessOptions = {
  readonly holdMs?: number;
  readonly minMovePx?: number;
  /** Count a scroll the person drives as a move. #441 rule 4 says "whatever moved it": `true`. */
  readonly ownScrollsCount?: boolean;
};

/** What a test can ask of the sampler, besides `readyAt`. */
export type RectReadiness = Readiness & {
  /** Resolves once the sampler has stopped: nothing it watches moved for two frames. */
  readonly still: () => Promise<void>;
  /** How many samples, and how long they took in all, in ms of `performance.now()`. */
  readonly cost: () => { readonly samples: number; readonly ms: number };
};

/**
 * When each control on `page` may take a tap: `holdMs` after it last appeared, or last moved
 * `minMovePx` or more and came to rest, and never while it moves, fades or a view transition plays
 * it. Times come from `clock`; frames from `frames`.
 */
export function rectReadiness(
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the page it watches.
  page: Document,
  clock: Clock,
  frames: AnimationFrames,
  { holdMs = 500, minMovePx = 10, ownScrollsCount = true }: RectReadinessOptions = {},
): RectReadiness {
  const seen = new WeakMap<Element, Seen>();
  let loaded = false;
  let frame: number | null = null;
  let stillFrames = 0;
  let waiters: (() => void)[] = [];
  let samples = 0;
  let sampleMs = 0;
  // When the view transition now playing started, or `null`.
  let transitionFrom: number | null = null;
  // Scrolls the person drives: when the last wheel, touch move or key that scrolls came.
  let ownInputAt = -Infinity;

  function wake() {
    stillFrames = 0;
    if (frame === null) frame = frames.requestAnimationFrame(tick);
  }

  function tick() {
    frame = null;
    const changed = sample();
    const busy = changed || playing(page).size > 0 || transitionFrom !== null;
    stillFrames = busy ? 0 : stillFrames + 1;
    if (stillFrames < 2) {
      frame = frames.requestAnimationFrame(tick);
      return;
    }
    const done = waiters;
    waiters = [];
    done.forEach((resolve) => resolve());
  }

  /** Reads every control's box, and returns whether any changed. */
  function sample(): boolean {
    const started = performance.now();
    const now = clock.now();
    const animated = playing(page);
    const transitioning = viewTransitionPlays(page);
    if (transitioning && transitionFrom === null) transitionFrom = now;
    const own = !ownScrollsCount && performance.now() - ownInputAt < 250;
    let changed = false;
    for (const control of page.querySelectorAll(SAMPLED)) {
      if (note(control, now, own)) changed = true;
      const entry = seen.get(control);
      if (entry === undefined) continue;
      // Fading or moving by an animation of its own or an ancestor's: not settled yet.
      if (animatedWithin(control, animated)) entry.since = now;
      // In a view transition, the page is already where it ends up; the person sees snapshots
      // moving there until it ends. A control that moved since it started is still moving.
      if (transitionFrom !== null && entry.since >= transitionFrom) entry.since = now;
    }
    if (!transitioning) transitionFrom = null;
    loaded = true;
    samples += 1;
    sampleMs += performance.now() - started;
    return changed;
  }

  /** Samples one control, and returns whether its box changed. */
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a DOM element.
  function note(control: Element, now: number, ownScroll: boolean): boolean {
    const box = boxOf(control);
    const entry = seen.get(control);
    if (entry === undefined) {
      seen.set(control, {
        anchor: box,
        last: box,
        moving: false,
        since: loaded && box !== null ? now : -Infinity,
      });
      return loaded;
    }
    if (sameBox(box, entry.last)) {
      if (entry.moving) {
        entry.moving = false;
        entry.anchor = box;
      }
      return false;
    }
    entry.last = box;
    if (box === null) return true;
    if (entry.anchor === null) {
      // Appeared: drawn now, where it wasn't.
      entry.anchor = box;
      entry.since = now;
      return true;
    }
    if (ownScroll) {
      // A scroll the person drives isn't a move, by this option: they steer it.
      entry.anchor = box;
      return true;
    }
    if (entry.moving || distance(box, entry.anchor) >= minMovePx) {
      entry.moving = true;
      entry.since = now;
    }
    return true;
  }

  const observer = new MutationObserver(wake);
  observer.observe(page.documentElement, {
    subtree: true,
    childList: true,
    attributes: true,
    characterData: true,
  });
  const resizes = new ResizeObserver(wake);
  resizes.observe(page.documentElement);
  const view = page.defaultView;
  const options = { capture: true, passive: true } as const;
  function ownInput() {
    ownInputAt = performance.now();
  }
  const wakers = ['scroll', 'animationstart', 'transitionrun', 'animationend', 'transitionend'];
  wakers.forEach((type) => page.addEventListener(type, wake, options));
  view?.addEventListener('resize', wake);
  const steering = ['wheel', 'touchmove', 'keydown'];
  steering.forEach((type) => page.addEventListener(type, ownInput, options));
  sample();

  return {
    // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a DOM element.
    readyAt(control) {
      // Once more at touch-down, so a move nothing woke the sampler for still counts.
      note(control, clock.now(), false);
      // While a view transition plays, the page under it is already where it ends, and in Chromium
      // its boxes may not show the move until it ends: hold every control, not only those it moves.
      if (viewTransitionPlays(page)) return Infinity;
      const entry = seen.get(control);
      if (entry === undefined || entry.since === -Infinity) return -Infinity;
      if (entry.moving || animatedWithin(control, playing(page))) return Infinity;
      return entry.since + holdMs;
    },
    still: () =>
      new Promise((resolve) => {
        waiters.push(resolve);
        wake();
      }),
    cost: () => ({ samples, ms: sampleMs }),
    stop() {
      observer.disconnect();
      resizes.disconnect();
      wakers.forEach((type) => page.removeEventListener(type, wake, options));
      steering.forEach((type) => page.removeEventListener(type, ownInput, options));
      view?.removeEventListener('resize', wake);
      if (frame !== null) frames.cancelAnimationFrame(frame);
    },
  };
}

// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a DOM element.
function boxOf(control: Element): Box | null {
  const { x, y, width, height } = control.getBoundingClientRect();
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

/** The properties whose animation moves, shows or hides a control. A colour change doesn't. */
const MOVING = new Set([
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

/** The elements that animations now playing move, show or hide, view transitions' aside. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the page it reads.
function playing(page: Document): ReadonlySet<Element> {
  const moved = new Set<Element>();
  for (const animation of page.getAnimations()) {
    if (animation.playState !== 'running') continue;
    const { effect } = animation;
    if (!(effect instanceof KeyframeEffect) || effect.target === null) continue;
    if (effect.pseudoElement?.startsWith('::view-transition') === true) continue;
    if (movesSomething(animation, effect)) moved.add(effect.target);
  }
  return moved;
}

// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- DOM animations.
function movesSomething(animation: Animation, effect: KeyframeEffect): boolean {
  if (animation instanceof CSSTransition) return MOVING.has(animation.transitionProperty);
  return effect
    .getKeyframes()
    .some((keyframe) =>
      Object.keys(keyframe).some((key) =>
        MOVING.has(key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)),
      ),
    );
}

// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- DOM elements.
function animatedWithin(control: Element, animated: ReadonlySet<Element>): boolean {
  for (const element of animated) if (element.contains(control)) return true;
  return false;
}

/** Whether a view transition plays on `page`: an animation on one of its pseudo-elements runs. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the page it reads.
export function viewTransitionPlays(page: Document): boolean {
  return page.getAnimations().some((animation) => {
    const { effect } = animation;
    return (
      animation.playState !== 'finished' &&
      effect instanceof KeyframeEffect &&
      effect.pseudoElement?.startsWith('::view-transition') === true
    );
  });
}
