import type { Metadata } from 'next';

import { BrokenRoomLink } from './_broken-room-link/BrokenRoomLink';

/** The 404's title, in its first HTML, which an assistant or a link preview reads. */
export const metadata: Metadata = { title: "This room link doesn't work — SplitSmart" };

/**
 * The room route's not-found page, which `notFound()` shows when a `/r/<segment>` link carries no
 * room id, keeping the link in the address bar.
 */
export default function RoomNotFound() {
  return <BrokenRoomLink />;
}
