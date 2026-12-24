import * as Y from 'yjs';

import type { RoomDocServer } from './roomDocSync';

export function peopleIn(doc: Y.Doc): unknown {
  return doc.getMap('people').toJSON();
}

/**
 * A server holding one room's document. As the real one, it merges what it's sent, refuses an
 * update it can't take whole, and sends its document to each watcher after a change. `offline`
 * holds pushes back until `online`, and `silent` holds a new watcher's first answer until `answers`.
 */
export function fakeRoomDocServer() {
  const room = new Y.Doc();
  const watchers = new Set<(doc: ArrayBuffer | null) => void>();
  const held: (() => void)[] = [];
  const net = { made: false, offline: false, silent: false, refuses: false, pushes: 0 };

  function stored(): ArrayBuffer | null {
    return net.made ? Y.encodeStateAsUpdate(room).slice().buffer : null;
  }

  function send(): void {
    for (const watcher of watchers) watcher(stored());
  }

  /** Whether applying `update` changed the room. */
  function merged(update: Readonly<Uint8Array>): boolean {
    const seen = { changed: false };
    function note(): void {
      seen.changed = true;
    }
    room.on('update', note);
    Y.applyUpdate(room, update);
    room.off('update', note);
    if (room.store.pendingStructs !== null || room.store.pendingDs !== null) {
      throw new Error('That update is incomplete.');
    }
    return seen.changed;
  }

  const server: RoomDocServer = {
    watch(onDoc) {
      watchers.add(onDoc);
      if (!net.silent) onDoc(stored());
      return () => watchers.delete(onDoc);
    },
    push: async (update) => {
      net.pushes += 1;
      if (net.offline) await new Promise<void>((resolve) => held.push(resolve));
      if (net.refuses) throw new Error('refused');
      // As the real server: an update that changes nothing writes nothing, so nothing is sent.
      if (!merged(update)) return;
      net.made = true;
      send();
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
