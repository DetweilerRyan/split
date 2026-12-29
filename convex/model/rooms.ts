import * as Y from 'yjs';

// What the server decides about a room, in plain TypeScript: how its Yjs document takes an update,
// and why a change is refused. It merges as any phone's copy does, and knows nothing of receipts,
// or of what stores the document: ../rooms.ts keeps and fetches the bytes.

/** The room to make exists already. */
export const ROOM_EXISTS = 'room-exists';

/** The update depends on edits it doesn't hold and the server lacks, so it can't be merged. */
export const UPDATE_IS_INCOMPLETE = 'update-is-incomplete';

/** The room's document would pass `MOST_ROOM_BYTES`. */
export const ROOM_IS_TOO_LARGE = 'room-is-too-large';

/** Each reason the server gives for refusing a change to a room, as the code a caller reads. */
export type RoomRefusal =
  | typeof ROOM_EXISTS
  | typeof UPDATE_IS_INCOMPLETE
  | typeof ROOM_IS_TOO_LARGE;

/**
 * The most a room's document may take, in bytes: well under the 1 MiB Convex holds in one row, so
 * a room that would pass it is refused with a code a caller can read.
 */
export const MOST_ROOM_BYTES = 768 * 1024;

/** What an update did to a room's document: nothing, a new document to keep, or why it's refused. */
export type Merge =
  | { readonly kind: 'unchanged' }
  | { readonly kind: 'merged'; readonly doc: ArrayBuffer }
  | { readonly kind: 'refused'; readonly refusal: RoomRefusal };

/** Yjs reads and writes a `Uint8Array`; the document is kept as an `ArrayBuffer` of exactly it. */
function bufferOf(bytes: Readonly<Uint8Array>): ArrayBuffer {
  return bytes.slice().buffer;
}

/** A document nothing was written to, as one Yjs update. */
export function emptyRoomDoc(): ArrayBuffer {
  return bufferOf(Y.encodeStateAsUpdate(new Y.Doc()));
}

/**
 * What `update` does to the document `stored`, or to a room with none. It refuses an update the
 * document can't take whole, and one that makes the room too large to keep.
 */
export function mergedRoomDoc(stored: ArrayBuffer | null, update: ArrayBuffer): Merge {
  const room = new Y.Doc();
  if (stored !== null) Y.applyUpdate(room, new Uint8Array(stored));
  const seen = { changed: false };
  room.on('update', () => {
    seen.changed = true;
  });
  Y.applyUpdate(room, new Uint8Array(update));
  // Yjs holds back what depends on edits it hasn't got, and would store and send it on for good.
  // An honest phone sends everything the server lacks, so nothing of its update is held back.
  if (room.store.pendingStructs !== null || room.store.pendingDs !== null) {
    return { kind: 'refused', refusal: UPDATE_IS_INCOMPLETE };
  }
  if (!seen.changed) return { kind: 'unchanged' };
  const doc = bufferOf(Y.encodeStateAsUpdate(room));
  if (doc.byteLength > MOST_ROOM_BYTES) return { kind: 'refused', refusal: ROOM_IS_TOO_LARGE };
  return { kind: 'merged', doc };
}
