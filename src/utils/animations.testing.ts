// What a test reads of the animations a page plays, as the person sees them, and of the stylesheet's
// tokens they follow. Recording them over a window of real time, in `animationsWithin`, is a motion
// test's alone, so it's in animations.motion.testing.ts.

import { expect } from 'vitest';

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
 * Waits until the page plays no animation: first for any view transition to end, since the page
 * changes before its animations exist, then for every animation to stop.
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
 * browser has written in where each stop falls. Each is rounded to two decimal places, as WebKit
 * writes them, so an easing read from the page compares with the token it came from in either
 * browser.
 */
export function stopsOf(easing: string) {
  return easing
    .slice(easing.indexOf('(') + 1, easing.lastIndexOf(')'))
    .split(',')
    .map((stop) => Math.round(Number.parseFloat(stop) * 100) / 100);
}
