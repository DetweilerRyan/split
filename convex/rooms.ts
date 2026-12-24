import { ConvexError, v } from 'convex/values';
import * as Y from 'yjs';

import { parseRoomId } from '@/domain/room/roomId';
import {
  MOST_ROOM_BYTES,
  ROOM_EXISTS,
  ROOM_IS_TOO_LARGE,
  UPDATE_IS_INCOMPLETE,
} from '@/domain/room/roomRefusals';

import { type QueryCtx, mutation, query } from './_generated/server';

// The server's copy of each room's Yjs document, which merges as any phone's does. It knows
// nothing of receipts. Anyone who knows a room's id may read and write it, as README.md says.

// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Convex's own type, which the rule doesn't take as readonly.
async function rowOf(ctx: QueryCtx, roomId: string) {
  return ctx.db
    .query('rooms')
    .withIndex('by_roomId', (q) => q.eq('roomId', roomId))
    .unique();
}

/** Convex holds bytes as an `ArrayBuffer`, and Yjs reads and writes a `Uint8Array`. */
function bufferOf(bytes: Readonly<Uint8Array>): ArrayBuffer {
  return bytes.slice().buffer;
}

/**
 * The document `stored` makes with `update` applied, or null when that changes nothing. It refuses
 * an update the document can't take whole, and one that makes the room too large to keep.
 */
function merged(stored: ArrayBuffer | null, update: ArrayBuffer): ArrayBuffer | null {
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
    throw new ConvexError(UPDATE_IS_INCOMPLETE);
  }
  if (!seen.changed) return null;
  const doc = bufferOf(Y.encodeStateAsUpdate(room));
  if (doc.byteLength > MOST_ROOM_BYTES) throw new ConvexError(ROOM_IS_TOO_LARGE);
  return doc;
}

function checkRoomId(roomId: string): void {
  if (parseRoomId(roomId) === null) throw new Error("That isn't a room's id.");
}

/**
 * The room's whole document, as one Yjs update, or null for a room nothing was written to. A
 * phone subscribes to it, and so is sent the document again each time it changes.
 */
export const get = query({
  args: { roomId: v.string() },
  returns: v.union(v.bytes(), v.null()),
  handler: async (ctx, { roomId }) => (await rowOf(ctx, roomId))?.doc ?? null,
});

/**
 * Merges a Yjs update a phone sends into the room's document. One that changes nothing, as when
 * the server has it already, writes nothing.
 */
export const push = mutation({
  args: { roomId: v.string(), update: v.bytes() },
  returns: v.null(),
  handler: async (ctx, { roomId, update }) => {
    checkRoomId(roomId);
    const row = await rowOf(ctx, roomId);
    const doc = merged(row?.doc ?? null, update);
    if (doc === null) return null;
    if (row === null) await ctx.db.insert('rooms', { roomId, doc });
    else await ctx.db.patch('rooms', row._id, { doc });
    return null;
  },
});

/**
 * Makes a room holding `update`, as the app's server does for a new receipt. It fails when the
 * room exists, so a receipt is never merged into another's room. A caller that hears no answer
 * can't tell whether its room was made, and makes another under a new id.
 */
export const create = mutation({
  args: { roomId: v.string(), update: v.bytes() },
  returns: v.null(),
  handler: async (ctx, { roomId, update }) => {
    checkRoomId(roomId);
    if ((await rowOf(ctx, roomId)) !== null) throw new ConvexError(ROOM_EXISTS);
    const doc = merged(null, update) ?? bufferOf(Y.encodeStateAsUpdate(new Y.Doc()));
    await ctx.db.insert('rooms', { roomId, doc });
    return null;
  },
});
