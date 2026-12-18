import {
  type Auth,
  type DataModelFromSchemaDefinition,
  type GenericDatabaseReader,
  type MutationBuilder,
  type QueryBuilder,
  mutationGeneric,
  queryGeneric,
} from 'convex/server';
import { v } from 'convex/values';
import 'temporal-polyfill/global';

import { parseRoomId } from '@/domain/room/roomId';
import { opensRoom } from '@/domain/room/roomPass';
import { parseJson } from '@/utils/parseJson';
import {
  type SharedCopy,
  compact,
  emptyCopy,
  loadCopy,
  messageFor,
  missing,
  receive,
  versionOf,
} from '@/utils/sharedDocument';

import type schema from './schema';

// The server's copy of a room, which merges as any phone's does. convex/README.md says how a phone
// syncs with it, and how to run it.

type DataModel = DataModelFromSchemaDefinition<typeof schema>;

const query: QueryBuilder<DataModel, 'public'> = queryGeneric;
const mutation: MutationBuilder<DataModel, 'public'> = mutationGeneric;

/** The most changes to send one by one. A phone further behind gets the whole room instead. */
const MOST_CHANGES = 500;

/**
 * Fails unless the phone calling has a pass that opens the room. Each function calls it first, with
 * the room's id as the phone gave it.
 */
async function checkPass(auth: Auth, roomId: string): Promise<void> {
  if (!opensRoom(await auth.getUserIdentity(), roomId)) {
    throw new Error(`This phone has no pass for the room "${roomId}".`);
  }
}

function rowOf(db: GenericDatabaseReader<DataModel>, roomId: string) {
  return db
    .query('rooms')
    .withIndex('by_room', (q) => q.eq('roomId', roomId))
    .unique();
}

type StoredRoom = { readonly roomId: string; readonly state: string; readonly compacted: string };

/** The server's copy of a room, without its log, which `messageFor` reads only what it needs of. */
function copyIn(row: StoredRoom | null): SharedCopy {
  if (row === null) return emptyCopy();
  const copy = loadCopy({
    state: parseJson(row.state),
    log: [],
    compacted: parseJson(row.compacted),
  });
  if (copy === null) throw new Error(`This deploy can't read the stored room "${row.roomId}".`);
  return copy;
}

/** Which changes the server holds, as a room's version in JSON. A phone watches it to sync. */
export const version = query({
  args: { roomId: v.string() },
  returns: v.string(),
  handler: async (ctx, { roomId }) => {
    await checkPass(ctx.auth, roomId);
    return JSON.stringify(versionOf(copyIn(await rowOf(ctx.db, roomId))));
  },
});

/** What a phone at version `theirs` lacks: a sync message in JSON, for the phone to receive. */
export const message = query({
  args: { roomId: v.string(), theirs: v.string() },
  returns: v.string(),
  handler: async (ctx, { roomId, theirs }) => {
    await checkPass(ctx.auth, roomId);
    const copy = copyIn(await rowOf(ctx.db, roomId));
    const version = parseJson(theirs);
    const runs = missing(versionOf(copy), version);
    const many = runs.reduce((sum, { after, upTo }) => sum + upTo - after, 0) > MOST_CHANGES;
    const sent = messageFor(many ? compact(copy) : copy, version);
    if (sent.kind === 'whole') return JSON.stringify(sent);
    const rows = await Promise.all(
      runs.map(({ phone, after }) =>
        ctx.db
          .query('changes')
          .withIndex('by_change', (q) => q.eq('roomId', roomId).eq('phone', phone).gt('seq', after))
          .collect(),
      ),
    );
    const changes = rows.flat().map(({ change }) => parseJson(change));
    return JSON.stringify({ kind: 'changes', changes });
  },
});

/** `message` when it's one of single changes. The server takes no whole state from a phone. */
function changesIn(message: unknown): unknown {
  const isChanges =
    typeof message === 'object' &&
    message !== null &&
    'kind' in message &&
    message.kind === 'changes';
  return isChanges ? message : null;
}

/**
 * Merges the changes a phone sends, in JSON, into the server's copy. It takes what it can and
 * never refuses: the version it then holds tells the phone what it took.
 *
 * It takes nothing from a whole state. No copy can check one against the changes it counts, so
 * only the server sends them, and every phone's whole state is then one the server made.
 */
export const take = mutation({
  args: { roomId: v.string(), message: v.string() },
  returns: v.null(),
  handler: async (ctx, { roomId, message: text }) => {
    await checkPass(ctx.auth, roomId);
    if (parseRoomId(roomId) === null) throw new Error(`"${roomId}" isn't a room's id.`);
    const row = await rowOf(ctx.db, roomId);
    const before = copyIn(row);
    const after = receive(before, changesIn(parseJson(text)));
    if (missing(versionOf(after), versionOf(before)).length === 0) return null;
    const stored = {
      roomId,
      state: JSON.stringify(after.state),
      compacted: JSON.stringify(after.compacted),
    };
    await Promise.all(
      after.log.map((change) =>
        ctx.db.insert('changes', {
          roomId,
          phone: change.at.phone,
          seq: change.at.seq,
          change: JSON.stringify(change),
        }),
      ),
    );
    if (row === null) await ctx.db.insert('rooms', stored);
    else await ctx.db.replace(row._id, stored);
    return null;
  },
});
