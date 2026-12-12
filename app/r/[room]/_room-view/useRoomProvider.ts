import { use } from 'react';
import type { RoomId } from '@/domain/room/roomId';

/** Opens the room at `roomId`, such as by connecting to its peers. */
export type RoomLoader<Room> = (roomId: RoomId) => Promise<Room>;

/**
 * Makes `useRoomProvider`, with loads of its own. `use()` needs the same promise instance on every
 * render, so each room's load is kept here, outside of React. A rejected load stays kept;
 * recovering requires reloading the page. Make one where it's shared: every component that opens a
 * room through it gets that room's one load.
 */
export function createRoomLoads<Room>() {
  const loads = new Map<RoomId, Promise<Room>>();

  /**
   * Suspends while the room loads through `load`; a failed load is thrown to the nearest error
   * boundary. A room's load keeps the first `load` it was given: a later call, with the one the
   * root built again, gets the same load.
   */
  return function useRoomProvider(roomId: RoomId, load: RoomLoader<Room>): Room {
    let pending = loads.get(roomId);
    if (pending === undefined) {
      pending = load(roomId).catch((cause: unknown) => {
        throw new Error('Could not open this receipt room.', { cause });
      });
      loads.set(roomId, pending);
    }
    return use(pending);
  };
}
