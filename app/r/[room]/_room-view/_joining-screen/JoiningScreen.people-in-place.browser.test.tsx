import { describe, expect, it, onTestFinished } from 'vitest';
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
  settled,
  stopsOf,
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

/** The joining screen showing `room`, and what shows it changed, as the room's store does. */
async function renderScreen(room: JoiningRoom) {
  const scheduler = fakeScheduler();
  const { wrapper } = fakeViewerLocale();
  function screenOf(shown: JoiningRoom) {
    return (
      <JoiningScreen
        room={shown}
        rememberedName={null}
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
  const screen = await render(screenOf(room), { wrapper });
  return {
    screen,
    show: (shown: JoiningRoom) => screen.rerender(screenOf(shown)),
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

  it("shows a name that arrives while the phone can't reach the room at once, as part of loading", async () => {
    const connecting: JoiningRoom = { status: 'connecting', receipt, people: [alice] };
    const { screen, show, wait } = await renderScreen(connecting);
    wait(5000);
    await expect.element(row(screen, 'Alice')).toBeVisible();

    const played = animationsWithin(SETTLES_MS);
    await show({ ...connecting, people: [alice, bob, carol] });

    await expect.element(row(screen, 'Bob')).toBeVisible();
    expect(fades(await played)).toStrictEqual([]);
    expect(moves(await played)).toStrictEqual([]);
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

    window.scrollBy(0, 1);

    await expect.poll(() => topOf(next)).toBe(leavingTop - 1);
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
