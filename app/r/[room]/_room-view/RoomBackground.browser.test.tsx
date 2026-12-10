import { describe, expect, it, onTestFinished } from 'vitest';
import { commands } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import type { WhoIsHereLetIn } from '@/domain/receipt/roomSnapshot';
import { RoomBackground } from './RoomBackground';

const online: WhoIsHereLetIn = { status: 'online', here: [] };
const offline: WhoIsHereLetIn = { status: 'offline', wereHere: [] };

async function renderBackground(whoIsHere: WhoIsHereLetIn) {
  const screen = await render(
    <RoomBackground whoIsHere={whoIsHere}>
      <p>The room's heading and list</p>
    </RoomBackground>,
  );
  const page = screen.getByText("The room's heading and list");
  // The texture is the layer the page sits on, which screen readers don't see.
  const texture = page.element().previousElementSibling;
  if (texture === null) throw new Error('The background drew no texture behind the page.');
  return { screen, page, texture, rerender: screen.rerender };
}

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

  it('changes at once with reduced motion', async () => {
    await commands.emulateReducedMotion(true);
    onTestFinished(() => commands.emulateReducedMotion(false));
    const { texture } = await renderBackground(offline);
    expect(getComputedStyle(texture).transitionProperty).toBe('none');
    expect(getComputedStyle(texture).opacity).toBe('1');
  });
});
