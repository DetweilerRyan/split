import { assert, describe, expect, it, onTestFinished } from 'vitest';
import { type Locator, cdp, commands, page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import * as Y from 'yjs';
import { type Participant, roomMetaSchema } from '@/domain/receipt/roomSnapshot';
import { participantNamed, storeOver } from '@/sync/receiptStore.testing';
import { fakeScheduler } from '@/utils/scheduler.testing';
import {
  SETTLES_MS,
  animationsWithin,
  fades,
  millisecondsOf,
  moves,
  scrollEnds,
  settled,
  stopsOf,
  scrollDown,
  tokenOf,
} from '../usePeopleInPlace.testing';
import { useReceiptStore } from '../useReceiptStore';
import { fakeViewerLocale } from '../viewerLocale.testing';
import { type JoiningRoom, JoiningScreen } from './JoiningScreen';

// How the names on the joining screen move as others join and leave (#397): someone added fades
// in, the rows below a name that lands above slide to make room, and someone removed fades out,
// leaving their room until the person scrolls or taps elsewhere. Each test reads the animations
// the browser plays, as the person would see them, through usePeopleInPlace.testing.ts.

const receipt = {
  title: 'Trattoria Luigi',
  mealType: 'Late dinner',
  purchasedAt: roomMetaSchema.parse({ purchasedAt: '2026-03-06T21:45' }).purchasedAt,
};
const alice = participantNamed('Alice', 0);
const bob = participantNamed('Bob', 1);
const carol = participantNamed('Carol', 2);
const dana = participantNamed('Dana', 3);

/** A list longer than the screen. */
const guests = Array.from({ length: 14 }, (_, index) =>
  participantNamed(`Guest number ${index + 1}`, index % 7),
);

/** The room online, with `people` on the receipt and no one here now. */
function onlineWith(people: readonly Participant[]): JoiningRoom {
  return { status: 'online', receipt, people, hereNow: [] };
}

/** The room offline, from this phone's copy, with `people` on the receipt. */
function offlineWith(people: readonly Participant[]): JoiningRoom {
  return { status: 'offline', receipt, people };
}

/** The guests on the receipt but `name`. */
function guestsBut(...names: readonly string[]) {
  return guests.filter((guest) => !names.includes(guest.name));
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

/** Holds every animation where it is, once a row starts to slide, so a screenshot sees it. */
function pausedMidSlide() {
  const animations = document.getAnimations();
  const sliding = animations.some(
    (animation) =>
      animation instanceof CSSAnimation &&
      animation.animationName.startsWith('-ua-view-transition-group-anim'),
  );
  if (sliding) animations.forEach((animation) => animation.pause());
  return sliding;
}

/**
 * The joining screen showing `room`, once the room has answered unless `answered` says it hasn't,
 * and what shows it changed, as the room's store does.
 */
async function renderScreen(room: JoiningRoom, answered = true) {
  const scheduler = fakeScheduler();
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
    wait: (ms: number) => scheduler.advance(ms),
  };
}

/** The name's row on the screen, by the name it reads. */
function row(screen: { readonly getByRole: Locator['getByRole'] }, name: string) {
  return screen.getByRole('button', { name, exact: true });
}

/** Where the top of `locator`'s element is on the screen now. */
function topOf(locator: Locator) {
  return locator.element().getBoundingClientRect().top;
}

/** At 390 by 568px, the browser's own size again once the test ends; scrolled back to the top. */
async function onAPhone() {
  const { innerWidth, innerHeight } = window;
  await page.viewport(390, 568);
  onTestFinished(async () => {
    window.scrollTo(0, 0);
    await page.viewport(innerWidth, innerHeight);
  });
}

/** Sends one touch through the browser's own input, at the middle of `locator`. */
async function touch(type: 'touchStart' | 'touchEnd', locator: Locator) {
  const box = locator.element().getBoundingClientRect();
  const point = {
    x: Math.round(box.left + box.width / 2),
    y: Math.round(box.top + box.height / 2),
  };
  await cdp().send('Input.dispatchTouchEvent', {
    type,
    touchPoints: type === 'touchStart' ? [point] : [],
  });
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
    storeOver(carols).addParticipant('Carol');

    const played = animationsWithin(SETTLES_MS);
    Y.applyUpdate(doc, Y.encodeStateAsUpdate(carols));

    expect(fades(await played)).toStrictEqual(['person-fade-in']);
    expect(moves(await played)).toStrictEqual([]);
    await expect.element(row(screen, 'Carol')).toBeVisible();
    expect(topOf(row(screen, 'Bob'))).toBe(bobsTop);
  });

  it("fades in the first name on the receipt, in place of saying no one's on it", async () => {
    const { screen, show } = await renderScreen(onlineWith([]));

    const played = animationsWithin(SETTLES_MS);
    await show(onlineWith([alice]));

    await expect.element(row(screen, 'Alice')).toBeVisible();
    expect(fades(await played)).toStrictEqual(['person-fade-in']);
  });

  it('fades in a name that lands above another, and slides the rows below it down', async () => {
    const { screen, show } = await renderScreen(onlineWith([alice, bob, dana]));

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

  it('keeps the name at the top of the screen where it is when a name lands above it, off the screen', async () => {
    await onAPhone();
    const { screen, show } = await renderScreen(onlineWith(guests));
    const reading = row(screen, 'Guest number 9');
    reading.element().scrollIntoView({ block: 'start' });
    const readingTop = topOf(reading);
    const [first, ...rest] = guests;

    await show(onlineWith([...(first === undefined ? [] : [first]), alice, ...rest]));

    await expect.element(row(screen, 'Alice')).toBeInTheDocument();
    await expect.poll(() => topOf(reading)).toBe(readingTop);
  });

  it('shows the names at once when they first show, playing nothing', async () => {
    const played = animationsWithin(SETTLES_MS);
    const { screen } = await renderScreen(onlineWith([alice, bob]));

    await expect.element(row(screen, 'Bob')).toBeVisible();
    expect(fades(await played)).toStrictEqual([]);
    expect(moves(await played)).toStrictEqual([]);
  });

  it("shows a name that arrives before the room's first answer at once, as part of loading", async () => {
    const connecting: JoiningRoom = { status: 'connecting', receipt, people: [alice] };
    const { screen, show, wait } = await renderScreen(connecting, false);
    wait(5000);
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
    const { screen, show, wait } = await renderScreen(connecting, false);
    wait(5000);
    await expect.element(row(screen, 'Bob')).toBeVisible();

    const played = animationsWithin(SETTLES_MS);
    await show(onlineWith([alice, bob, carol]));

    await expect.element(row(screen, 'Alice')).toBeVisible();
    expect(fades(await played)).toStrictEqual([]);
    expect(moves(await played)).toStrictEqual([]);
  });

  it("fades in a name that arrives after the room's first answer", async () => {
    const { screen, show } = await renderScreen(onlineWith([alice]), false);
    await show(onlineWith([alice]));

    const played = animationsWithin(SETTLES_MS);
    await show(onlineWith([alice, bob]));

    await expect.element(row(screen, 'Bob')).toBeVisible();
    expect(fades(await played)).toStrictEqual(['person-fade-in']);
  });
});

