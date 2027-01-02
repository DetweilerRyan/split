// What a motion test records of the animations a page plays, as the person sees them, over a window
// of real time, which only a motion test has. A view transition's animations are on the page's
// pseudo-elements, which no event announces, so they're read from the page itself.

import { onTestFinished } from 'vitest';

import type { Played } from './animations.testing';

/**
 * What `animation` plays, if it's a CSS animation or a CSS transition, read at `at`. The page's
 * stylesheet plays nothing else: an animation a script starts, through `element.animate`, isn't
 * recorded.
 */
function playedOf(animation: Readonly<Animation>, at: number): Played | undefined {
  const { effect } = animation;
  if (!(effect instanceof KeyframeEffect)) return undefined;
  const duration = Number(effect.getTiming().duration);
  if (animation instanceof CSSAnimation) {
    // A CSS animation's timing function eases each of its keyframes, not the whole effect.
    const easing = String(effect.getKeyframes()[0]?.easing);
    return { name: animation.animationName, duration, easing, at };
  }
  if (animation instanceof CSSTransition) {
    // A CSS transition's timing function eases the whole effect.
    const easing = String(effect.getTiming().easing);
    return { name: animation.transitionProperty, duration, easing, at };
  }
  return undefined;
}

/**
 * A recording of the page's animations, each once, as `playedOf` reads it: anywhere on the page,
 * or given `on`, only on that element and inside it. `look` reads the page now, and `played` lists
 * what the looks so far found.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- `on` is a DOM element, which no readonly type describes; it's only read.
function recording(on?: Element) {
  const played = new Map<Animation, Played>();
  return {
    look: () => {
      for (const animation of on?.getAnimations({ subtree: true }) ?? document.getAnimations()) {
        const seen = played.has(animation) ? undefined : playedOf(animation, performance.now());
        if (seen !== undefined) played.set(animation, seen);
      }
    },
    played: (): readonly Played[] => [...played.values()],
  };
}

/**
 * Every CSS animation and CSS transition the page plays from now until `ms` have passed, each
 * once, read at every frame: anywhere on the page, or given `on`, only on that element and inside
 * it. Start it before the change that may animate, so the first frame isn't missed. A view
 * transition's animations are on the page's pseudo-elements, which no event announces. A recording
 * given `on` misses them, since they're on the document's pseudo-elements, not inside `on`: don't
 * narrow a test of a view transition.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- `on` is a DOM element, which no readonly type describes; it's only read.
export function animationsWithin(ms: number, on?: Element): Promise<readonly Played[]> {
  const { look, played } = recording(on);
  return lookingFor(ms, look).then(played);
}

/**
 * How many view transitions the page runs from now until `ms` have passed, one that plays nothing
 * included, read at every frame: the browser captures the page at a frame after one is asked for, so
 * each is on the page at one or more.
 */
export async function viewTransitionsWithin(ms: number): Promise<number> {
  const seen = new Set<ViewTransition>();
  await lookingFor(ms, () => {
    const now = document.activeViewTransition;
    if (now !== null) seen.add(now);
  });
  return seen.size;
}

/** Calls `look` at every frame from now until `ms` have passed. */
function lookingFor(ms: number, look: () => void): Promise<void> {
  const until = performance.now() + ms;
  return new Promise((resolve) => {
    function next() {
      look();
      if (performance.now() < until) requestAnimationFrame(next);
      else resolve();
    }
    requestAnimationFrame(next);
  });
}

/**
 * Records every CSS animation and CSS transition the page plays from now until `stop`, which
 * returns them, as `animationsWithin` records them over a window. For a change whose action can
 * outlast any window, as a `userEvent` tap's round trip can on a busy machine: start it before the
 * action, and stop it once the change has played, as after its view transition's `finished`.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- `on` is a DOM element, which no readonly type describes; it's only read.
export function recordAnimations(on?: Element) {
  const { look, played } = recording(on);
  let frame = 0;
  function next() {
    look();
    frame = requestAnimationFrame(next);
  }
  frame = requestAnimationFrame(next);
  // A test that fails before `stop` leaves no recording running into the next.
  onTestFinished(() => cancelAnimationFrame(frame));
  return {
    /** Stops recording, with a last look, and returns what played. */
    stop(): readonly Played[] {
      cancelAnimationFrame(frame);
      look();
      return played();
    },
  };
}
