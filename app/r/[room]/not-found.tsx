import { BrokenRoomLink } from './_broken-room-link/BrokenRoomLink';

/**
 * The room route's not-found page, which `notFound()` shows when a `/r/<segment>` link carries no
 * room id, keeping the link in the address bar. Its tab's title comes from the page's metadata.
 */
export default function RoomNotFound() {
  return <BrokenRoomLink />;
}
