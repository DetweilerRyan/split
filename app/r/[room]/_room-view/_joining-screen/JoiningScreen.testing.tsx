// What the joining screen's people-in-place tests share (#397): the receipt and its people, the
// screen rendered as the room's store shows it, and the fingers and scrolls a person makes over it.
// Its motion tests are in JoiningScreen.motion.browser.test.tsx, and the rest, which wait on the
// browser's own scrolling and fades, in JoiningScreen.people-in-place.motion.browser.test.tsx.

import { assert, expect, onTestFinished } from 'vitest';
import { render } from 'vitest-browser-react';
import { type Locator, cdp, page } from 'vitest/browser';

import { type Participant, roomMetaSchema } from '@/domain/receipt/roomSnapshot';
import { participantNamed } from '@/sync/receiptStore.testing';
import type { Scheduler } from '@/utils/scheduler';

import { scrollStarts } from '../usePeopleInPlace.testing';
import { fakeViewerLocale } from '../viewerLocale.testing';
import { type JoiningRoom, JoiningScreen } from './JoiningScreen';

export const receipt = {
  title: 'Trattoria Luigi',
  mealType: 'Late dinner',
  purchasedAt: roomMetaSchema.parse({ purchasedAt: '2026-03-06T21:45' }).purchasedAt,
};
export const alice = participantNamed('Alice', 0);
export const bob = participantNamed('Bob', 1);
export const carol = participantNamed('Carol', 2);

/** A list longer than the screen. */
export const guests = Array.from({ length: 14 }, (_, index) =>
  participantNamed(`Guest number ${index + 1}`, index % 7),
);

/** The room online, with `people` on the receipt and no one here now. */
export function onlineWith(people: readonly Participant[]): JoiningRoom {
  return { status: 'online', receipt, people, hereNow: [] };
}

/** The guests on the receipt but `name`. */
export function guestsBut(...names: readonly string[]) {
  return guests.filter((guest) => !names.includes(guest.name));
}

/**
 * The joining screen showing `room`, once the room has answered unless `answered` says it hasn't,
 * and what shows it changed, as the room's store does. Its timers run on `scheduler`, the test's
 * own: a fake the test moves on, or the page's.
 */
export async function renderScreen(
  room: JoiningRoom,
  { scheduler, answered = true }: { readonly scheduler: Scheduler; readonly answered?: boolean },
) {
  const { wrapper } = fakeViewerLocale();
  function screenOf(shown: JoiningRoom, answeredNow: boolean) {
    return (
      <JoiningScreen
        room={shown}
        rememberedName={null}
        roomAnswered={answeredNow}
        onJoinAs={() => {}}
        onJoinWithNewName={() => {}}
        scheduler={scheduler}
        frames={window}
        config={{
          refusalGapMs: 100,
          progressAfterMs: 400,
          offlineAfterMs: 5000,
          statusSettlesMs: 2000,
        }}
      />
    );
  }
  const screen = await render(screenOf(room, answered), { wrapper });
  return {
    screen,
    show: (shown: JoiningRoom, answeredNow = true) => screen.rerender(screenOf(shown, answeredNow)),
  };
}

/** The name's row on the screen, by the name it reads. */
export function row(screen: { readonly getByRole: Locator['getByRole'] }, name: string) {
  return screen.getByRole('button', { name, exact: true });
}

/** Where the top of `locator`'s element is on the screen now. */
export function topOf(locator: Locator) {
  return locator.element().getBoundingClientRect().top;
}

/** At 390 by 568px, the browser's own size again once the test ends; scrolled back to the top. */
export async function onAPhone() {
  const { innerWidth, innerHeight } = window;
  await page.viewport(390, 568);
  onTestFinished(async () => {
    // The scroll back fires its event within this test, so the next sees no scroll it didn't make.
    if (window.scrollY !== 0) await pageScrolls(-window.scrollY);
    await page.viewport(innerWidth, innerHeight);
  });
}

/** Sends one touch through the browser's own input, at the middle of `locator`, and returns where. */
export async function touch(type: 'touchStart' | 'touchEnd', locator: Locator) {
  const box = locator.element().getBoundingClientRect();
  const point = {
    x: Math.round(box.left + box.width / 2),
    y: Math.round(box.top + box.height / 2),
  };
  await cdp().send('Input.dispatchTouchEvent', {
    type,
    touchPoints: type === 'touchStart' ? [point] : [],
  });
  return point;
}

/** Lifts the finger down, wherever it went down, even from a row that has gone since. */
export async function liftTheFinger() {
  await cdp().send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

/**
 * Scrolls the page by `by` pixels itself, as scroll anchoring does, once the scroll has started:
 * after its `scroll` event, as `scrollStarts` says.
 */
export async function pageScrolls(by: number) {
  const scrolled = scrollStarts();
  window.scrollBy({ top: by, behavior: 'instant' });
  await scrolled;
}

/** As on a browser that doesn't say when a scroll ends, such as Safari before 26.2. */
export function onABrowserWithoutScrollEnd() {
  const said = Object.getOwnPropertyDescriptor(Document.prototype, 'onscrollend');
  assert(said !== undefined);
  Reflect.deleteProperty(Document.prototype, 'onscrollend');
  onTestFinished(() => {
    Object.defineProperty(Document.prototype, 'onscrollend', said);
  });
  expect('onscrollend' in document).toBe(false);
}
