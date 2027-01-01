import * as Y from 'yjs';

import type { PushAnswer, RoomDocServer } from './roomDocSync';

export function peopleIn(doc: Y.Doc): unknown {
  return doc.getMap('people').toJSON();
}

/**
 * A server holding one room's document. As the real one, it merges what it's sent, refuses an
 * update it can't take whole and keeps none of it, and sends its document to each watcher after a
 * change. `offline` holds pushes back until `online`, and `silent` holds a new watcher's first
 * answer until `answers`. It refuses its next `refusals` pushes, and answers its next `failures`
 * pushes with an error, so each rejects.
 */
export function fakeRoomDocServer() {
  const room = new Y.Doc();
  const watchers = new Set<(doc: ArrayBuffer | null) => void>();
  const held: (() => void)[] = [];
  const net = { made: false, offline: false, silent: false, refusals: 0, failures: 0, pushes: 0 };

  function stored(): ArrayBuffer | null {
    return net.made ? Y.encodeStateAsUpdate(room).slice().buffer : null;
  }

  function send(): void {
    for (const watcher of watchers) watcher(stored());
  }

  /** Whether `update` leaves nothing held back, waiting on edits the room hasn't got. */
  function whole(update: Readonly<Uint8Array>): boolean {
    const copy = new Y.Doc();
    Y.applyUpdate(copy, Y.encodeStateAsUpdate(room));
    Y.applyUpdate(copy, update);
    return copy.store.pendingStructs === null && copy.store.pendingDs === null;
  }

  /**
   * Whether applying `update` changed the room, or null for an update it can't take whole, which
   * it tries on a copy and leaves out of the room.
   */
  function merged(update: Readonly<Uint8Array>): boolean | null {
    if (!whole(update)) return null;
    const seen = { changed: false };
    function note(): void {
      seen.changed = true;
    }
    room.on('update', note);
    Y.applyUpdate(room, update);
    room.off('update', note);
    return seen.changed;
  }

  const server: RoomDocServer = {
    watch(onDoc) {
      watchers.add(onDoc);
      if (!net.silent) onDoc(stored());
      return () => watchers.delete(onDoc);
    },
    push: async (update): Promise<PushAnswer> => {
      net.pushes += 1;
      if (net.offline) await new Promise<void>((resolve) => held.push(resolve));
      if (net.failures > 0) {
        net.failures -= 1;
        throw new Error('failed');
      }
      if (net.refusals > 0) {
        net.refusals -= 1;
        return { kind: 'refused', reason: new Error('refused') };
      }
      const changed = merged(update);
      if (changed === null) return { kind: 'refused', reason: new Error('incomplete') };
      // As the real server: an update that changes nothing writes nothing, so nothing is sent.
      if (!changed) return { kind: 'taken' };
      net.made = true;
      send();
      return { kind: 'taken' };
    },
  };

  /** Another phone's edit reaches the server. */
  function hears(key: string, name: string): void {
    room.getMap('people').set(key, name);
    net.made = true;
    send();
  }

  /** The server answers every watcher, as it does a moment after each starts watching. */
  function answers(): void {
    net.silent = false;
    send();
  }

  function online(): void {
    net.offline = false;
    for (const release of held.splice(0)) release();
  }

  return { server, room, net, watching: () => watchers.size, hears, answers, online };
}
