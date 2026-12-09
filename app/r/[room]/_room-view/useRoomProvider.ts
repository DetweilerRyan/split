import { use } from 'react';
import type { RoomId } from '@/domain/room/roomId';
import { getRoomProvider, type RoomProvider } from '@/sync/yjsProvider';

// `use()` needs the same promise instance on every render, so loads are cached per room
// outside of React. A rejected load stays cached; recovering requires reloading the page.
// Shared on purpose (contained state, docs/engineering/code-design-principles.md): every
// component in the tab that opens a room gets its one load. It runs only in the browser.
const loads = new Map<RoomId, Promise<RoomProvider>>();

function loadRoom(roomId: RoomId): Promise<RoomProvider> {
  return getRoomProvider(roomId).catch((cause: unknown) => {
    throw new Error('Could not open this receipt room.', { cause });
  });
}

/** Suspends while the room loads; a failed load is thrown to the nearest error boundary. */
export function useRoomProvider(roomId: RoomId): RoomProvider {
  let load = loads.get(roomId);
  if (load === undefined) {
    load = loadRoom(roomId);
    loads.set(roomId, load);
  }
  return use(load);
}
