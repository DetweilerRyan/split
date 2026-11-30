'use client';

import { useParams } from 'next/navigation';
import { RoomViewRoot } from '../../RoomApp';

/**
 * The room at `/r/<room>`. It only passes the raw segment on: `RoomViewRoot` decodes it in its
 * lazily loaded chunk, after the Temporal polyfill, and redirects to `/` when it names no room.
 */
export default function RoomPage() {
  const { room } = useParams<{ readonly room: string }>();
  return <RoomViewRoot segment={room} />;
}
