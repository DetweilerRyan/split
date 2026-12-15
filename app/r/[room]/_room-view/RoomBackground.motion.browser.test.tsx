import { describe, expect, it, onTestFinished } from 'vitest';
import { commands } from 'vitest/browser';

import { offline, renderBackground } from './RoomBackground.testing';

describe('RoomBackground', () => {
  it('changes at once with reduced motion', async () => {
    await commands.emulateReducedMotion(true);
    onTestFinished(() => commands.emulateReducedMotion(false));
    const { texture } = await renderBackground(offline);
    expect(getComputedStyle(texture).transitionProperty).toBe('none');
    expect(getComputedStyle(texture).opacity).toBe('1');
  });
});
