import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { decodeRoomParam } from '@/domain/room/roomPath';

import { RoomViewRoot } from '../../RoomApp.root';

/** The room's link segment, as Next gives it. */
type RoomParams = { readonly params: Promise<{ readonly room: string }> };

/**
 * The tab's title for a link that names no room, as the route's not-found page names it. The
 * not-found page's metadata titles the 404's first HTML, and this keeps the title once the browser
 * renders the page from Next's payload, which carries the page's metadata. A room keeps the app's
 * title.
 */
export async function generateMetadata({ params }: RoomParams): Promise<Metadata> {
  return decodeRoomParam((await params).room) === null
    ? { title: "This room link doesn't work — SplitSmart" }
    : {};
}

/**
 * The room at `/r/<room>`. It decodes the link's segment on the server, before anything is sent,
 * so a link that names no room answers 404 with the route's not-found page. The room itself is
 * client code, which `RoomViewRoot` loads after the Temporal polyfill, given the decoded id.
 */
export default async function RoomPage({ params }: RoomParams) {
  const roomId = decodeRoomParam((await params).room);
  if (roomId === null) notFound();
  return <RoomViewRoot roomId={roomId} />;
}