describe('someone another phone removes', () => {
  it('fades the name out and leaves its room, so nothing below moves', async () => {
    const { screen, show } = await renderScreen(onlineWith([alice, bob, carol]));
    const carolsTop = topOf(row(screen, 'Carol'));

    const played = animationsWithin(SETTLES_MS);
    await show(onlineWith([alice, carol]));

    expect(fades(await played)).toStrictEqual(['person-fade-out']);
    expect(moves(await played)).toStrictEqual([]);
    await expect.element(row(screen, 'Bob')).not.toBeInTheDocument();
    expect(topOf(row(screen, 'Carol'))).toBe(carolsTop);
  });

  it('closes the room it left, sliding the names below up, at a tap outside the names', async () => {
    const { screen, show } = await renderScreen(onlineWith([alice, bob, carol]));
    const bobsTop = topOf(row(screen, 'Bob'));
    await show(onlineWith([alice, carol]));
    await expect.element(row(screen, 'Bob')).not.toBeInTheDocument();
    await settled();

    const played = animationsWithin(SETTLES_MS);
    await userEvent.click(screen.getByRole('heading', { name: 'Who are you?' }));

    expect(moves(await played)).toHaveLength(1);
    expect(topOf(row(screen, 'Carol'))).toBe(bobsTop);
  });

  it('closes the room it left at a scroll', async () => {
    await onAPhone();
    const { screen, show } = await renderScreen(onlineWith(guests));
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
    const { screen, show } = await renderScreen(onlineWith(guests));
    const reading = row(screen, 'Guest number 9');
    reading.element().scrollIntoView({ block: 'start' });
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
    const { screen, show } = await renderScreen(onlineWith(guests));
    const last = row(screen, 'Guest number 14');
    last.element().scrollIntoView({ block: 'end' });
    const first = row(screen, 'Guest number 1');
    const second = row(screen, 'Guest number 2');
    const lastFromSecond = topOf(last) - topOf(second);

    await show(onlineWith(guests.filter((guest) => guest.name !== 'Guest number 2')));

    // The last name now sits where it was from the second, one row closer to the first.
    await expect.poll(() => topOf(last) - topOf(first)).toBe(lastFromSecond);
  });

  it('closes the room it left only once a scroll ends, so nothing slides as the page moves', async () => {
    await onAPhone();
    const { screen, show } = await renderScreen(onlineWith(guests));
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
    const { screen, show } = await renderScreen(onlineWith(guests));
    const first = row(screen, 'Guest number 1');
    const third = row(screen, 'Guest number 3');
    const firstToThird = topOf(third) - topOf(first);
    await show(onlineWith(guestsBut('Guest number 2')));
    await expect.element(row(screen, 'Guest number 2')).not.toBeInTheDocument();
    await settled();

    const played = animationsWithin(SETTLES_MS);
    row(screen, 'Guest number 12').element().scrollIntoView({ block: 'start' });

    expect(moves(await played)).toStrictEqual([]);
    // The third name now sits one row closer to the first.
    await expect.poll(() => topOf(third) - topOf(first)).toBeLessThan(firstToThird);
  });

  it('closes a second room that opens off the screen at once, keeping the one on it', async () => {
    await onAPhone();
    const { screen, show } = await renderScreen(onlineWith(guests));
    const third = row(screen, 'Guest number 3');
    await show(onlineWith(guestsBut('Guest number 2')));
    await expect.element(row(screen, 'Guest number 2')).not.toBeInTheDocument();
    await settled();
    const thirdsTop = topOf(third);
    const last = row(screen, 'Guest number 14');
    const lastFromThird = topOf(last) - thirdsTop;

    await show(onlineWith(guestsBut('Guest number 2', 'Guest number 13')));

    await expect.element(row(screen, 'Guest number 13')).not.toBeInTheDocument();
    await expect.poll(() => topOf(last) - topOf(third)).toBeLessThan(lastFromThird);
    expect(topOf(third)).toBe(thirdsTop);
  });

  it('closes the room it left at a press on that room, which holds no name', async () => {
    const { screen, show } = await renderScreen(onlineWith([alice, bob, carol]));
    const bobsTop = topOf(row(screen, 'Bob'));
    const room = row(screen, 'Bob').element().closest('li');
    assert(room !== null);
    const { left, width, top, height } = room.getBoundingClientRect();
    await show(onlineWith([alice, carol]));
    await expect.element(row(screen, 'Bob')).not.toBeInTheDocument();
    await settled();

    const point = { x: Math.round(left + width / 2), y: Math.round(top + height / 2) };
    await cdp().send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
    await cdp().send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });

    await expect.poll(() => topOf(row(screen, 'Carol'))).toBe(bobsTop);
  });

  it("says no one's on the receipt once everyone is removed, with no room left under the heading", async () => {
    const { screen, show } = await renderScreen(onlineWith([alice, bob]));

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

  it('keeps the room it left while a finger is down on a name, and closes it once it lifts', async () => {
    await onAPhone();
    const { screen, show } = await renderScreen(onlineWith(guests));
    const leaving = row(screen, 'Guest number 2');
    const leavingTop = topOf(leaving);
    await show(onlineWith(guests.filter((guest) => guest.name !== 'Guest number 2')));
    await expect.element(leaving).not.toBeInTheDocument();
    await settled();
    const next = row(screen, 'Guest number 3');
    const nextTop = topOf(next);

    await touch('touchStart', next);
    const played = animationsWithin(SETTLES_MS);
    window.scrollBy(0, 1);
    expect(moves(await played)).toStrictEqual([]);
    expect(topOf(next)).toBe(nextTop - 1);
    await touch('touchEnd', next);

    await expect.poll(() => topOf(next)).toBe(leavingTop - 1);
  });
});

