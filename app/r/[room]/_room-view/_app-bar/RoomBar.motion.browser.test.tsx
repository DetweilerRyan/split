import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { commands } from 'vitest/browser';

import { online, renderBar, table } from './RoomBar.testing';

/** Turns reduced motion on for this test, and off again after it. */
async function reduceMotion() {
  await commands.emulateReducedMotion(true);
  onTestFinished(() => commands.emulateReducedMotion(false));
}

describe('RoomBar', () => {
  describe('Share', () => {
    it('with reduced motion, takes a face away at once and shows a new one without animating', async () => {
      await reduceMotion();
      const { screen, circles, rerender } = await renderBar({ whoIsHere: online(2) });
      await rerender({ whoIsHere: { status: 'online', here: table.slice(1, 3) } });
      await vi.waitFor(() => expect(circles()).toStrictEqual(['C', 'D']), {
        timeout: 100,
      });
      const joined = screen.getByTestId('share-circle').last().element();
      expect(getComputedStyle(joined).animationName).toBe('none');
      expect(getComputedStyle(joined.parentElement ?? joined).transitionProperty).toBe('none');
    });
  });

  it('shows the offline message at once with reduced motion', async () => {
    await reduceMotion();
    const { bar } = await renderBar({ whoIsHere: { status: 'offline', wereHere: [] } });
    expect(getComputedStyle(bar.getByTestId('offline-strip').element()).transitionProperty).toBe(
      'none',
    );
  });
});
