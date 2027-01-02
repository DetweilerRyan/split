import { assert, describe, expect, it, onTestFinished } from 'vitest';
import { render } from 'vitest-browser-react';
import { page, server } from 'vitest/browser';
import * as Y from 'yjs';

import { fades, moves } from '@/components/ui/deferred-until-rest/useDeferredUntilRest.testing';
import { SETTLES_MS } from '@/components/ui/page-rest/pageRest.motion.testing';
import { onAPhone } from '@/components/ui/page-rest/pageRest.page.testing';
import { fakePageRest } from '@/components/ui/page-rest/pageRest.testing';
import { type Participant, roomMetaSchema } from '@/domain/receipt/roomSnapshot';
import { participantNamed, storeOver } from '@/sync/receiptStore.testing';
import { animationsWithin } from '@/utils/animations.motion.testing';
import { fakeScheduler } from '@/utils/scheduler.testing';

import { useReceiptStore } from '../useReceiptStore';
import { fakeViewerLocale } from '../viewerLocale.testing';
import { type JoiningRoom, JoiningScreen } from './JoiningScreen';

// What only a browser shows of the names on the joining screen as others join and leave (#397): that
// a change from the room's store plays, and what's drawn over the names as they slide. How a list
// moves, and when, is useDeferredUntilRest's to test, in src/components/ui.

const receipt = {
  title: 'Trattoria Luigi',
  mealType: 'Late dinner',
  purchasedAt: roomMetaSchema.parse({ purchasedAt: '2026-03-06T21:45' }).purchasedAt,
};
const alice = participantNamed('Alice', 0);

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

/** What renders the screen showing a room, on a page at rest. */
function screens() {
  const scheduler = fakeScheduler();
  return {
    wrapper: fakeViewerLocale({ within: fakePageRest().wrapper }).wrapper,
    screenOf: (room: JoiningRoom) => (
      <JoiningScreen
        room={room}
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
    ),
  };
}

/** The screen showing `room`, and what shows it changed. */
async function renderScreen(room: JoiningRoom) {
  const { wrapper, screenOf } = screens();
  const screen = await render(screenOf(room), { wrapper });
  return { screen, show: (shown: JoiningRoom) => screen.rerender(screenOf(shown)) };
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

describe('the names on the joining screen', () => {
  it("fades in a name the room's store hears from another phone, and moves no other", async () => {
    // The room as this phone's store holds it, and another phone that joins it.
    const doc = new Y.Doc();
    const store = storeOver(doc);
    store.addParticipant('Alice');
    store.addParticipant('Bob');
    const { wrapper, screenOf } = screens();
    function Room() {
      return screenOf(onlineWith(useReceiptStore(store).participants));
    }
    const screen = await render(<Room />, { wrapper });
    const bob = screen.getByRole('button', { name: 'Bob' });
    const bobsTop = bob.element().getBoundingClientRect().top;
    const carols = new Y.Doc();
    Y.applyUpdate(carols, Y.encodeStateAsUpdate(doc));
    storeOver(carols, 1).addParticipant('Carol');

    const played = animationsWithin(SETTLES_MS);
    Y.applyUpdate(doc, Y.encodeStateAsUpdate(carols));

    expect(fades(await played)).toStrictEqual(['list-row-fade-in']);
    expect(moves(await played)).toStrictEqual([]);
    await expect.element(screen.getByRole('button', { name: 'Carol' })).toBeVisible();
    expect(bob.element().getBoundingClientRect().top).toBe(bobsTop);
  });

  it('come in at once as the screen goes from opening to the names, playing nothing of theirs', async () => {
    const { screen, show } = await renderScreen({ status: 'opening' });

    const played = animationsWithin(SETTLES_MS);
    await show(onlineWith([alice, ...guests]));

    await expect.element(screen.getByRole('button', { name: 'Alice' })).toBeVisible();
    expect(fades(await played)).toStrictEqual([]);
    expect(moves(await played)).toStrictEqual([]);
  });

  it('fades out a name removed from the middle, and slides those below up', async () => {
    const [bob, carol, dave] = ['Bob', 'Carol', 'Dave'].map((name, index) =>
      participantNamed(name, index + 1),
    );
    assert(bob !== undefined && carol !== undefined && dave !== undefined);
    const { screen, show } = await renderScreen(onlineWith([alice, bob, carol, dave]));

    const played = animationsWithin(SETTLES_MS);
    await show(onlineWith([alice, carol, dave]));

    expect(fades(await played)).toStrictEqual(['list-row-fade-out']);
    expect(moves(await played)).toHaveLength(2);
    await expect.element(screen.getByRole('button', { name: 'Bob' })).not.toBeInTheDocument();
  });

  it("fades between the names, with their heading, and saying no one's on the receipt", async () => {
    const { screen, show } = await renderScreen(onlineWith([]));

    const first = animationsWithin(SETTLES_MS);
    await show(onlineWith([alice]));

    await expect.element(screen.getByRole('button', { name: 'Alice' })).toBeVisible();
    // The words go, and the heading and the list come.
    expect(fades(await first).toSorted()).toStrictEqual([
      'list-row-fade-in',
      'list-row-fade-in',
      'list-row-fade-out',
    ]);

    const last = animationsWithin(SETTLES_MS);
    await show(onlineWith([]));

    await expect.element(screen.getByText(/^No one's on this receipt yet/)).toBeVisible();
    expect(fades(await last).toSorted()).toStrictEqual([
      'list-row-fade-in',
      'list-row-fade-out',
      'list-row-fade-out',
    ]);
  });

  // Not in WebKit: Playwright's Linux WebKit leaves `::view-transition-new` images out of its
  // screenshots, so the screenshot misses the note's new image, as
  // docs/engineering/testing/motion-testing.md says (#415). A real iPhone is #394's to check.
  it.skipIf(server.browser === 'webkit')(
    'draws the pinned note over the names as they slide under it',
    async () => {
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
