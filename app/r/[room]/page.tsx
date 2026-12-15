'use client';

import { useParams } from 'next/navigation';
import { RoomViewRoot } from '../../RoomApp.root';

/**
 * The room at `/r/<room>`. It only passes the raw parameter on: `RoomViewRoot` checks and decodes
 * it in its lazily loaded chunk, after the Temporal polyfill, and shows the route's not-found page
 * when it names no room. `useParams` returns whatever type its caller names, so nothing is claimed of it here.
 */
export default function RoomPage() {
  const params: Readonly<Record<string, unknown>> = useParams();
  return <RoomViewRoot param={params.room} />;
}
