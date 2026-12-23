import {
  type DataModelFromSchemaDefinition,
  type GenericDatabaseReader,
  type MutationBuilder,
  type QueryBuilder,
  mutationGeneric,
  queryGeneric,
} from 'convex/server';
import { v } from 'convex/values';
import 'temporal-polyfill/global';
import { z } from 'zod';

import { parseRoomId } from '@/domain/room/roomId';
import { parseJson } from '@/utils/parseJson';
import {
  type SharedCopy,
  type Stored,
  compact,
  emptyCopy,
  loadCopy,
  messageFor,
  missing,
  receive,
  storable,
  versionOf,
} from '@/utils/shared-document/sharedDocument';

import { checkPass } from './pass';
import type schema from './schema';

// The server's copy of a room, which merges as any phone's does. convex/README.md says how a phone
// syncs with it, and how to run it.

type DataModel = DataModelFromSchemaDefinition<typeof schema>;

const query: QueryBuilder<DataModel, 'public'> = queryGeneric;
const mutation: MutationBuilder<DataModel, 'public'> = mutationGeneric;

/** The most phones whose changes one message may hold. */
const MOST_PHONES_SENT = 100;

/** The most changes to send one by one. A phone further behind gets the whole room instead. */
const MOST_CHANGES = 500;

function rowOf(db: GenericDatabaseReader<DataModel>, roomId: string) {
  return db
    .query('rooms')
    .withIndex('by_room', (q) => q.eq('roomId', roomId))
    .unique();
}

type StoredRoom = { readonly roomId: string; readonly state: string; readonly compacted: string };

/**
 * A part of a copy as JSON text. It takes only what `storable` gave: JSON alone would write a date
 * as bare text, which reads back as text.
 */
function textOf(stored: Stored<unknown>): string {
  return JSON.stringify(stored);
}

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
    if (sent.kind === 'whole') return textOf(sent);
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

const sentSchema = z.object({ changes: z.array(z.unknown()) });
const stampedSchema = z.object({ at: z.object({ phone: z.string() }) });

/** The phone a change says it's by, or null when it doesn't say. */
function phoneOf(change: unknown): string | null {
  return stampedSchema.safeParse(change).data?.at.phone ?? null;
}

/**
 * `message` without each change under a phone id that another holder's pass first sent a change
 * under. A browser makes its phone ids, and sends its own changes, so one that sends a change as
 * another's phone is forging it. Tabs of one browser share a holder, and may send each other's.
 */
async function ownChangesIn(
  db: GenericDatabaseReader<DataModel>,
  roomId: string,
  owner: string,
  message: unknown,
): Promise<unknown> {
  const sent = sentSchema.safeParse(message).data;
  if (sent === undefined) return message;
  const phones = [...new Set(sent.changes.flatMap((change) => phoneOf(change) ?? []))];
  // A browser sends its own tabs' changes, so a message names few phones. One that names more
  // would read past Convex's limit for one function, so none of it is taken.
  if (phones.length > MOST_PHONES_SENT) return null;
  const first = await Promise.all(
    phones.map((phone) =>
      db
        .query('changes')
        .withIndex('by_change', (q) => q.eq('roomId', roomId).eq('phone', phone))
        .first(),
    ),
  );
  // A change stored before owners were kept has none, and binds nobody.
  const others = new Set(
    first.flatMap((row) => (row?.owner !== undefined && row.owner !== owner ? [row.phone] : [])),
  );
  return {
    ...sent,
    kind: 'changes',
    changes: sent.changes.filter((change) => !others.has(phoneOf(change) ?? '')),
  };
}

/**
 * Merges the changes a phone sends, in JSON, into the server's copy. It takes what it can and
 * never refuses: the version it then holds tells the phone what it took.
 *
 * It takes nothing from a whole state. No copy can check one against the changes it counts, so
 * only the server sends them, and every phone's whole state is then one the server made. Nor does
 * it take a change under a phone id that belongs to another pass holder.
 */
export const take = mutation({
  args: { roomId: v.string(), message: v.string() },
  returns: v.null(),
  handler: async (ctx, { roomId, message: text }) => {
    const owner = await checkPass(ctx.auth, roomId);
    if (parseRoomId(roomId) === null) throw new Error(`"${roomId}" isn't a room's id.`);
    const row = await rowOf(ctx.db, roomId);
    const before = copyIn(row);
    const sent = await ownChangesIn(ctx.db, roomId, owner, changesIn(parseJson(text)));
    const after = receive(before, sent);
    if (missing(versionOf(after), versionOf(before)).length === 0) return null;
    const stored = {
      roomId,
      state: textOf(storable(after.state)),
      compacted: textOf(storable(after.compacted)),
    };
    await Promise.all(
      after.log.map((change) =>
        ctx.db.insert('changes', {
          roomId,
          phone: change.at.phone,
          seq: change.at.seq,
          change: textOf(storable(change)),
          owner,
        }),
      ),
    );
    if (row === null) await ctx.db.insert('rooms', stored);
    else await ctx.db.replace('rooms', row._id, stored);
    return null;
  },
});
