import { assert, describe, expect, it } from 'vitest';
import { server, userEvent } from 'vitest/browser';

import { fakeScheduler } from '@/utils/scheduler.testing';

import { scrollDown, scrollEnds } from '../usePeopleInPlace.motion.testing';
import { settled } from '../usePeopleInPlace.testing';
import {
  alice,
  bob,
  carol,
  guests,
  guestsBut,
  liftTheFinger,
  onAPhone,
  onlineWith,
  putAFingerAt,
  renderScreen,
  row,
  topOf,
} from './JoiningScreen.testing';

// Where the names on the joining screen end up as others join and leave (#397): a name landing
// above keeps the top name in place, and the room someone removed left closes at the person's own
// scroll or tap, or at once off the screen. How the names move is in
// JoiningScreen.motion.browser.test.tsx. These check only where the names end up, but wait for the
// page's fades and the browser's own scrolling to end, on real time, so they're motion tests too
// (#438).

describe('someone another phone adds', () => {
  it('keeps the name at the top of the screen where it is when a name lands above it, off the screen', async () => {
    await onAPhone();
    const { screen, show } = await renderScreen(onlineWith(guests), { scheduler: fakeScheduler() });
    const reading = row(screen, 'Guest number 9');
    reading.element().scrollIntoView({ block: 'start', behavior: 'instant' });
    const readingTop = topOf(reading);
    const [first, ...rest] = guests;

    await show(onlineWith([...(first === undefined ? [] : [first]), alice, ...rest]));

    await expect.element(row(screen, 'Alice')).toBeInTheDocument();
    await expect.poll(() => topOf(reading)).toBe(readingTop);
  });

  // In WebKit, measuring the room someone left while the page sent a `scroll` event turned the
  // page's scroll anchoring off for good (#416), so a name landing above moved the one being read.
  it('keeps the name at the top of the screen where it is when a name lands above it, after the page scrolled smoothly past the room someone left', async () => {
    await onAPhone();
    const { screen, show } = await renderScreen(onlineWith(guests), { scheduler: fakeScheduler() });
    const reading = row(screen, 'Guest number 9');
    reading.element().scrollIntoView({ block: 'start', behavior: 'instant' });
    await show(onlineWith(guestsBut('Guest number 10')));
    await expect.element(row(screen, 'Guest number 10')).not.toBeInTheDocument();
    await settled();
    const ended = scrollEnds();
    window.scrollBy({ top: -40, behavior: 'smooth' });
    await ended;
    const readingTop = topOf(reading);
    const [first, ...rest] = guestsBut('Guest number 10');
    assert(first !== undefined);

    await show(onlineWith([first, alice, ...rest]));

    await expect.element(row(screen, 'Alice')).toBeInTheDocument();
    await expect.poll(() => topOf(reading)).toBe(readingTop);
  });
});

