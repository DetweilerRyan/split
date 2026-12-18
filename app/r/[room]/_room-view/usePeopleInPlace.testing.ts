// What a test of a list `usePeopleInPlace` lays out reads of how it animates, beyond the animations
// the page plays, which animations.motion.testing.ts records. What waits on the browser's own
// animated scrolling, or for a window of real time, is a motion test's alone, in
// usePeopleInPlace.motion.testing.ts.

import { expect } from 'vitest';

import type { Played } from './animations.testing';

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

/**
 * When the page next scrolls, on `performance.now()`'s clock: its first `scroll` event from now.
 * It resolves in that event's animation frame, once the page has sent the frame's `scroll` events,
 * not while it sends them: in WebKit, laying the page out then turns the page's scroll anchoring
 * off for good (#416), and the code a test runs after the wait may lay it out.
 */
export function scrollStarts(): Promise<number> {
  return new Promise((resolve) => {
    document.addEventListener(
      'scroll',
      () => {
        const at = performance.now();
        requestAnimationFrame(() => resolve(at));
      },
      { once: true },
    );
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
