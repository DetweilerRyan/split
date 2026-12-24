import type { RoomId } from '@/domain/room/roomId';
import { type RoomEdit, type ShownRoom, editRoom, roomReader } from '@/domain/room/sharedRoom';
import { parseJson } from '@/utils/parseJson';
import {
  type SharedCopy,
  type Stored,
  type Version,
  emptyCopy,
  isReadable,
  joinCopies,
  loadCopy,
  storable,
  messageFor,
  missing,
  readVersion,
  receive,
  versionOf,
} from '@/utils/shared-document/sharedDocument';

// A phone's copy of a room, kept on the device and synced with a server. roomCopyStore.readme.md
// says how it syncs, and what a caller must do.

/** A server that holds a copy of the room. Versions and sync messages cross to it as JSON. */
export type RoomServer = {
  /** Calls `onVersion` with the room's version now, and each time it changes. Returns a stop. */
  readonly watchVersion: (
    onVersion: (version: string) => void,
    onError: (error: unknown) => void,
  ) => () => void;
  /** The server's sync message for a copy at version `theirs`. */
  readonly messageFor: (theirs: string) => Promise<string>;
  /** Gives the server a sync message. Waits while offline, and settles once the server has it. */
  readonly take: (message: string) => Promise<void>;
};

/** Where the device keeps its copies. */
export type RoomCopyStorage = {
  /**
   * Replaces what's stored for the room with what `change` makes of it, or leaves it when that's
   * null. Nothing else, another tab included, reads or writes it in between.
   */
  readonly update: (
    roomId: RoomId,
    change: (stored: unknown) => Stored<SharedCopy> | null,
  ) => Promise<void>;
};

export type RoomCopyDeps = {
  /** The room's server, connected for this room. */
  readonly server: RoomServer;
  readonly storage: RoomCopyStorage;
  /** A new random id, as each load of a copy needs one of its own. */
  readonly newPhoneId: () => string;
  /** Told of each failure to save or sync. The store carries on, and tries again at the next change. */
  readonly onError: (error: unknown) => void;
};

/** What the phone shows of the room, and of how it's syncing. */
export type RoomCopyState = {
  readonly room: ShownRoom;
  /** Whether the server is known to hold every change this copy does. */
  readonly synced: boolean;
  /** Whether a newer app wrote something here that this one can't read, so it must update. */
  readonly needsUpdate: boolean;
};

export type RoomCopyStore = {
  readonly state: () => RoomCopyState;
  readonly subscribe: (listener: () => void) => () => void;
  /** Makes `edit`. False when it isn't allowed, such as a blank name, and nothing changed. */
  readonly edit: (edit: RoomEdit) => boolean;
  /** Stops following the server. Settles once each change is saved; unsent ones are still sent. */
  readonly close: () => Promise<void>;
};

/**
 * A function that runs `job`, one run at a time. A call during a run makes one more run after it,
 * however many calls there were. Each call's promise settles when no run is left, and never fails.
 */
function oneAtATime(job: () => Promise<void>, onError: (error: unknown) => void) {
  let wanted = false;
  let running: Promise<void> | null = null;
  async function run() {
    while (wanted) {
      wanted = false;
      try {
        await job();
      } catch (error) {
        onError(error);
      }
    }
    running = null;
  }
  return () => {
    wanted = true;
    running ??= run();
    return running;
  };
}

/**
 * `copy` as storage takes it, or null for none. A device's storage throws for a built-in date as
 * it is, and stores the polyfill's as an empty object.
 */
function forStorage(copy: SharedCopy | null): Stored<SharedCopy> | null {
  return copy === null ? null : storable(copy);
}

/**
 * `copy` joined with what's stored, which another tab may have changed; null if it's unreadable.
 * It keeps each change either holds unsent, so this load can send what an earlier one, or another
 * tab, never did.
 */
function mergedWith(stored: unknown, copy: SharedCopy): SharedCopy | null {
  const other = stored === undefined ? emptyCopy() : loadCopy(stored);
  return other === null ? null : joinCopies(copy, other);
}

