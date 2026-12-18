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
/** The most phones one pass holder keeps on a room's list: its tabs, and reloads not yet gone. */
const MOST_FOR_ONE_PASS = 8;
/** The longest id a phone or a person may have. Nothing here reads one. */
const LONGEST_ID = 64;

function now() {
  return Temporal.Now.instant().epochMilliseconds;
}

const hereFields = v.object({
  phone: v.string(),
  person: v.union(v.string(), v.null()),
  /** Whether this is the asking phone's own row. Another holder may list the same phone id. */
  mine: v.boolean(),
});

/**
 * The phones in the room, and who each is, or null before it says: the asking phone's own row
 * first, when it's on the list, then up to 100 others. So nobody can crowd a phone off its own
 * list. It reads nothing a phone changes by speaking again, so Convex runs it only when someone
 * comes, goes or says who they are.
 */
export const list = query({
  args: { roomId: v.string(), phone: v.string() },
  returns: v.array(hereFields),
  handler: async (ctx, { roomId, phone }) => {
    const owner = await checkPass(ctx.auth, roomId);
    const mine = await ctx.db
      .query('here')
      .withIndex('by_phone', (q) => q.eq('roomId', roomId).eq('owner', owner).eq('phone', phone))
      .unique();
    const all = await ctx.db
      .query('here')
      .withIndex('by_phone', (q) => q.eq('roomId', roomId))
      .take(MOST_PHONES);
    const others = all.filter((each) => each._id !== mine?._id);
    return [
      ...(mine === null ? [] : [{ phone, person: mine.person, mine: true }]),
      ...others.map((each) => ({ phone: each.phone, person: each.person, mine: false })),
    ];
  },
});

/**
 * Says `phone` is in the room, as `person`, and takes off each phone that has gone quiet. A row
 * belongs to the holder of the pass that made it, and is found by holder and phone together: no
 * other holder can speak for it, take it off, or take its place.
 */
export const say = mutation({
  args: { roomId: v.string(), phone: v.string(), person: v.union(v.string(), v.null()) },
  returns: v.null(),
  handler: async (ctx, { roomId, phone, person }) => {
    const owner = await checkPass(ctx.auth, roomId);
    if (Math.max(phone.length, person?.length ?? 0) > LONGEST_ID) {
      throw new Error(
        `The id of a phone or a person has at most ${String(LONGEST_ID)} characters.`,
      );
    }

    // Quiet phones go first, so a holder's own old rows never count against it below. It reads
    // only phones already quiet, so two that speak at once seldom hold each other up. When they
    // do, Convex runs one of them again.
    const quiet = await ctx.db
      .query('heard')
      .withIndex('by_time', (q) => q.eq('roomId', roomId).lt('at', now() - GONE_AFTER_MS))
      .take(MOST_PHONES);
    for (const gone of quiet) {
      // The phone speaking stays, however long it was quiet: taking it off and putting it back
      // would tell every phone the list had changed.
      if (gone.owner === owner && gone.phone === phone) continue;
      await ctx.db.delete(gone._id);
      const row = await ctx.db
        .query('here')
        .withIndex('by_phone', (q) =>
          q.eq('roomId', roomId).eq('owner', gone.owner).eq('phone', gone.phone),
        )
        .unique();
      if (row !== null) await ctx.db.delete(row._id);
    }

    const here = await ctx.db
      .query('here')
      .withIndex('by_phone', (q) => q.eq('roomId', roomId).eq('owner', owner).eq('phone', phone))
      .unique();
    if (here === null) {
      const mine = await ctx.db
        .query('here')
        .withIndex('by_phone', (q) => q.eq('roomId', roomId).eq('owner', owner))
        .take(MOST_FOR_ONE_PASS);
      if (mine.length === MOST_FOR_ONE_PASS) {
        throw new Error(`One browser has at most ${String(MOST_FOR_ONE_PASS)} phones in a room.`);
      }
      await ctx.db.insert('here', { roomId, phone, person, owner });
    } else if (here.person !== person) await ctx.db.patch(here._id, { person });

    const heard = await ctx.db
      .query('heard')
      .withIndex('by_phone', (q) => q.eq('roomId', roomId).eq('owner', owner).eq('phone', phone))
      .unique();
    if (heard === null) await ctx.db.insert('heard', { roomId, owner, phone, at: now() });
    else await ctx.db.patch(heard._id, { at: now() });
    return null;
  },
});

/**
 * Takes the asking holder's `phone` off the room's list at once, as when its page closes. It does
 * nothing when that holder has no such phone there.
 */
export const leave = mutation({
  args: { roomId: v.string(), phone: v.string() },
  returns: v.null(),
  handler: async (ctx, { roomId, phone }) => {
    const owner = await checkPass(ctx.auth, roomId);
    for (const table of ['here', 'heard'] as const) {
      const row = await ctx.db
        .query(table)
        .withIndex('by_phone', (q) => q.eq('roomId', roomId).eq('owner', owner).eq('phone', phone))
        .unique();
      if (row !== null) await ctx.db.delete(row._id);
    }
    return null;
  },
});
