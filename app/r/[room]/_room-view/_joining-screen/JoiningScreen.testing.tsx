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

/** A finger down on the screen: where it is, and what it went down on, which each of its touches goes to. */
export type Finger = { readonly x: number; readonly y: number; readonly on: EventTarget };

/**
 * Sends one touch through the browser's own input, to `to`, the window for a finger going down or
 * what it went down on for any other touch, and waits until the page has handled it. Chromium
 * answers `cdp()` once it has taken the touch, which can be before the page's passive listeners
 * have run, so a test that moved its clock on, or scrolled, straight after could do so before the
 * page had seen the touch. Returns what the touch went to. A touch the page never gets, such as one
 * the browser drops, fails here, naming it.
 */
async function sendTouch(
  type: 'touchStart' | 'touchMove' | 'touchEnd',
  touchPoints: readonly { readonly x: number; readonly y: number }[],
  to: EventTarget,
): Promise<EventTarget> {
  const name = type.toLowerCase();
  let heard: EventTarget | null = null;
  function handled({ target }: Readonly<Event>) {
    heard = target;
  }
  function heardNow() {
    return heard;
  }
  to.addEventListener(name, handled, { capture: true, passive: true, once: true });
  try {
    await cdp().send('Input.dispatchTouchEvent', { type, touchPoints: [...touchPoints] });
    // Retried in a task of its own, so the page's own listeners for the touch have all run.
    await expect
      .poll(heardNow, { message: `The page never handled the ${name} the test sent.` })
      .not.toBeNull();
  } finally {
    to.removeEventListener(name, handled, { capture: true });
  }
  const target = heardNow();
  assert(target !== null);
  return target;
}

/**
 * Puts a finger down at the middle of `locator`, through the browser's own input, once the page has
 * handled it, and returns where, and what it went down on.
 */
export async function putAFingerOn(locator: Locator): Promise<Finger> {
  const box = locator.element().getBoundingClientRect();
  return putAFingerAt({
    x: Math.round(box.left + box.width / 2),
    y: Math.round(box.top + box.height / 2),
  });
}

/**
 * Puts a finger down at `point` on the screen, where no locator finds what's there, as
 * `putAFingerOn` does. A test that ends with it still down, as one that fails does, lifts it then,
 * so the next test's finger can go down.
 */
export async function putAFingerAt(point: {
  readonly x: number;
  readonly y: number;
}): Promise<Finger> {
  let down = true;
  let on: EventTarget = window;
  // Before the touch is sent, so a touch the page never hears is lifted too.
  onTestFinished(async () => {
    if (down) await sendTouch('touchEnd', [], on);
  });
  on = await sendTouch('touchStart', [point], window);
  function lifted() {
    down = false;
  }
  on.addEventListener('touchend', lifted, { capture: true, passive: true, once: true });
  return { ...point, on };
}

/**
 * Moves `finger` sideways and back, past the distance a browser takes for a tap, once the page has
 * handled each move. It scrolls nothing, as the page can't scroll sideways, but is the person's own
 * move.
 */
export async function wiggleTheFinger(finger: Finger) {
  for (const x of [finger.x + 30, finger.x]) {
    // oxlint-disable-next-line no-await-in-loop -- Each move is the page's to handle before the next.
    await sendTouch('touchMove', [{ x, y: finger.y }], finger.on);
  }
}

/**
 * Lifts `finger`, once the page has handled it, even from a row that has gone since: its touches
 * still go there.
 */
export async function liftTheFinger(finger: Finger) {
  await sendTouch('touchEnd', [], finger.on);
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