/** A function that calls `job` the first time it's called, and never again. */
function once(job: () => void): () => void {
  let done = false;
  return () => {
    if (!done) job();
    done = true;
  };
}

/** How many changes `copy` holds under `phone`'s id. */
function changesUnder(copy: SharedCopy, phone: string): number {
  return versionOf(copy)[phone] ?? 0;
}

/** Whether a server at version `held` is known to hold every change `copy` does. */
function isHeldBy(held: Version | null, copy: SharedCopy): boolean {
  return held !== null && missing(versionOf(copy), held).length === 0;
}

/** Opens this device's copy of a room. Fails when the device's storage can't be read. */
export async function openRoomCopy(
  roomId: RoomId,
  { server, storage, newPhoneId, onError }: RoomCopyDeps,
): Promise<RoomCopyStore> {
  let phone = newPhoneId();
  /** How many changes this load has made under `phone`. */
  let made = 0;
  const listeners = new Set<() => void>();
  // One reader for the room, so a person or an item that didn't change stays the same object.
  const showRoom = roomReader();
  let copy = emptyCopy();
  let serverVersion: Version | null = null;
  let needsUpdate = false;
  /** Tells `onError`, once, that the server lacks changes this phone can't send. */
  const sayStuck = once(() => {
    onError(new Error('The server lacks changes this phone can’t send one by one.'));
  });
  let state = shown();

  function shown(): RoomCopyState {
    const synced = isHeldBy(serverVersion, copy);
    return { room: showRoom(copy), synced, needsUpdate };
  }

  function show() {
    state = shown();
    for (const listener of listeners) listener();
  }

  /**
   * Takes a new id once the copy holds a change under this one that this load didn't make. Another
   * phone has used the id, so a change made under it now could share a number with one of theirs,
   * and be dropped unseen.
   */
  function keepOwnId() {
    if (changesUnder(copy, phone) <= made) return;
    phone = newPhoneId();
    made = 0;
  }

  /** Asks for an update from now on when `unreadable`: an update is the only cure. */
  function updateIf(unreadable: boolean) {
    needsUpdate ||= unreadable;
  }

  async function mergeWithStored() {
    await storage.update(roomId, (stored) => {
      const merged = mergedWith(stored, copy);
      updateIf(merged === null);
      copy = merged ?? copy;
      // Before anything else runs, so no edit is made under an id another phone has used.
      keepOwnId();
      // As storage can hold it: a device's storage would make something else of a date.
      return forStorage(merged);
    });
    show();
  }

  async function pull(held: Version) {
    if (missing(held, versionOf(copy)).length === 0) return;
    const message = parseJson(await server.messageFor(JSON.stringify(versionOf(copy))));
    updateIf(!isReadable(message));
    copy = receive(copy, message);
    keepOwnId();
    show();
    void save();
  }

  async function push(held: Version) {
    if (isHeldBy(held, copy)) return;
    const message = messageFor(copy, held);
    // The server takes no whole state from a phone. This happens only when the server has lost
    // changes it once sent this phone whole, and nothing here can put them back.
    if (message.kind === 'whole') {
      sayStuck();
      return;
    }
    await server.take(JSON.stringify(message));
  }

  const save = oneAtATime(mergeWithStored, onError);
  const sync = oneAtATime(async () => {
    if (serverVersion === null) return;
    await pull(serverVersion);
    await push(serverVersion);
  }, onError);

  await mergeWithStored();
  const stopWatching = server.watchVersion((version) => {
    serverVersion = readVersion(parseJson(version));
    updateIf(serverVersion === null);
    show();
    void sync();
  }, onError);

  return {
    state: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    edit(edit) {
      const next = editRoom(copy, phone, edit);
      if (next === null) return false;
      copy = next;
      made += 1;
      show();
      void save();
      void sync();
      return true;
    },
    async close() {
      stopWatching();
      await save();
    },
  };
}
