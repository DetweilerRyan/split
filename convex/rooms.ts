import { ConvexError, v } from 'convex/values';

import { parseRoomId } from '@/domain/room/roomId';

import { type QueryCtx, mutation, query } from './_generated/server';
import { quoted } from './model/quoted';
import { type Merge, ROOM_EXISTS, emptyRoomDoc, mergedRoomDoc } from './model/rooms';

// Keeps and fetches each room's document, and answers a refusal as a `ConvexError`, whose data
// Convex passes on to the caller as it is. model/rooms.ts holds what the server decides. Anyone
// who knows a room's id may read and write it, as README.md says.

// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Convex's own type, which the rule doesn't take as readonly.
async function rowOf(ctx: QueryCtx, roomId: string) {
  return ctx.db
    .query('rooms')
    .withIndex('by_roomId', (q) => q.eq('roomId', roomId))
    .unique();
}

/** The document a merge leaves to store, or null when it changed nothing. Throws a refusal. */
function toStore(merge: Merge): ArrayBuffer | null {
  if (merge.kind === 'refused') throw new ConvexError(merge.refusal);
  return merge.kind === 'merged' ? merge.doc : null;
}

/**
 * Throws for a room id the app doesn't make, saying which `task` it stopped. The app sends only
 * ids it made, so this is a caller's mistake, not a refusal a caller reads: it has no code, and in
 * production Convex shows a caller none of its text, which is written for the log.
 */
function checkRoomId(roomId: string, task: 'push to' | 'make'): void {
  if (parseRoomId(roomId) !== null) return;
  throw new Error(`Could not ${task} room ${quoted(roomId)}: it is not a room id.`);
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
    checkRoomId(roomId, 'push to');
    const row = await rowOf(ctx, roomId);
    const doc = toStore(mergedRoomDoc(row?.doc ?? null, update));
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
    checkRoomId(roomId, 'make');
    if ((await rowOf(ctx, roomId)) !== null) throw new ConvexError(ROOM_EXISTS);
    const doc = toStore(mergedRoomDoc(null, update)) ?? emptyRoomDoc();
    await ctx.db.insert('rooms', { roomId, doc });
    return null;
  },
});
