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
/** The most phones one browser's passes keep on a room's list: its tabs, and reloads not yet gone. */
const MOST_FOR_ONE_PASS = 8;
/** The longest id a phone or a person may have. Nothing here reads one. */
const LONGEST_ID = 64;

function now() {
  return Temporal.Now.instant().epochMilliseconds;
}

const hereFields = v.object({ phone: v.string(), person: v.union(v.string(), v.null()) });

/**
 * The phones in the room, and who each is, or null before it says. A phone that's on the list is
 * always given its own row, however many others there are, so nobody can crowd it off its own
 * list. It reads nothing a phone changes by speaking again, so Convex runs it only when someone
 * comes, goes or says who they are.
 */
export const list = query({
  args: { roomId: v.string(), phone: v.string() },
  returns: v.array(hereFields),
  handler: async (ctx, { roomId, phone }) => {
    await checkPass(ctx.auth, roomId);
    const mine = await ctx.db
      .query('here')
      .withIndex('by_phone', (q) => q.eq('roomId', roomId).eq('phone', phone))
      .unique();
    const all = await ctx.db
      .query('here')
      .withIndex('by_phone', (q) => q.eq('roomId', roomId))
      .take(MOST_PHONES);
    const others = all.filter((each) => each.phone !== phone);
    return [...(mine === null ? [] : [mine]), ...others].map((each) => ({
      phone: each.phone,
      person: each.person,
    }));
  },
});

/**
 * Says `phone` is in the room, as `person`, and takes off each phone that has gone quiet. A phone's
 * row belongs to the browser whose pass put it there: no other can speak for it, or take it off.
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
    const here = await ctx.db
      .query('here')
      .withIndex('by_phone', (q) => q.eq('roomId', roomId).eq('phone', phone))
      .unique();
    if (here !== null && here.owner !== owner) {
      throw new Error('Another browser is here under that phone id.');
    }
    if (here === null) {
      const mine = await ctx.db
        .query('here')
        .withIndex('by_owner', (q) => q.eq('roomId', roomId).eq('owner', owner))
        .take(MOST_FOR_ONE_PASS);
      if (mine.length === MOST_FOR_ONE_PASS) {
        throw new Error(`One browser has at most ${String(MOST_FOR_ONE_PASS)} phones in a room.`);
      }
      await ctx.db.insert('here', { roomId, phone, person, owner });
    } else if (here.person !== person) await ctx.db.patch(here._id, { person });

    const heard = await ctx.db
      .query('heard')
      .withIndex('by_phone', (q) => q.eq('roomId', roomId).eq('phone', phone))
      .unique();
    if (heard === null) await ctx.db.insert('heard', { roomId, phone, at: now() });
    else await ctx.db.patch(heard._id, { at: now() });

    // It reads only phones already quiet, so two that speak at once seldom hold each other up.
    // When they do, Convex runs one of them again.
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

/** Takes `phone` off the room's list at once, as when its page closes. Only its own browser may. */
export const leave = mutation({
  args: { roomId: v.string(), phone: v.string() },
  returns: v.null(),
  handler: async (ctx, { roomId, phone }) => {
    const owner = await checkPass(ctx.auth, roomId);
    const here = await ctx.db
      .query('here')
      .withIndex('by_phone', (q) => q.eq('roomId', roomId).eq('phone', phone))
      .unique();
    if (here === null) return null;
    if (here.owner !== owner) throw new Error('Another browser is here under that phone id.');
    await ctx.db.delete(here._id);
    const heard = await ctx.db
      .query('heard')
      .withIndex('by_phone', (q) => q.eq('roomId', roomId).eq('phone', phone))
      .unique();
    if (heard !== null) await ctx.db.delete(heard._id);
    return null;
  },
});
