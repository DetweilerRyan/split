import type { RoomId } from '@/domain/room/roomId';

/** Opens the room at `roomId`, such as by connecting to its peers. */
export type RoomLoader<Room> = (roomId: RoomId) => Promise<Room>;

/** The room at `roomId` couldn't be opened. Its `cause` is what its loader rejected with. */
export class RoomLoadError extends Error {
  override readonly name = 'RoomLoadError';
  readonly #roomId: RoomId;

  constructor(roomId: RoomId, options?: Readonly<ErrorOptions>) {
    super(`Could not open the receipt room "${roomId}".`, options);
    this.#roomId = roomId;
  }

  /** The room that couldn't be opened. It has no setter, so assigning to it throws. */
  get roomId(): RoomId {
    return this.#roomId;
  }
}

/**
 * Makes a cache of room loads, and returns the function that opens a room through it. React's
 * `use()` needs the same promise on every render, so each room keeps its first load, and a later
 * call, with a loader the root built again, gets that load. A failed load stays failed, as the
 * room's `RoomLoadError`: recovering requires reloading the page. Make one where every caller
 * shares it. It never forgets a room, so a tab holds every room it has opened until it closes, a
 * known gap #378 tracks.
 */
export function createRoomLoads<Room>(): (roomId: RoomId, load: RoomLoader<Room>) => Promise<Room> {
  const loads = new Map<RoomId, Promise<Room>>();
  return (roomId, load) => {
    let pending = loads.get(roomId);
    if (pending === undefined) {
      pending = load(roomId).catch((cause: unknown) => {
        throw new RoomLoadError(roomId, { cause });
      });
      loads.set(roomId, pending);
    }
    return pending;
  };
}
