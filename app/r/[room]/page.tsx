import { notFound } from 'next/navigation';
import { decodeRoomParam } from '@/domain/room/roomPath';
import { RoomViewRoot } from '../../RoomApp.root';

/**
 * The room at `/r/<room>`. It decodes the link's segment on the server, before anything is sent,
 * so a link that names no room answers 404 with the route's not-found page. The room itself is
 * client code, which `RoomViewRoot` loads after the Temporal polyfill, given the decoded id.
 */
export default async function RoomPage({
  params,
}: {
  readonly params: Promise<{ readonly room: string }>;
}) {
  const roomId = decodeRoomParam((await params).room);
  if (roomId === null) notFound();
  return <RoomViewRoot roomId={roomId} />;
}
