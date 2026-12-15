// What each of a room's pages does on the server (#404): the room at `/r/<room>`, its People page,
// a person's page and the page that adds someone. Each decodes the room's segment before anything
// streams, so a link that names no room answers 404 with the route's not-found page. The room
// itself is the layout's, which keeps it mounted across its pages, so moving between them doesn't
// open the room again.

import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { decodeRoomParam } from '@/domain/room/roomPath';

/** The room's link segment, as Next gives a room's page or layout. */
export type RoomParams = { readonly params: Promise<{ readonly room: string }> };

/**
 * The tab's title for a link that names no room, as the route's not-found page names it. The
 * not-found page's metadata titles the 404's first HTML, and this keeps the title once the browser
 * renders the page from Next's payload, which carries the page's metadata. A room keeps the app's
 * title.
 */
export async function roomMetadata({ params }: RoomParams): Promise<Metadata> {
  return decodeRoomParam((await params).room) === null
    ? { title: "This room link doesn't work — SplitSmart" }
    : {};
}

/**
 * One of the room's pages. It renders nothing of its own: the layout shows the room, and the room
 * shows the page its address names. It answers 404 for a link that names no room, as the layout
 * can't: Next shows a segment's not-found page only for a `notFound()` below its layout.
 */
export async function RoomPage({ params }: RoomParams) {
  if (decodeRoomParam((await params).room) === null) notFound();
  return null;
}