describe('someone another phone removes', () => {
  it('closes the room it left at a scroll', async () => {
    await onAPhone();
    const { screen, show } = await renderScreen(onlineWith(guests), { scheduler: fakeScheduler() });
    const leaving = row(screen, 'Guest number 2');
    const leavingTop = topOf(leaving);
    await show(onlineWith(guests.filter((guest) => guest.name !== 'Guest number 2')));
    await expect.element(leaving).not.toBeInTheDocument();
    await settled();
    const next = row(screen, 'Guest number 3');

    await scrollDown(40);

    await expect.poll(() => topOf(next) + window.scrollY).toBe(leavingTop);
  });

  it('keeps the room it left at a scroll the page makes itself, to keep the place of a name that lands above', async () => {
    await onAPhone();
    const [first, ...rest] = guests;
    assert(first !== undefined);
    const { screen, show } = await renderScreen(onlineWith(guests), { scheduler: fakeScheduler() });
    const reading = row(screen, 'Guest number 9');
    reading.element().scrollIntoView({ block: 'start', behavior: 'instant' });
    await show(onlineWith(guests.filter((guest) => guest.name !== 'Guest number 10')));
    await expect.element(row(screen, 'Guest number 10')).not.toBeInTheDocument();
    await settled();
    const ended = scrollEnds();

    await show(
      onlineWith([first, alice, ...rest].filter(({ name }) => name !== 'Guest number 10')),
    );
    await ended;
    await settled();

    // The page scrolled to keep Guest number 9 in place, and the room stays below it.
    expect(document.querySelectorAll('[data-gap]')).toHaveLength(1);
  });

  it('closes the room it left at once while it is off the screen', async () => {
    await onAPhone();
    const { screen, show } = await renderScreen(onlineWith(guests), { scheduler: fakeScheduler() });
    const last = row(screen, 'Guest number 14');
    last.element().scrollIntoView({ block: 'end', behavior: 'instant' });
    const first = row(screen, 'Guest number 1');
    const second = row(screen, 'Guest number 2');
    const lastFromSecond = topOf(last) - topOf(second);

    await show(onlineWith(guests.filter((guest) => guest.name !== 'Guest number 2')));

    // The last name now sits where it was from the second, one row closer to the first.
    await expect.poll(() => topOf(last) - topOf(first)).toBe(lastFromSecond);
  });

  it('closes a second room that opens off the screen at once, keeping the one on it', async () => {
    await onAPhone();
    const { screen, show } = await renderScreen(onlineWith(guests), { scheduler: fakeScheduler() });
    const third = row(screen, 'Guest number 3');
    await show(onlineWith(guestsBut('Guest number 2')));
    await expect.element(row(screen, 'Guest number 2')).not.toBeInTheDocument();
    await settled();
    const thirdsTop = topOf(third);
    const last = row(screen, 'Guest number 14');
    const lastFromThird = topOf(last) - thirdsTop;

    await show(onlineWith(guestsBut('Guest number 2', 'Guest number 13')));

    await expect.element(row(screen, 'Guest number 13')).not.toBeInTheDocument();
    await expect
      .poll(() => topOf(last) - topOf(third), {
        message:
          'The room Guest number 13 left off the screen never closed, so the last name never moved up.',
      })
      .toBeLessThan(lastFromThird);
    expect(topOf(third)).toBe(thirdsTop);
  });

  // Not in WebKit: it presses a finger down and lifts it through `cdp()`, which only Chromium has.
  // Playwright's own tap needs a touch-enabled context, which would change every other test's page.
  // The mouse's version below runs in both.
  it.skipIf(server.browser === 'webkit')(
    'closes the room it left at a press on that room, which holds no name',
    async () => {
      const { screen, show } = await renderScreen(onlineWith([alice, bob, carol]), {
        scheduler: fakeScheduler(),
      });
      const bobsTop = topOf(row(screen, 'Bob'));
      const room = row(screen, 'Bob').element().closest('li');
      assert(room !== null);
      const { left, width, top, height } = room.getBoundingClientRect();
      await show(onlineWith([alice, carol]));
      await expect.element(row(screen, 'Bob')).not.toBeInTheDocument();
      await settled();

      const point = { x: Math.round(left + width / 2), y: Math.round(top + height / 2) };
      const finger = await putAFingerAt(point);
      await liftTheFinger(finger);

      await expect.poll(() => topOf(row(screen, 'Carol'))).toBe(bobsTop);
    },
  );

  it('closes the room it left at a mouse press on that room, which holds no name', async () => {
    const { screen, show } = await renderScreen(onlineWith([alice, bob, carol]), {
      scheduler: fakeScheduler(),
    });
    const bobsTop = topOf(row(screen, 'Bob'));
    const room = row(screen, 'Bob').element().closest('li');
    assert(room !== null);
    const { left, width, top, height } = room.getBoundingClientRect();
    await show(onlineWith([alice, carol]));
    await expect.element(row(screen, 'Bob')).not.toBeInTheDocument();
    await settled();

    // What's drawn where Bob's row was: the room his row left, which holds no name to find.
    const whereItWas = document.elementFromPoint(left + width / 2, top + height / 2);
    assert(whereItWas !== null);
    await userEvent.click(whereItWas);

    await expect.poll(() => topOf(row(screen, 'Carol'))).toBe(bobsTop);
  });

  it("says no one's on the receipt once everyone is removed, with no room left under the heading", async () => {
    const { screen, show } = await renderScreen(onlineWith([alice, bob]), {
      scheduler: fakeScheduler(),
    });

    await show(onlineWith([]));

    await expect
      .element(screen.getByText("No one's on this receipt yet, so you'll be the first."))
      .toBeVisible();
    await expect
      .element(screen.getByRole('heading', { name: 'Or choose your name on the receipt' }))
      .not.toBeInTheDocument();
    // The list stays for the next name to fade into, hidden while it's empty.
    expect(screen.container.querySelector('ul[aria-hidden="true"]')).not.toBeNull();
    await expect.element(screen.getByRole('list')).not.toBeInTheDocument();
  });
});
