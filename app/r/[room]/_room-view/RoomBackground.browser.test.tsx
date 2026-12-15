import { describe, expect, it } from 'vitest';

import { RoomBackground } from './RoomBackground';
import { offline, online, renderBackground } from './RoomBackground.testing';

describe('RoomBackground', () => {
  it('shows the page on it', async () => {
    const { page } = await renderBackground(online);
    await expect.element(page).toBeVisible();
  });

  it('shows the dotted texture only while offline, not while reconnecting, ending fully shown or hidden', async () => {
    const { texture, rerender } = await renderBackground({ status: 'reconnecting', here: [] });
    expect(getComputedStyle(texture).opacity).toBe('0');
    await rerender(
      <RoomBackground whoIsHere={offline}>
        <p>The room's heading and list</p>
      </RoomBackground>,
    );
    await expect.poll(() => getComputedStyle(texture).opacity).toBe('1');
    expect(getComputedStyle(texture).backgroundImage).toMatch(/^radial-gradient/);
  });
});
