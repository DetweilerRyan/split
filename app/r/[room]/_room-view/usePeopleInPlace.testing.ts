// What a test of a list `usePeopleInPlace` lays out reads of how it animates: the animations the
// page plays, as the person sees them. A view transition's animations are on the page's
// pseudo-elements, which no event announces, so they're read from the page itself.

import { expect } from 'vitest';

/** An animation the page played: its keyframes' name, how long it lasted, and how they eased. */
export type Played = { readonly name: string; readonly duration: number; readonly easing: string };

/**
 * Every animation the page plays from now until `ms` have passed, each once, read at every frame.
 * Start it before the change that may animate, so the first frame isn't missed. A view
 * transition's animations are on the page's pseudo-elements, which no event announces.
 */
export function animationsWithin(ms: number): Promise<readonly Played[]> {
  const played = new Map<Animation, Played>();
  const until = performance.now() + ms;
  return new Promise((resolve) => {
    function look() {
      for (const animation of document.getAnimations()) {
        const { effect } = animation;
        if (
          animation instanceof CSSAnimation &&
          effect instanceof KeyframeEffect &&
          !played.has(animation)
        ) {
          // A CSS animation's timing function eases each of its keyframes, not the whole effect.
          played.set(animation, {
            name: animation.animationName,
            duration: Number(effect.getTiming().duration),
            easing: String(effect.getKeyframes()[0]?.easing),
          });
        }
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
 * starts listening for what closes the room they left.
 */
export async function settled() {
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

