import { BrokenRoomLink } from './_broken-room-link/BrokenRoomLink';

/**
 * The room route's not-found page, which `notFound()` shows when a `/r/<segment>` link carries no
 * room id, keeping the link in the address bar. A not-found page takes no `metadata`, so it names
 * the tab with React's `<title>`.
 */
export default function RoomNotFound() {
  return (
    <>
      <title>This room link doesn&apos;t work — SplitSmart</title>
      <BrokenRoomLink />
    </>
  );
}
