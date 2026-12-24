import * as Y from 'yjs';

// Keeps a phone's copy of a room's Yjs document in step with the server's: it takes each document
// the server sends, and sends the server what it lacks of this phone's edits. It knows nothing of
// Convex: the room's composition root binds it to Convex's client.

/** The server's copy of one room's document, as this phone reaches it. */
export type RoomDocServer = {
  /**
   * Calls `onDoc` with the room's whole document, as one Yjs update, now and after each change, or
   * with null for a room nothing was written to. Returns a function that stops it.
   */
  readonly watch: (onDoc: (doc: ArrayBuffer | null) => void) => () => void;
  /**
   * Sends an update for the server to merge. Convex's client keeps it while the phone is offline
   * and sends it once it's back, so this settles only when the server has answered.
   */
  readonly push: (update: Readonly<Uint8Array>) => Promise<unknown>;
};

/** A phone's sync of one room's document with the server. */
export type RoomDocSync = {
  /** Whether the server has every edit this phone made. */
  readonly idle: () => boolean;
  /** Calls `listener` each time `idle` may have changed. Returns a function that stops it. */
  readonly onChange: (listener: () => void) => () => void;
  /** Stops watching, and sending edits made from now on, which stay on the phone. */
  readonly stop: () => void;
};

/**
 * Applies the server's document to `doc`, marked as `origin`'s, and gives what the server holds
 * as a Yjs state vector: an empty document's for a room nothing was written to.
 */
function taken(doc: Y.Doc, bytes: ArrayBuffer | null, origin: symbol): Uint8Array {
  if (bytes === null) return Y.encodeStateVector(new Y.Doc());
  const update = new Uint8Array(bytes);
  Y.applyUpdate(doc, update, origin);
  return Y.encodeStateVectorFromUpdate(update);
}

/**
 * Starts syncing `doc` with `server`. It calls `onServerDoc` once the server's document is in
 * `doc`, each time. A push the server refuses is reported to `onRefused`, and its edits go again
 * with the next push, since each sends everything the server lacks.
 */
export function syncRoomDoc(
  doc: Y.Doc,
  server: RoomDocServer,
  on: { readonly serverDoc: () => void; readonly refused: (error: unknown) => void },
): RoomDocSync {
  // What marks an update in `doc` as the server's, so it isn't sent back.
  const fromServer = Symbol('from the server');
  const listeners = new Set<() => void>();
  const state: {
    /** What the server holds, as a Yjs state vector, once it has answered. */
    serverHas: Uint8Array | null;
    /**
     * Whether this phone may hold an edit that no push has carried. A document that holds anything
     * when syncing starts may: it was restored from the phone, with edits made offline, and a
     * deletion among them shows in no state vector.
     */
    unsent: boolean;
    pushing: boolean;
  } = {
    serverHas: null,
    // An empty document's state vector is one byte.
    unsent: Y.encodeStateVector(doc).byteLength > 1,
    pushing: false,
  };

  function changed(): void {
    for (const listener of listeners) listener();
  }

  /** Sends what the server lacks, one push at a time, and again if an edit was made meanwhile. */
  async function push(): Promise<void> {
    if (state.pushing || state.serverHas === null || !state.unsent) return;
    state.pushing = true;
    state.unsent = false;
    try {
      await server.push(Y.encodeStateAsUpdate(doc, state.serverHas));
    } catch (error) {
      state.unsent = true;
      on.refused(error);
      return;
    } finally {
      state.pushing = false;
      changed();
    }
    await push();
  }

  function onUpdate(_update: Readonly<Uint8Array>, origin: unknown): void {
    if (origin === fromServer) return;
    state.unsent = true;
    changed();
    void push();
  }
  doc.on('update', onUpdate);

  const unwatch = server.watch((bytes) => {
    state.serverHas = taken(doc, bytes, fromServer);
    on.serverDoc();
    void push();
  });

  return {
    idle: () => !state.unsent && !state.pushing,
    onChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    stop() {
      doc.off('update', onUpdate);
      unwatch();
    },
  };
}
