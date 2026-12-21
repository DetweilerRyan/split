import { assert, describe, expect, it, onTestFinished } from 'vitest';
import { render } from 'vitest-browser-react';
import { commands, page, server, userEvent } from 'vitest/browser';
import * as Y from 'yjs';

import { type Participant } from '@/domain/receipt/roomSnapshot';
import { participantNamed, storeOver } from '@/sync/receiptStore.testing';
import { fakeScheduler } from '@/utils/scheduler.testing';

import { animationsWithin, recordAnimations } from '../animations.motion.testing';
import {
  SETTLES_MS,
  holdTheScroll,
  scrollDown,
  scrollEnds,
} from '../usePeopleInPlace.motion.testing';
import {
  fades,
  millisecondsOf,
  moves,
  scrollStarts,
  settled,
  stopsOf,
  tokenOf,
} from '../usePeopleInPlace.testing';
import { useReceiptStore } from '../useReceiptStore';
import { fakeViewerLocale } from '../viewerLocale.testing';
import { type JoiningRoom, JoiningScreen } from './JoiningScreen';
import {
  alice,
  bob,
  carol,
  guests,
  guestsBut,
  liftTheFinger,
  onABrowserWithoutScrollEnd,
  onAPhone,
  onlineWith,
  pageScrolls,
  putAFingerOn,
  receipt,
  renderScreen,
  row,
  topOf,
  wiggleTheFinger,
} from './JoiningScreen.testing';

// How the names on the joining screen move as others join and leave (#397): someone added fades
// in, the rows below a name that lands above slide to make room, and someone removed fades out.
// Each test records, seeks or times the animations the browser plays, as the person would see
// them, through animations.testing.ts and usePeopleInPlace.testing.ts, or emulates reduced motion.
// Where the names end up is in JoiningScreen.people-in-place.browser.test.tsx.

const dana = participantNamed('Dana', 3);

/** The room offline, from this phone's copy, with `people` on the receipt. */
function offlineWith(people: readonly Participant[]): JoiningRoom {
  return { status: 'offline', receipt, people };
}

/**
 * The colour of the pixel at each of `points` on the screen, as the person sees it: read from one
 * screenshot, since a view transition draws on pseudo-elements nothing else reads.
 */
async function pixelsAt(points: readonly { readonly x: number; readonly y: number }[]) {
  const image = new Image();
  image.src = `data:image/png;base64,${await page.screenshot({ save: false })}`;
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = image.width;
  canvas.height = image.height;
  const context = canvas.getContext('2d');
  assert(context !== null);
  context.drawImage(image, 0, 0);
  const scale = image.width / window.innerWidth;
  return points.map(({ x, y }) => [
    ...context.getImageData(Math.round(x * scale), Math.round(y * scale), 1, 1).data,
  ]);
}

/** Whether a row has started to slide: the browser's own animation, for a view transition's group. */
function sliding() {
  return document
    .getAnimations()
    .some(
      (animation) =>
        animation instanceof CSSAnimation &&
        animation.animationName.startsWith('-ua-view-transition-group-anim'),
    );
}

/** How many rooms left by people removed the list holds. */
function gapsLeft() {
  return document.querySelectorAll('[data-gap]').length;
}

