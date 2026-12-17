import {
  type DataModelFromSchemaDefinition,
  type MutationBuilder,
  type QueryBuilder,
  mutationGeneric,
  queryGeneric,
} from 'convex/server';
import { v } from 'convex/values';
import 'temporal-polyfill/global';

import { checkPass } from './pass';
import type schema from './schema';

// Who's in a room right now. Each open phone says so every few seconds, and one that stops is taken
// off by whichever phone speaks next. None of it is part of the receipt, so none of it is merged.

type DataModel = DataModelFromSchemaDefinition<typeof schema>;
const query: QueryBuilder<DataModel, 'public'> = queryGeneric;
const mutation: MutationBuilder<DataModel, 'public'> = mutationGeneric;

/** How long after a phone last spoke it counts as gone: three of the 5 s it waits, and some to spare. */
const GONE_AFTER_MS = 18_000;
/** The most phones a room lists, and takes off at once. */
const MOST_PHONES = 100;
/** The longest id a phone or a person may have. Nothing here reads one. */
const LONGEST_ID = 64;

function now() {
  return Temporal.Now.instant().epochMilliseconds;
}

/**
 * The phones in the room, and who each is, or null before it says. It reads nothing a phone changes
 * by speaking again, so Convex runs it only when someone comes, goes or says who they are.
 */
export const list = query({
  args: { roomId: v.string() },
  returns: v.array(v.object({ phone: v.string(), person: v.union(v.string(), v.null()) })),
  handler: async (ctx, { roomId }) => {
    await checkPass(ctx.auth, roomId);
    const here = await ctx.db
      .query('here')
      .withIndex('by_phone', (q) => q.eq('roomId', roomId))
      .take(MOST_PHONES);
    return here.map(({ phone, person }) => ({ phone, person }));
  },
});

/** Says `phone` is in the room, as `person`, and takes off each phone that has gone quiet. */
export const say = mutation({
  args: { roomId: v.string(), phone: v.string(), person: v.union(v.string(), v.null()) },
  returns: v.null(),
  handler: async (ctx, { roomId, phone, person }) => {
    await checkPass(ctx.auth, roomId);
    if (Math.max(phone.length, person?.length ?? 0) > LONGEST_ID) {
      throw new Error(
        `The id of a phone or a person has at most ${String(LONGEST_ID)} characters.`,
      );
    }
    const heard = await ctx.db
      .query('heard')
      .withIndex('by_phone', (q) => q.eq('roomId', roomId).eq('phone', phone))
      .unique();
    if (heard === null) await ctx.db.insert('heard', { roomId, phone, at: now() });
    else await ctx.db.patch(heard._id, { at: now() });

    const here = await ctx.db
      .query('here')
      .withIndex('by_phone', (q) => q.eq('roomId', roomId).eq('phone', phone))
      .unique();
    if (here === null) await ctx.db.insert('here', { roomId, phone, person });
    else if (here.person !== person) await ctx.db.patch(here._id, { person });

    // It reads only phones already quiet, so two that speak at once never hold each other up.
    const quiet = await ctx.db
      .query('heard')
      .withIndex('by_time', (q) => q.eq('roomId', roomId).lt('at', now() - GONE_AFTER_MS))
      .take(MOST_PHONES);
    for (const gone of quiet) {
      await ctx.db.delete(gone._id);
      const row = await ctx.db
        .query('here')
        .withIndex('by_phone', (q) => q.eq('roomId', roomId).eq('phone', gone.phone))
        .unique();
      if (row !== null) await ctx.db.delete(row._id);
    }
    return null;
  },
});

/** Takes `phone` off the room's list at once, as when its page closes. */
export const leave = mutation({
  args: { roomId: v.string(), phone: v.string() },
  returns: v.null(),
  handler: async (ctx, { roomId, phone }) => {
    await checkPass(ctx.auth, roomId);
    for (const table of ['here', 'heard'] as const) {
      const row = await ctx.db
        .query(table)
        .withIndex('by_phone', (q) => q.eq('roomId', roomId).eq('phone', phone))
        .unique();
      if (row !== null) await ctx.db.delete(row._id);
    }
    return null;
  },
});