/** As on a browser that doesn't say when a scroll ends, such as Safari before 26.2. */
function onABrowserWithoutScrollEnd() {
  const said = Object.getOwnPropertyDescriptor(Document.prototype, 'onscrollend');
  assert(said !== undefined);
  Reflect.deleteProperty(Document.prototype, 'onscrollend');
  onTestFinished(() => {
    Object.defineProperty(Document.prototype, 'onscrollend', said);
  });
  expect('onscrollend' in document).toBe(false);
}

describe("on a browser that doesn't say when a scroll ends", () => {
  it('closes the room it left 150 ms after the scroll last moves', async () => {
    onABrowserWithoutScrollEnd();
    await onAPhone();
    const { screen, show, wait } = await renderScreen(onlineWith(guests));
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
    wait(149);
    expect(moves(await played)).toStrictEqual([]);
    expect(topOf(next)).toBe(nextTop);
    wait(1);

    await expect.poll(() => topOf(next) + window.scrollY).toBe(leavingTop);
  });

  it('holds a name that arrives while a finger is down after a scroll, until 150 ms after it lifts', async () => {
    onABrowserWithoutScrollEnd();
    await onAPhone();
    const [first, ...rest] = guests;
    assert(first !== undefined);
    const { screen, show, wait } = await renderScreen(onlineWith(guests));
    const reading = row(screen, 'Guest number 3');
    await touch('touchStart', reading);
    window.scrollBy(0, 1);
    await new Promise((resolve) => {
      document.addEventListener('scroll', resolve, { once: true });
    });
    wait(1000);

    await show(onlineWith([first, alice, ...rest]));
    await settled();
    expect(row(screen, 'Alice').query()).toBeNull();
    await touch('touchEnd', reading);
    const played = animationsWithin(SETTLES_MS);
    wait(149);
    expect(fades(await played)).toStrictEqual([]);
    expect(row(screen, 'Alice').query()).toBeNull();
    wait(1);

    await expect.element(row(screen, 'Alice')).toBeInTheDocument();
  });
});

