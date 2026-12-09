import { use } from 'react';
import type { RoomId } from '@/domain/room/roomId';
import { getRoomProvider, type RoomPlatform, type RoomProvider } from '@/sync/yjsProvider';

// `use()` needs the same promise instance on every render, so loads are cached per room
// outside of React. A rejected load stays cached; recovering requires reloading the page.
// Shared on purpose (contained state, docs/engineering/code-design-principles.md): every
// component in the tab that opens a room gets its one load. It runs only in the browser.
const loads = new Map<RoomId, Promise<RoomProvider>>();

// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the platform's cache is set on first use, in place, so it can't be readonly.
function loadRoom(roomId: RoomId, platform: RoomPlatform): Promise<RoomProvider> {
  return getRoomProvider(roomId, platform).catch((cause: unknown) => {
    throw new Error('Could not open this receipt room.', { cause });
  });
}

/**
 * Suspends while the room loads through `platform`; a failed load is thrown to the nearest error
 * boundary.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the platform's cache is set on first use, in place, so it can't be readonly.
export function useRoomProvider(roomId: RoomId, platform: RoomPlatform): RoomProvider {
  let load = loads.get(roomId);
  if (load === undefined) {
    load = loadRoom(roomId, platform);
    loads.set(roomId, load);
  }
  return use(load);
}
