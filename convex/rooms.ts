import {
  type DataModelFromSchemaDefinition,
  type GenericDatabaseReader,
  type MutationBuilder,
  type QueryBuilder,
  mutationGeneric,
  queryGeneric,
} from 'convex/server';
import { v } from 'convex/values';
import * as Y from 'yjs';

import { parseRoomId } from '@/domain/room/roomId';

import { checkPass } from './pass';
import type schema from './schema';

// The server's copy of each room's Yjs document, which merges as any phone's does. It knows
// nothing of receipts. convex/README.md says how a phone syncs with it.

type DataModel = DataModelFromSchemaDefinition<typeof schema>;

const query: QueryBuilder<DataModel, 'public'> = queryGeneric;
const mutation: MutationBuilder<DataModel, 'public'> = mutationGeneric;

function rowOf(db: GenericDatabaseReader<DataModel>, roomId: string) {
  return db
    .query('rooms')
    .withIndex('by_room', (q) => q.eq('roomId', roomId))
    .unique();
}

/** Convex holds bytes as an `ArrayBuffer`, and Yjs reads and writes a `Uint8Array`. */
function bufferOf(bytes: Readonly<Uint8Array>): ArrayBuffer {
  return bytes.slice().buffer;
}

/** The state vector of a document nothing was written to. */
function emptyVector(): ArrayBuffer {
  return bufferOf(Y.encodeStateVector(new Y.Doc()));
}

const versionFields = v.object({ rev: v.number(), vector: v.bytes() });

/**
 * How many times the room's document has changed, and its state vector. A phone watches it: a new
 * `rev` says there's something to fetch, and the vector says what the server lacks of the phone's.
 */
export const version = query({
  args: { roomId: v.string() },
  returns: versionFields,
  handler: async function version(ctx, { roomId }) {
    await checkPass(ctx.auth, roomId);
    const row = await rowOf(ctx.db, roomId);
    return row === null ? { rev: 0, vector: emptyVector() } : { rev: row.rev, vector: row.vector };
  },
});

/**
 * What a phone whose document has the state vector `vector` lacks of the room's: one Yjs update,
 * which also says everything deleted.
 */
export const missing = query({
  args: { roomId: v.string(), vector: v.bytes() },
  returns: v.bytes(),
  handler: async function missing(ctx, { roomId, vector }) {
    await checkPass(ctx.auth, roomId);
    const row = await rowOf(ctx.db, roomId);
    const held = row === null ? Y.encodeStateAsUpdate(new Y.Doc()) : new Uint8Array(row.doc);
    return bufferOf(Y.diffUpdate(held, new Uint8Array(vector)));
  },
});

/** The document `stored` makes, and whether applying `update` to it changes anything. */
function merged(stored: ArrayBuffer | null, update: ArrayBuffer) {
  const doc = new Y.Doc();
  if (stored !== null) Y.applyUpdate(doc, new Uint8Array(stored));
  let changed = false;
  doc.on('update', () => {
    changed = true;
  });
  Y.applyUpdate(doc, new Uint8Array(update));
  return {
    changed,
    doc: bufferOf(Y.encodeStateAsUpdate(doc)),
    vector: bufferOf(Y.encodeStateVector(doc)),
  };
}

function checkRoomId(roomId: string): void {
  if (parseRoomId(roomId) === null) throw new Error(`"${roomId}" isn't a room's id.`);
}

/**
 * Merges a Yjs update a phone sends into the room's document. One that changes nothing, as when
 * the server has it already, writes nothing, so no phone is told of a change.
 */
export const take = mutation({
  args: { roomId: v.string(), update: v.bytes() },
  returns: v.null(),
  handler: async function take(ctx, { roomId, update }) {
    await checkPass(ctx.auth, roomId);
    checkRoomId(roomId);
    const row = await rowOf(ctx.db, roomId);
    const { changed, doc, vector } = merged(row?.doc ?? null, update);
    if (!changed) return null;
    if (row === null) await ctx.db.insert('rooms', { roomId, doc, vector, rev: 1 });
    else await ctx.db.replace('rooms', row._id, { roomId, doc, vector, rev: row.rev + 1 });
    return null;
  },
});

/**
 * Makes a room holding `update`, as the app's server does for a new receipt. It fails when the
 * room exists, so a receipt is never merged into another's room.
 */
export const create = mutation({
  args: { roomId: v.string(), update: v.bytes() },
  returns: v.null(),
  handler: async function create(ctx, { roomId, update }) {
    await checkPass(ctx.auth, roomId);
    checkRoomId(roomId);
    if ((await rowOf(ctx.db, roomId)) !== null) {
      throw new Error(`The room "${roomId}" already exists.`);
    }
    const { doc, vector } = merged(null, update);
    await ctx.db.insert('rooms', { roomId, doc, vector, rev: 1 });
    return null;
  },
});