describe('someone another phone adds', () => {
  it("fades in a name the room's store hears from another phone, and moves no other", async () => {
    // The room as this phone's store holds it, and another phone that joins it.
    const doc = new Y.Doc();
    const store = storeOver(doc);
    store.addParticipant('Alice');
    store.addParticipant('Bob');
    function Room() {
      return <>{screenFor(useReceiptStore(store).participants)}</>;
    }
    const scheduler = fakeScheduler();
    function screenFor(people: readonly Participant[]) {
      return (
        <JoiningScreen
          room={onlineWith(people)}
          rememberedName={null}
          roomAnswered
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
    const { wrapper } = fakeViewerLocale();
    const screen = await render(<Room />, { wrapper });
    const bobsTop = topOf(row(screen, 'Bob'));
    const carols = new Y.Doc();
    Y.applyUpdate(carols, Y.encodeStateAsUpdate(doc));
    storeOver(carols, 1).addParticipant('Carol');

    const played = animationsWithin(SETTLES_MS);
    Y.applyUpdate(doc, Y.encodeStateAsUpdate(carols));

    expect(fades(await played)).toStrictEqual(['person-fade-in']);
    expect(moves(await played)).toStrictEqual([]);
    await expect.element(row(screen, 'Carol')).toBeVisible();
    expect(topOf(row(screen, 'Bob'))).toBe(bobsTop);
  });

  it("fades in the first name on the receipt, in place of saying no one's on it", async () => {
    const { screen, show } = await renderScreen(onlineWith([]), { scheduler: fakeScheduler() });

    const played = animationsWithin(SETTLES_MS);
    await show(onlineWith([alice]));

    await expect.element(row(screen, 'Alice')).toBeVisible();
    expect(fades(await played)).toStrictEqual(['person-fade-in']);
  });

  it('fades in a name that lands above another, and slides the rows below it down', async () => {
    const { screen, show } = await renderScreen(onlineWith([alice, bob, dana]), {
      scheduler: fakeScheduler(),
    });

    const played = animationsWithin(SETTLES_MS);
    await show(onlineWith([alice, bob, carol, dana]));

    expect(fades(await played)).toStrictEqual(['person-fade-in']);
    expect(
      moves(await played).map(({ duration, easing }) => ({ duration, stops: stopsOf(easing) })),
    ).toStrictEqual([
      {
        duration: millisecondsOf('--duration-spring-default-spatial'),
        stops: stopsOf(tokenOf('--ease-spring-default-spatial')),
      },
    ]);
    await expect.element(row(screen, 'Carol')).toBeVisible();
  });

  it('shows the names at once when they first show, playing nothing', async () => {
    const played = animationsWithin(SETTLES_MS);
    const { screen } = await renderScreen(onlineWith([alice, bob]), { scheduler: fakeScheduler() });

    await expect.element(row(screen, 'Bob')).toBeVisible();
    expect(fades(await played)).toStrictEqual([]);
    expect(moves(await played)).toStrictEqual([]);
  });

  it("shows a name that arrives before the room's first answer at once, as part of loading", async () => {
    const connecting: JoiningRoom = { status: 'connecting', receipt, people: [alice] };
    const clock = fakeScheduler();
    const { screen, show } = await renderScreen(connecting, { scheduler: clock, answered: false });
    clock.advance(5000);
    await expect.element(row(screen, 'Alice')).toBeVisible();

    const played = animationsWithin(SETTLES_MS);
    // Online already, as the connection can say before the room's first answer arrives.
    await show(onlineWith([alice, bob, carol]), false);

    await expect.element(row(screen, 'Bob')).toBeVisible();
    expect(fades(await played)).toStrictEqual([]);
    expect(moves(await played)).toStrictEqual([]);
  });

  it("shows a name that arrives with the room's first answer at once, as part of loading", async () => {
    const connecting: JoiningRoom = { status: 'connecting', receipt, people: [bob] };
    const clock = fakeScheduler();
    const { screen, show } = await renderScreen(connecting, { scheduler: clock, answered: false });
    clock.advance(5000);
    await expect.element(row(screen, 'Bob')).toBeVisible();

    const played = animationsWithin(SETTLES_MS);
    await show(onlineWith([alice, bob, carol]));

    await expect.element(row(screen, 'Alice')).toBeVisible();
    expect(fades(await played)).toStrictEqual([]);
    expect(moves(await played)).toStrictEqual([]);
  });

  it("fades in a name that arrives after the room's first answer", async () => {
    const { screen, show } = await renderScreen(onlineWith([alice]), {
      scheduler: fakeScheduler(),
      answered: false,
    });
    await show(onlineWith([alice]));

    const played = animationsWithin(SETTLES_MS);
    await show(onlineWith([alice, bob]));

    await expect.element(row(screen, 'Bob')).toBeVisible();
    expect(fades(await played)).toStrictEqual(['person-fade-in']);
  });
});

describe('someone another phone removes', () => {
  it('fades the name out and leaves its room, so nothing below moves', async () => {
    const { screen, show } = await renderScreen(onlineWith([alice, bob, carol]), {
      scheduler: fakeScheduler(),
    });
    const carolsTop = topOf(row(screen, 'Carol'));

    const played = animationsWithin(SETTLES_MS);
    await show(onlineWith([alice, carol]));

    expect(fades(await played)).toStrictEqual(['person-fade-out']);
    expect(moves(await played)).toStrictEqual([]);
    await expect.element(row(screen, 'Bob')).not.toBeInTheDocument();
    expect(topOf(row(screen, 'Carol'))).toBe(carolsTop);
  });

  it('closes the room it left, sliding the names below up, at a tap outside the names', async () => {
    const { screen, show } = await renderScreen(onlineWith([alice, bob, carol]), {
      scheduler: fakeScheduler(),
    });
    const bobsTop = topOf(row(screen, 'Bob'));
    await show(onlineWith([alice, carol]));
    await expect.element(row(screen, 'Bob')).not.toBeInTheDocument();
    await settled();

    // Recorded from before the tap until its slide has played, however long the tap's round trip
    // takes on a busy machine.
    const recording = recordAnimations();
    await userEvent.click(screen.getByRole('heading', { name: 'Who are you?' }));
    await expect.poll(gapsLeft).toBe(0);
    await document.activeViewTransition?.finished;

    expect(moves(recording.stop())).toHaveLength(1);
    expect(topOf(row(screen, 'Carol'))).toBe(bobsTop);
  });

  it('closes the room it left only once a scroll ends, so nothing slides as the page moves', async () => {
    await onAPhone();
    const { screen, show } = await renderScreen(onlineWith(guests), { scheduler: fakeScheduler() });
    await show(onlineWith(guestsBut('Guest number 2')));
    await expect.element(row(screen, 'Guest number 2')).not.toBeInTheDocument();
    await settled();

    const ended = scrollEnds();
    const played = animationsWithin(2000);
    await scrollDown(60);

    // Each name below the room slides up, and only once the scroll has ended.
    const slides = moves(await played);
    expect(slides.length).toBeGreaterThan(0);
    const endedAt = await ended;
    expect(slides.filter(({ at }) => at < endedAt)).toStrictEqual([]);
  });

  it('closes the room it left at once, sliding nothing, as a scroll takes it off the screen', async () => {
    await onAPhone();
    const { screen, show } = await renderScreen(onlineWith(guests), { scheduler: fakeScheduler() });
    const first = row(screen, 'Guest number 1');
    const third = row(screen, 'Guest number 3');
    const firstToThird = topOf(third) - topOf(first);
    await show(onlineWith(guestsBut('Guest number 2')));
    await expect.element(row(screen, 'Guest number 2')).not.toBeInTheDocument();
    await settled();

    const played = animationsWithin(SETTLES_MS);
    row(screen, 'Guest number 12')
      .element()
      .scrollIntoView({ block: 'start', behavior: 'instant' });

    expect(moves(await played)).toStrictEqual([]);
    // The third name now sits one row closer to the first.
    await expect
      .poll(() => topOf(third) - topOf(first), {
        message:
          'The room Guest number 2 left never closed once the scroll took it off the screen, so the third name never moved up.',
      })
      .toBeLessThan(firstToThird);
  });

  // Not in WebKit: it holds a finger down through `cdp()`, which only Chromium has, and Playwright's
  // WebKit can only tap.
  it.skipIf(server.browser === 'webkit')(
    'keeps the room it left while a finger is down on a name, and closes it once it lifts',
    async () => {
      await onAPhone();
      const { screen, show } = await renderScreen(onlineWith(guests), {
        scheduler: fakeScheduler(),
      });
      const leaving = row(screen, 'Guest number 2');
      const leavingTop = topOf(leaving);
      await show(onlineWith(guests.filter((guest) => guest.name !== 'Guest number 2')));
      await expect.element(leaving).not.toBeInTheDocument();
      await settled();
      const next = row(screen, 'Guest number 3');
      const nextTop = topOf(next);

      const finger = await putAFingerOn(next);
      const played = animationsWithin(SETTLES_MS);
      window.scrollBy(0, 1);
      expect(moves(await played)).toStrictEqual([]);
      expect(topOf(next)).toBe(nextTop - 1);
      await liftTheFinger(finger);

      await expect.poll(() => topOf(next)).toBe(leavingTop - 1);
    },
  );
});

describe('a scroll the page makes itself', () => {
  it('keeps the room it left after a space typed in the name field', async () => {
    await onAPhone();
    const { screen, show } = await renderScreen(onlineWith(guests), { scheduler: fakeScheduler() });
    await userEvent.click(screen.getByRole('textbox', { name: 'Your name' }));
    await show(onlineWith(guestsBut('Guest number 2')));
    await expect.element(row(screen, 'Guest number 2')).not.toBeInTheDocument();
    await settled();
    expect(gapsLeft()).toBe(1);
    const ended = scrollEnds();

    await userEvent.keyboard(' ');
    await pageScrolls(1);
    await ended;

    expect(moves(await animationsWithin(SETTLES_MS))).toStrictEqual([]);
    expect(gapsLeft()).toBe(1);
  });

  it('keeps the room it left after the wheel turned without scrolling anything', async () => {
    await onAPhone();
    const clock = fakeScheduler();
    const { screen, show } = await renderScreen(onlineWith(guests), { scheduler: clock });
    await show(onlineWith(guestsBut('Guest number 2')));
    await expect.element(row(screen, 'Guest number 2')).not.toBeInTheDocument();
    await settled();
    const ended = scrollEnds();

    // A wheel event the page doesn't scroll for, as at the end of the page.
    document.body.dispatchEvent(new WheelEvent('wheel', { deltaY: 100, bubbles: true }));
    clock.advance(1000);
    await pageScrolls(1);
    await ended;

    expect(moves(await animationsWithin(SETTLES_MS))).toStrictEqual([]);
    expect(gapsLeft()).toBe(1);
  });
});

describe("on a browser that doesn't say when a scroll ends", () => {
  it('closes the room it left 150 ms after the scroll last moves', async () => {
    onABrowserWithoutScrollEnd();
    await onAPhone();
    const clock = fakeScheduler();
    const { screen, show } = await renderScreen(onlineWith(guests), { scheduler: clock });
    const leavingTop = topOf(row(screen, 'Guest number 2'));
    await show(onlineWith(guestsBut('Guest number 2')));
    await expect.element(row(screen, 'Guest number 2')).not.toBeInTheDocument();
    await settled();
    const next = row(screen, 'Guest number 3');
    const ended = scrollEnds();
    await scrollDown(40);
    await ended;
    const nextTop = topOf(next);

    const played = animationsWithin(SETTLES_MS);
    clock.advance(149);
    expect(moves(await played)).toStrictEqual([]);
    expect(topOf(next)).toBe(nextTop);
    clock.advance(1);

    await expect.poll(() => topOf(next) + window.scrollY).toBe(leavingTop);
  });

  // Not in WebKit: it holds a finger down through `cdp()`, which only Chromium has, and Playwright's
  // WebKit can only tap.
  it.skipIf(server.browser === 'webkit')(
    'keeps the room on the screen while a finger is down, as a scroll closes another off the screen',
    async () => {
      onABrowserWithoutScrollEnd();
      await onAPhone();
      const clock = fakeScheduler();
      const { screen, show } = await renderScreen(onlineWith(guests), { scheduler: clock });
      await show(onlineWith(guestsBut('Guest number 1', 'Guest number 3')));
      await expect.element(row(screen, 'Guest number 3')).not.toBeInTheDocument();
      await settled();
      expect(gapsLeft()).toBe(2);
      const [first] = document.querySelectorAll('[data-gap]');
      assert(first !== undefined);
      const heading = screen.getByRole('heading', { name: 'Or choose your name on the receipt' });
      const finger = await putAFingerOn(heading);

      // The finger moves and the page scrolls the first room off the screen, which closes it.
      await wiggleTheFinger(finger);
      await pageScrolls(Math.ceil(first.getBoundingClientRect().bottom) + 1);
      await expect.poll(gapsLeft).toBe(1);
      // It goes on moving, long after the scroll last moved.
      await wiggleTheFinger(finger);
      await pageScrolls(1);
      const played = animationsWithin(SETTLES_MS);
      clock.advance(1000);

      expect(moves(await played)).toStrictEqual([]);
      expect(gapsLeft()).toBe(1);
      await liftTheFinger(finger);
      clock.advance(150);
      await expect.poll(gapsLeft).toBe(0);
    },
  );

  // Not in WebKit: it holds a finger down through `cdp()`, which only Chromium has, and Playwright's
  // WebKit can only tap.
  it.skipIf(server.browser === 'webkit')(
    'holds a name that arrives while a finger is down after a scroll, until 150 ms after it lifts',
    async () => {
      onABrowserWithoutScrollEnd();
      await onAPhone();
      const [first, ...rest] = guests;
      assert(first !== undefined);
      const clock = fakeScheduler();
      const { screen, show } = await renderScreen(onlineWith(guests), { scheduler: clock });
      const reading = row(screen, 'Guest number 3');
      const finger = await putAFingerOn(reading);
      window.scrollBy(0, 1);
      await scrollStarts();
      clock.advance(1000);

      await show(onlineWith([first, alice, ...rest]));
      await settled();
      expect(row(screen, 'Alice').query()).toBeNull();
      await liftTheFinger(finger);
      const played = animationsWithin(SETTLES_MS);
      clock.advance(149);
      expect(fades(await played)).toStrictEqual([]);
      expect(row(screen, 'Alice').query()).toBeNull();
      clock.advance(1);

      await expect.element(row(screen, 'Alice')).toBeInTheDocument();
    },
  );

  // Not in WebKit: it holds a finger down through `cdp()`, which only Chromium has, and Playwright's
  // WebKit can only tap.
  it.skipIf(server.browser === 'webkit')(
    'counts a finger as lifted from a name removed while it was down',
    async () => {
      onABrowserWithoutScrollEnd();
      await onAPhone();
      const [first, ...rest] = guests;
      assert(first !== undefined);
      const clock = fakeScheduler();
      const { screen, show } = await renderScreen(onlineWith(guests), { scheduler: clock });
      const finger = await putAFingerOn(row(screen, 'Guest number 3'));
      await show(onlineWith(guestsBut('Guest number 3')));
      await expect.element(row(screen, 'Guest number 3')).not.toBeInTheDocument();
      await settled();
      await scrollDown(40);
      // Recorded over a window, so a name the list failed to hold would have faded in by its end.
      const played = animationsWithin(SETTLES_MS);
      await show(
        onlineWith([first, alice, ...rest].filter(({ name }) => name !== 'Guest number 3')),
      );
      expect(fades(await played)).toStrictEqual([]);
      expect(row(screen, 'Alice').query()).toBeNull();

      await liftTheFinger(finger);
      clock.advance(150);

      await expect.element(row(screen, 'Alice')).toBeInTheDocument();
    },
  );
});

describe('a change while the person scrolls', () => {
  it('fades in a name that arrives mid-scroll only once the scroll ends', async () => {
    await onAPhone();
    const [first, ...rest] = guests;
    assert(first !== undefined);
    const clock = fakeScheduler();
    const { screen, show } = await renderScreen(onlineWith(guests), { scheduler: clock });
    // Held, so the page still scrolls when Alice arrives, however long a busy machine takes.
    const scroll = holdTheScroll(100);
    await scroll.held();
    const recording = recordAnimations();

    // Alice lands near the top, where the person is reading, while the page still scrolls.
    await show(onlineWith([first, alice, ...rest]));
    // Long past any wait of the app's own, which a hold that ended on its clock would outlast.
    clock.advance(60_000);
    expect(
      fades(await animationsWithin(SETTLES_MS)),
      'Alice faded in while the page was still scrolling.',
    ).toStrictEqual([]);
    expect(row(screen, 'Alice').query()).toBeNull();
    const endedAt = await scroll.letGo(100);

    await expect.element(row(screen, 'Alice')).toBeInTheDocument();
    await document.activeViewTransition?.finished;
    const fadeIns = recording.stop().filter(({ name }) => name === 'person-fade-in');
    expect(
      fadeIns.map(({ at }) => at >= endedAt),
      "Alice didn't fade in exactly once, after the scroll ended.",
    ).toStrictEqual([true]);
  });
});

describe('what stays over the names', () => {
  // Not in WebKit: Playwright's Linux WebKit leaves `::view-transition-new` images out of its
  // screenshots, so the screenshot misses the note's new image, as
  // docs/engineering/testing/motion-testing.md says (#415). A real iPhone is #394's to check.
  it.skipIf(server.browser === 'webkit')(
    'draws the pinned note over the names as they slide under it',
    async () => {
      await onAPhone();
      const { screen, show } = await renderScreen(offlineWith(guests), {
        scheduler: fakeScheduler(),
      });
      const note = screen.getByTestId('connection-note');
      await expect.poll(() => getComputedStyle(note.element()).opacity).toBe('1');
      const box = note.element().querySelector('p')?.getBoundingClientRect();
      assert(box !== undefined);
      // Down the inside of the note, beside its words, over the names' rows and the space between.
      const points = Array.from({ length: Math.floor(box.height / 4) - 1 }, (_, index) => ({
        x: box.left + 6,
        y: box.top + 4 * (index + 1),
      }));
      const before = await pixelsAt(points);
      const [first, ...rest] = guests;
      assert(first !== undefined);

      await show(offlineWith([first, alice, ...rest]));
      await expect
        .poll(sliding, {
          message:
            'No name was seen sliding: none started to, or the slide had ended before the first look, as the machine was too slow.',
        })
        .toBe(true);
      // Holds every animation still playing where it is, so the screenshot sees the rows mid-slide.
      const playing = document.getAnimations().filter(({ playState }) => playState !== 'finished');
      onTestFinished(() => playing.forEach((animation) => animation.play()));
      playing.forEach((animation) => animation.pause());
      const during = await pixelsAt(points);

      expect(during).toStrictEqual(before);
    },
  );
});

describe('with reduced motion', () => {
  it('fades a name that lands above in at once, at the fast effects spring, and moves the rows below at once', async () => {
    await commands.emulateReducedMotion(true);
    onTestFinished(() => commands.emulateReducedMotion(false));
    const { show } = await renderScreen(onlineWith([alice, bob, dana]), {
      scheduler: fakeScheduler(),
    });

    const played = animationsWithin(SETTLES_MS);
    await show(onlineWith([alice, bob, carol, dana]));

    const fadeIn = (await played).find(({ name }) => name === 'person-fade-in');
    expect(fadeIn?.duration).toBe(millisecondsOf('--duration-spring-fast-effects'));
    expect(fadeIn?.duration).toBeLessThanOrEqual(150);
    expect(moves(await played).map(({ duration }) => duration)).toStrictEqual([0]);
  });
});
