import { assert, describe, expect, it, onTestFinished } from 'vitest';
import { commands } from 'vitest/browser';

import { animationsWithin } from '@/utils/animations.motion.testing';
import { fakeScheduler } from '@/utils/scheduler.testing';

import { online, renderBar, table } from './RoomBar.testing';

/** Long enough for any of the bar's animations to start and finish: its longest lasts 450 ms. */
const SETTLES_MS = 600;

/** Turns reduced motion on for this test, and off again after it. */
async function reduceMotion() {
  await commands.emulateReducedMotion(true);
  onTestFinished(() => commands.emulateReducedMotion(false));
}

describe('RoomBar', () => {
  describe('Share', () => {
    it('with reduced motion, takes a face away at once and shows a new one without animating', async () => {
      await reduceMotion();
      const { screen, circles, rerender } = await renderBar({
        scheduler: fakeScheduler(),
        whoIsHere: online(2),
      });
      // The stack of faces, without Share's own hover, which the pointer may be over.
      const stack = screen.getByTestId('share-circle').first().element().closest('[aria-hidden]');
      assert(stack !== null);
      const played = animationsWithin(SETTLES_MS, stack);
      await rerender({ whoIsHere: { status: 'online', here: table.slice(1, 3) } });
      // Bea's face plays its fade out for a millisecond, which ends it and takes it away. Dana's
      // face doesn't fade in, and Carlo's doesn't slide.
      expect((await played).map(({ name, duration }) => ({ name, duration }))).toStrictEqual([
        { name: 'face-out', duration: 1 },
      ]);
      expect(circles()).toStrictEqual(['C', 'D']);
    });
  });

  it('shows the offline message at once with reduced motion', async () => {
    await reduceMotion();
    const { bar } = await renderBar({
      scheduler: fakeScheduler(),
      whoIsHere: { status: 'offline', wereHere: [] },
    });
    expect(getComputedStyle(bar.getByTestId('offline-strip').element()).transitionProperty).toBe(
      'none',
    );
  });
});
