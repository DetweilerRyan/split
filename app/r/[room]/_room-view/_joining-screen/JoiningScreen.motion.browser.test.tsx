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

// What the screen writes itself of how the names move (#397): the `<ViewTransition>`s around each
// name and around what an empty list says, and what's drawn over the names as they slide. How a
// list moves, and when, is useDeferredUntilRest's to test, in src/components/ui.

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
  it('fades in who joins on another phone and fades out who leaves, and slides those below up', async () => {
    // The room as this phone's store holds it, and another phone that changes who's on it.
    const doc = new Y.Doc();
    const store = storeOver(doc);
    ['Alice', 'Bob', 'Carol'].forEach((name) => store.addParticipant(name));
    const { wrapper, screenOf } = screens();
    function Room() {
      return screenOf(onlineWith(useReceiptStore(store).participants));
    }
    const screen = await render(<Room />, { wrapper });
    function row(name: string) {
      return screen.getByRole('button', { name });
    }
    function topOf(name: string) {
      return row(name).element().getBoundingClientRect().top;
    }
    const bobsTop = topOf('Bob');
    const otherPhone = new Y.Doc();
    Y.applyUpdate(otherPhone, Y.encodeStateAsUpdate(doc));
    const theirs = storeOver(otherPhone, 1);
    const [, bob] = theirs.getSnapshot().participants;
    assert(bob !== undefined);
    theirs.addParticipant('Dana');
    theirs.removeParticipant(bob.id);

    const played = animationsWithin(SETTLES_MS);
    Y.applyUpdate(doc, Y.encodeStateAsUpdate(otherPhone));

    expect(fades(await played).toSorted()).toStrictEqual(['list-row-fade-in', 'list-row-fade-out']);
    // Carol's alone: Alice's stays where it is.
    expect(moves(await played)).toHaveLength(1);
    await expect.element(row('Dana')).toBeVisible();
    await expect.element(row('Bob')).not.toBeInTheDocument();
    expect(topOf('Carol')).toBe(bobsTop);
    expect(topOf('Dana')).toBeGreaterThan(bobsTop);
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
