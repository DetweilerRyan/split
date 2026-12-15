// What RoomBackground's tests share: the background rendered behind a page, and the texture it
// draws there. Its motion tests are in RoomBackground.motion.browser.test.tsx, and the rest in
// RoomBackground.browser.test.tsx.

import { render } from 'vitest-browser-react';

import type { WhoIsHereLetIn } from '@/domain/receipt/roomSnapshot';

import { RoomBackground } from './RoomBackground';

/** The room online, with no one here. */
export const online: WhoIsHereLetIn = { status: 'online', here: [] };
/** The room offline, with no one who was here. */
export const offline: WhoIsHereLetIn = { status: 'offline', wereHere: [] };

/** The background, while the room is `whoIsHere`, behind a page, and the texture it draws. */
export async function renderBackground(whoIsHere: WhoIsHereLetIn) {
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
