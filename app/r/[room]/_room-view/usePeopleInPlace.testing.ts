// What a test of a list `usePeopleInPlace` lays out reads of how it animates: the animations the
// page plays, as the person sees them. A view transition's animations are on the page's
// pseudo-elements, which no event announces, so they're read from the page itself.

import { expect } from 'vitest';
import { cdp } from 'vitest/browser';

/**
 * An animation the page played: its keyframes' name, or for a CSS transition the property it
 * moves; how long it lasted, how it eased, and when the page first played it, on
 * `performance.now()`'s clock.
 */
export type Played = {
  readonly name: string;
  readonly duration: number;
  readonly easing: string;
  readonly at: number;
};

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
 * Every CSS animation and CSS transition the page plays from now until `ms` have passed, each
 * once, read at every frame. Start it before the change that may animate, so the first frame isn't
 * missed. A view transition's animations are on the page's pseudo-elements, which no event
 * announces.
 */
export function animationsWithin(ms: number): Promise<readonly Played[]> {
  const played = new Map<Animation, Played>();
  const until = performance.now() + ms;
  return new Promise((resolve) => {
    function look() {
      for (const animation of document.getAnimations()) {
        const seen = played.has(animation) ? undefined : playedOf(animation, performance.now());
        if (seen !== undefined) played.set(animation, seen);
      }
      if (performance.now() < until) requestAnimationFrame(look);
      else resolve([...played.values()]);
    }
    requestAnimationFrame(look);
  });
}

/** Long enough for any of the list's animations to start and finish. */
export const SETTLES_MS = 600;

/** The names of the animations `played` that faded a person in or out. */
export function fades(played: readonly Played[]) {
  return played.map(({ name }) => name).filter((name) => name.startsWith('person-fade'));
}

/** The animations `played` that moved a row: the browser's own, for a view transition's group. */
export function moves(played: readonly Played[]) {
  return played.filter(({ name }) => name.startsWith('-ua-view-transition-group-anim'));
}

/**
 * Waits until the page plays no animation, as once someone's row has faded out, when the list
 * starts listening for what closes the room they left: first for any view transition to end, since
 * the page changes before its animations exist, then for every animation to stop.
 */
export async function settled() {
  await expect.poll(() => document.activeViewTransition).toBeNull();
  await expect
    .poll(() => document.getAnimations().filter(({ playState }) => playState === 'running'))
    .toStrictEqual([]);
}

/** A token from app/index.css, as the page reads it now. */
export function tokenOf(token: string) {
  return getComputedStyle(document.documentElement).getPropertyValue(token);
}

/** A token from app/index.css, as a number of milliseconds. */
export function millisecondsOf(token: string) {
  return Number.parseFloat(tokenOf(token));
}

/**
 * The output of each stop of a `linear()` easing, however it's spaced, and whether or not the
 * browser has written in where each stop falls.
 */
export function stopsOf(easing: string) {
  return easing
    .slice(easing.indexOf('(') + 1, easing.lastIndexOf(')'))
    .split(',')
    .map((stop) => Number.parseFloat(stop));
}

/** When the page next scrolls, on `performance.now()`'s clock: its first `scroll` event from now. */
export function scrollStarts(): Promise<number> {
  return new Promise((resolve) => {
    document.addEventListener('scroll', () => resolve(performance.now()), { once: true });
  });
}

/** When the page's next scroll ends, on `performance.now()`'s clock. */
export function scrollEnds(): Promise<number> {
  return new Promise((resolve) => {
    document.addEventListener('scrollend', () => resolve(performance.now()), { once: true });
  });
}

/**
 * Scrolls the page down by `by` pixels with the mouse wheel, through the browser's own input, as a
 * person scrolls: over several frames, then the scroll ends. A synthesized touch doesn't scroll the
 * test's frame, so the wheel stands in for a finger. Resolves once the scroll is done.
 */
export async function scrollDown(by: number) {
  await cdp().send('Input.synthesizeScrollGesture', {
    x: Math.round(window.innerWidth / 2),
    y: Math.round(window.innerHeight / 2),
    yDistance: -by,
    speed: 400,
    gestureSourceType: 'mouse',
  });
}

/**
 * A sheet open over the page, as the room's sheets are: a modal `<dialog>`, in the browser's top
 * layer, holding a button. `close` takes it off the page, as a sheet goes once it has slid away;
 * `leave` and `gone` play the slide's start and end, with the closed sheet left on the page.
 */
export function openASheet() {
  const sheet = document.createElement('dialog');
  const button = document.createElement('button');
  button.textContent = 'In the sheet';
  sheet.append(button);
  document.body.append(sheet);
  sheet.showModal();
  return {
    button,
    close: () => sheet.remove(),
    /** Closes the sheet as the room's sheet does as it starts sliding away, still on the page. */
    leave() {
      sheet.toggleAttribute('data-leaving', true);
      sheet.close();
    },
    /** Takes the `data-leaving` mark off, leaving the closed sheet on the page. */
    gone: () => sheet.toggleAttribute('data-leaving', false),
  };
}
