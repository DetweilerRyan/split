import type { RoomId } from '@/domain/room/roomId';
import { type RetainedCacheConfig, createRetainedCache } from '@/utils/retainedCache';

/** Opens the room at `roomId`, such as by connecting to its peers. */
export type RoomLoader<Room> = (roomId: RoomId) => Promise<Room>;

/**
 * An open room, and how to disconnect it for a while, connect it again, and leave it for good.
 * `whenIdle` calls back once the server has every edit this phone made, or has given up on the
 * connection, so it's safe to disconnect.
 */
export type OpenedRoom<Room> = {
  readonly value: Room;
  readonly whenIdle: (done: () => void) => () => void;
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

/** What the rooms' cache reaches outside itself for. */
export type RoomLoadsDeps<Room> = {
  readonly load: RoomLoader<OpenedRoom<Room>>;
  readonly scheduler: RoomTimer;
};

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
 * The shortest `restAfterMs` the rooms' cache takes. Liveblocks' Yjs provider says it has every
 * edit up to 200 ms after one it hasn't sent (`DEBOUNCE_INTERVAL_MS` in `@liveblocks/yjs`), so the
 * cache's check, when its rest delay ends, that a room is still idle catches a late edit only when
 * that delay is well above 200 ms.
 */
const SHORTEST_REST_AFTER_MS = 1000;

/**
 * Makes the cache of the rooms this tab opens, timed by `deps.scheduler`. A room the app shows is
 * retained while it shows it. Once nothing shows it and the server has every edit this phone made,
 * or has given up on it, it's disconnected after `config.restAfterMs`. It's left
 * `config.evictAfterMs` after nothing shows it, either way, so coming back within that time is
 * quick. React's `use()` needs the same promise on every render, so each
 * room keeps one load while it's cached. A failed load rejects with the room's `RoomLoadError`, and
 * is dropped after `config.restAfterMs`, so opening the room again retries. Make one where every
 * caller shares it. It throws a RangeError for a `config.restAfterMs` under 1000 ms, which the
 * room's sync status could outrun.
 */
export function createRoomLoads<Room>(
  deps: RoomLoadsDeps<Room>,
  config: RetainedCacheConfig,
): RoomLoads<Room> {
  const { load, scheduler } = deps;
  if (config.restAfterMs < SHORTEST_REST_AFTER_MS) {
    throw new RangeError(
      `The rooms' cache rests a room no sooner than "${SHORTEST_REST_AFTER_MS}" ms after it's let go, not "${config.restAfterMs}" ms.`,
    );
  }
  return createRetainedCache(
    {
      load: (roomId: RoomId) =>
        load(roomId).catch((cause: unknown) => {
          throw new RoomLoadError(roomId, { cause });
        }),
      scheduler,
    },
    config,
  );
}
