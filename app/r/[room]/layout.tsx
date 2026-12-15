import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';

import { decodeRoomParam } from '@/domain/room/roomPath';

import { RoomViewRoot } from '../../RoomApp.root';
import type { RoomParams } from './_room-route/roomRoute';

export const metadata: Metadata = {
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

// The on-screen keyboard shrinks the room rather than covering it, where the browser lets it, such
// as Chrome on Android. A sheet as tall as the screen then ends above it, so the field being typed
// in stays in sight. Next merges this into the root layout's viewport key by key, so the root's
// width, scale and theme colour still apply.
export const viewport: Viewport = { interactiveWidget: 'resizes-content' };

/**
 * The room at `/r/<room>`, around each of its pages (#404), so moving between them keeps it
 * mounted: it doesn't open the room again, and it keeps the room as it was. It decodes the link's
 * segment on the server. For a segment that names no room it shows only the page, which answers
 * 404. Otherwise the room is client code, which `RoomViewRoot` loads after the Temporal polyfill,
 * given the decoded id, and it shows the page the address names.
 */
export default async function RoomLayout({
  children,
  params,
}: RoomParams & { readonly children: ReactNode }) {
  const roomId = decodeRoomParam((await params).room);
  return (
    <>
      {children}
      {roomId !== null && <RoomViewRoot roomId={roomId} />}
    </>
  );
}