describe('a change while the person scrolls', () => {
  it('fades in a name that arrives mid-scroll only once the scroll ends', async () => {
    await onAPhone();
    const [first, ...rest] = guests;
    assert(first !== undefined);
    const { screen, show } = await renderScreen(onlineWith(guests));
    const ended = scrollEnds();
    const played = animationsWithin(2000);
    const started = new Promise((resolve) => {
      document.addEventListener('scroll', resolve, { once: true });
    });

    // Long enough that the name arrives while the page still scrolls.
    const scrolling = scrollDown(300);
    await started;
    // Alice lands near the top, where the person is reading.
    await show(onlineWith([first, alice, ...rest]));
    await scrolling;

    await expect.element(row(screen, 'Alice')).toBeInTheDocument();
    const fadeIn = (await played).find(({ name }) => name === 'person-fade-in');
    expect(fadeIn?.at).toBeGreaterThanOrEqual(await ended);
  });
});

describe('what stays over the names', () => {
  it('draws the pinned note over the names as they slide under it', async () => {
    await onAPhone();
    const { screen, show } = await renderScreen(offlineWith(guests));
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
    await expect.poll(pausedMidSlide).toBe(true);
    const during = await pixelsAt(points);
    document.getAnimations().forEach((animation) => animation.play());

    expect(during).toStrictEqual(before);
  });
});

describe('with reduced motion', () => {
  it('fades a name that lands above in at once, at the fast effects spring, and moves the rows below at once', async () => {
    await commands.emulateReducedMotion(true);
    onTestFinished(() => commands.emulateReducedMotion(false));
    const { show } = await renderScreen(onlineWith([alice, bob, dana]));

    const played = animationsWithin(SETTLES_MS);
    await show(onlineWith([alice, bob, carol, dana]));

    const fadeIn = (await played).find(({ name }) => name === 'person-fade-in');
    expect(fadeIn?.duration).toBe(millisecondsOf('--duration-spring-fast-effects'));
    expect(fadeIn?.duration).toBeLessThanOrEqual(150);
    expect(moves(await played).map(({ duration }) => duration)).toStrictEqual([0]);
  });
});
