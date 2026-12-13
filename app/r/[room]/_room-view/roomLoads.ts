import type { RoomId } from '@/domain/room/roomId';
import { type RetainedCacheConfig, createRetainedCache } from '@/utils/retainedCache';

/** Opens the room at `roomId`, such as by connecting to its peers. */
export type RoomLoader<Room> = (roomId: RoomId) => Promise<Room>;

/** An open room, and how to disconnect it for a while, connect it again, and leave it for good. */
export type OpenedRoom<Room> = {
  readonly value: Room;
  readonly rest: () => void;
  readonly wake: () => void;
  readonly dispose: () => void;
};

/** The rooms this tab opens: read while rendering, retained while shown. */
export type RoomLoads<Room> = {
  readonly read: (roomId: RoomId) => Promise<Room>;
  readonly retain: (roomId: RoomId) => {
    readonly value: Promise<Room>;
    readonly release: () => void;
  };
};

/** What times the rooms' delays: it calls `done` after `ms` milliseconds, unless cancelled. */
export type RoomTimer = { readonly after: (ms: number, done: () => void) => () => void };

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
 * Makes the cache of the rooms this tab opens, timed by `scheduler`. A room the app shows is
 * retained while it shows it, and kept for `config`'s delays after, so coming back is quick. Then
 * it's rested and, later, disposed of: `load` says how. React's `use()` needs the same promise on
 * every render, so each room keeps one load while it's cached. A failed load rejects with the
 * room's `RoomLoadError`, and is dropped after the rest delay, so opening the room again retries.
 * Make one where every caller shares it.
 */
export function createRoomLoads<Room>(
  load: RoomLoader<OpenedRoom<Room>>,
  config: RetainedCacheConfig,
  scheduler: RoomTimer,
): RoomLoads<Room> {
  return createRetainedCache(
    (roomId: RoomId) =>
      load(roomId).catch((cause: unknown) => {
        throw new RoomLoadError(roomId, { cause });
      }),
    config,
    scheduler,
  );
}
